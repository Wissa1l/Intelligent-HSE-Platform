from __future__ import annotations

import asyncio
import base64
import json
import threading
import time
import uuid
from pathlib import Path

import cv2
import httpx
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .parking_detector import ParkingDetector

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "best.pt"
CALIBRATION_PATH = BASE_DIR / "config" / "calibrator.json"
UPLOADS_DIR = BASE_DIR / "uploads"
UPLOADS_DIR.mkdir(exist_ok=True)
VIDEOS_DIR = BASE_DIR / "videos"
VIDEOS_DIR.mkdir(exist_ok=True)

# Map video filename patterns or zone IDs to calibration files
CALIBRATION_MAP: dict[str, Path] = {
    "easy": BASE_DIR / "config" / "calibratorEasy.json",
    "PK-02": BASE_DIR / "config" / "calibratorCam.json",
}
# video_id → source URL for calibration selection
_video_source: dict[str, str] = {}

if not MODEL_PATH.exists():
    raise RuntimeError(f"Model not found: {MODEL_PATH}")
if not CALIBRATION_PATH.exists():
    raise RuntimeError(f"Calibration not found: {CALIBRATION_PATH}")

detector = ParkingDetector(model_path=MODEL_PATH, calibration_path=CALIBRATION_PATH)

# Warmup: trigger JIT / ONNX session init so the first real request isn't slow
_dummy = np.zeros((640, 640, 3), dtype=np.uint8)
detector.model.predict(source=_dummy, verbose=False, imgsz=640)
del _dummy

app = FastAPI(title="Parking Detection API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/videos", StaticFiles(directory=str(VIDEOS_DIR)), name="videos")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/videos-local")
def list_local_videos() -> list[dict[str, str]]:
    allowed_suffixes = {".mp4", ".webm", ".avi", ".mov", ".mkv"}
    videos = []
    for path in sorted(VIDEOS_DIR.iterdir()):
        if not path.is_file() or path.suffix.lower() not in allowed_suffixes:
            continue
        videos.append(
            {
                "name": path.name,
                "url": f"http://localhost:8002/videos/{path.name}",
                "path": str(path),
            }
        )
    return videos


class SpotEpisodeState:
    def __init__(self) -> None:
        self.occupied_prev: bool = False
        self.active_start_s: float | None = None
        self.total_sec: float = 0.0
        self.episodes_count: int = 0
        self.last_episode_duration_sec: float | None = None

    def update(self, occupied_now: bool, now_s: float) -> None:
        # Transition free -> occupied => start new episode
        if occupied_now and not self.occupied_prev:
            self.active_start_s = now_s
            self.episodes_count += 1

        # Transition occupied -> free => close episode
        if not occupied_now and self.occupied_prev and self.active_start_s is not None:
            duration = max(0.0, now_s - self.active_start_s)
            self.total_sec += duration
            self.last_episode_duration_sec = duration
            self.active_start_s = None

        self.occupied_prev = occupied_now

    def current_sec(self, now_s: float) -> float:
        if self.active_start_s is None:
            return 0.0
        return max(0.0, now_s - self.active_start_s)


class ParkingTrackingSession:
    def __init__(self, spot_ids: list[str]) -> None:
        self.started_s = time.time()
        self.spot_states: dict[str, SpotEpisodeState] = {sid: SpotEpisodeState() for sid in spot_ids}
        self.paused: bool = False
        self.paused_start_s: float | None = None
        self.pause_snapshot_s: float | None = None
        self.lock = threading.Lock()

    def ensure_spots(self, spot_ids: list[str]) -> None:
        for sid in spot_ids:
            if sid not in self.spot_states:
                self.spot_states[sid] = SpotEpisodeState()

    def snapshot_meta(self, *, now_s: float) -> dict[str, dict[str, float | int | None]]:
        out: dict[str, dict[str, float | int | None]] = {}
        for sid, state in self.spot_states.items():
            current_sec = state.current_sec(now_s)
            out[sid] = {
                # total includes current episode when active
                "totalOccupiedSec": state.total_sec + current_sec,
                "currentOccupiedSec": current_sec,
                "episodesCount": state.episodes_count,
                "lastEpisodeDurationSec": state.last_episode_duration_sec,
            }
        return out

    def pause(self, now_s: float) -> None:
        with self.lock:
            if self.paused:
                return
            self.paused = True
            self.paused_start_s = now_s
            self.pause_snapshot_s = now_s

    def resume(self, now_s: float) -> None:
        with self.lock:
            if not self.paused:
                return
            if self.paused_start_s is None:
                self.paused = False
                self.paused_start_s = None
                self.pause_snapshot_s = None
                return
            dt = max(0.0, now_s - self.paused_start_s)
            # On décale les instants de début d'épisode pour exclure le temps en pause
            for state in self.spot_states.values():
                if state.active_start_s is not None:
                    state.active_start_s += dt
            self.paused = False
            self.paused_start_s = None
            self.pause_snapshot_s = None

    def update(self, occupied_by_spot: dict[str, bool], now_s: float) -> dict[str, dict[str, float | int | None]]:
        with self.lock:
            self.ensure_spots(list(occupied_by_spot.keys()))

            if self.paused:
                # En pause: ne compte pas le temps pendant que la vidéo est stoppée.
                effective_now = self.pause_snapshot_s if self.pause_snapshot_s is not None else now_s
                # On renvoie un snapshot pour les spots demandés.
                meta = self.snapshot_meta(now_s=effective_now)
                return {sid: meta[sid] for sid in occupied_by_spot.keys() if sid in meta}

            out: dict[str, dict[str, float | int | None]] = {}
            for sid, occupied_now in occupied_by_spot.items():
                state = self.spot_states[sid]
                state.update(occupied_now=occupied_now, now_s=now_s)
                current_sec = state.current_sec(now_s)
                out[sid] = {
                    # total includes current episode when active
                    "totalOccupiedSec": state.total_sec + current_sec,
                    "currentOccupiedSec": current_sec,
                    "episodesCount": state.episodes_count,
                    "lastEpisodeDurationSec": state.last_episode_duration_sec,
                }
            return out

    def stop(self, now_s: float) -> None:
        # Close all active episodes
        with self.lock:
            for sid, state in self.spot_states.items():
                if state.occupied_prev and state.active_start_s is not None:
                    duration = max(0.0, now_s - state.active_start_s)
                    state.total_sec += duration
                    state.last_episode_duration_sec = duration
                    state.active_start_s = None
                    state.occupied_prev = False


_sessions_lock = threading.Lock()
_sessions: dict[str, ParkingTrackingSession] = {}


def _parse_json_list(value: str) -> list[str]:
    try:
        parsed = json.loads(value)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except json.JSONDecodeError:
        pass
    return []


def _frame_to_spots_spaced(spots: list[dict], tracking_meta: dict[str, dict[str, float | int | None]]):
    for s in spots:
        sid = s.get("spotId")
        if sid and sid in tracking_meta:
            s.update(tracking_meta[sid])
    return spots


@app.post("/detect/")
async def detect(
    file: UploadFile = File(...),
    camera_id: str = Form("PARK-01"),
    spot_ids: str = Form("[]"),
) -> dict:
    try:
        requested_spot_ids = json.loads(spot_ids)
        if not isinstance(requested_spot_ids, list):
            requested_spot_ids = []
    except json.JSONDecodeError:
        requested_spot_ids = []

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty image payload")

    np_buffer = np.frombuffer(content, np.uint8)
    frame = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(status_code=400, detail="Could not decode image")

    try:
        spots = detector.detect(frame=frame, spot_ids=requested_spot_ids)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"Detection failed: {exc}") from exc

    occupied_count = sum(1 for s in spots if s["occupied"])
    free_count = len(spots) - occupied_count

    return {
        "cameraId": camera_id,
        "spots": spots,
        "occupiedCount": occupied_count,
        "freeCount": free_count,
    }


@app.post("/detect-track/")
async def detect_track(
    file: UploadFile = File(...),
    camera_id: str = Form("PARK-01"),
    spot_ids: str = Form("[]"),
    session_id: str = Form(""),
) -> dict:
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing session_id")

    requested_spot_ids = _parse_json_list(spot_ids)
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty image payload")

    np_buffer = np.frombuffer(content, np.uint8)
    frame = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(status_code=400, detail="Could not decode image")

    spots = detector.detect(frame=frame, spot_ids=requested_spot_ids)
    occupied_by_spot: dict[str, bool] = {s["spotId"]: bool(s.get("occupied")) for s in spots}

    now_s = time.time()
    with _sessions_lock:
        if session_id not in _sessions:
            _sessions[session_id] = ParkingTrackingSession(spot_ids=requested_spot_ids)
    session = _sessions[session_id]
    tracking_meta = session.update(occupied_by_spot=occupied_by_spot, now_s=now_s)
    spots = _frame_to_spots_spaced(spots=spots, tracking_meta=tracking_meta)

    occupied_count = sum(1 for s in spots if s["occupied"])
    free_count = len(spots) - occupied_count
    return {
        "cameraId": camera_id,
        "spots": spots,
        "occupiedCount": occupied_count,
        "freeCount": free_count,
        "sessionId": session_id,
    }


@app.post("/track-stop/")
async def track_stop(body: dict) -> dict:
    session_id = str(body.get("session_id") or "")
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing session_id")

    with _sessions_lock:
        session = _sessions.get(session_id)
    if session is None:
        return {"success": True, "sessionId": session_id, "closed": False}

    session.stop(now_s=time.time())
    return {"success": True, "sessionId": session_id, "closed": True}


@app.post("/track-pause/")
async def track_pause(body: dict) -> dict:
    session_id = str(body.get("session_id") or "")
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing session_id")
    with _sessions_lock:
        session = _sessions.get(session_id)
    if session is None:
        return {"success": True, "sessionId": session_id, "paused": False, "closed": False}
    session.pause(now_s=time.time())
    return {"success": True, "sessionId": session_id, "paused": True}


@app.post("/track-resume/")
async def track_resume(body: dict) -> dict:
    session_id = str(body.get("session_id") or "")
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing session_id")
    with _sessions_lock:
        session = _sessions.get(session_id)
    if session is None:
        return {"success": True, "sessionId": session_id, "resumed": False, "closed": False}
    session.resume(now_s=time.time())
    return {"success": True, "sessionId": session_id, "resumed": True}


# ---------------------------------------------------------------------------
# Video upload + WebSocket streaming
# ---------------------------------------------------------------------------


@app.post("/upload")
async def upload_video(file: UploadFile = File(...)):
    video_id = str(uuid.uuid4())
    video_path = UPLOADS_DIR / f"{video_id}.mp4"
    content = await file.read()
    with open(video_path, "wb") as f:
        f.write(content)

    cap = cv2.VideoCapture(str(video_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    ret, first_frame = cap.read()
    cap.release()

    first_frame_b64 = ""
    if ret:
        _, buf = cv2.imencode(".jpg", first_frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
        first_frame_b64 = base64.b64encode(buf).decode("utf-8")

    return {
        "video_id": video_id,
        "fps": fps,
        "total_frames": total_frames,
        "first_frame": first_frame_b64,
    }


class LoadUrlRequest(BaseModel):
    url: str


@app.post("/load_url")
async def load_url(request: LoadUrlRequest):
    video_id = str(uuid.uuid4())
    video_path = UPLOADS_DIR / f"{video_id}.mp4"
    _video_source[video_id] = request.url

    # Download video from URL directly (server-to-server, fast)
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.get(request.url)
            resp.raise_for_status()
            with open(video_path, "wb") as f:
                f.write(resp.content)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Video download failed with status {exc.response.status_code} for URL: {request.url}",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Video download error: {exc}",
        ) from exc

    cap = cv2.VideoCapture(str(video_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    ret, first_frame = cap.read()
    cap.release()

    first_frame_b64 = ""
    if ret:
        _, buf = cv2.imencode(".jpg", first_frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
        first_frame_b64 = base64.b64encode(buf).decode("utf-8")

    return {
        "video_id": video_id,
        "fps": fps,
        "total_frames": total_frames,
        "first_frame": first_frame_b64,
    }


@app.websocket("/ws/{video_id}")
async def websocket_stream(websocket: WebSocket, video_id: str):
    await websocket.accept()
    video_path = UPLOADS_DIR / f"{video_id}.mp4"
    if not video_path.exists():
        await websocket.send_json({"type": "error", "message": "Video not found"})
        await websocket.close()
        return

    # Wait for spot config from client (includes zone_id for calibration selection)
    spot_ids: list[str] = []
    zone_id: str = ""
    try:
        raw = await asyncio.wait_for(websocket.receive_text(), timeout=5.0)
        data = json.loads(raw)
        if data.get("type") == "set_config":
            spot_ids = data.get("spot_ids", [])
            zone_id = data.get("zone_id", "")
    except Exception:
        pass

    # Switch calibration: first check zone_id, then video URL pattern, then default
    source_url = _video_source.get(video_id, "")
    matched_cal = None
    if zone_id and zone_id in CALIBRATION_MAP and CALIBRATION_MAP[zone_id].exists():
        matched_cal = CALIBRATION_MAP[zone_id]
    else:
        for pattern, cal_path in CALIBRATION_MAP.items():
            if pattern in source_url and cal_path.exists():
                matched_cal = cal_path
                break
    if matched_cal:
        detector.load_calibration(matched_cal)
        print(f"[PARKING] Using calibration {matched_cal.name} (zone={zone_id})")
    else:
        detector.load_calibration(CALIBRATION_PATH)
        print(f"[PARKING] Using default calibration")

    cap = cv2.VideoCapture(str(video_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = max(int(cap.get(cv2.CAP_PROP_FRAME_COUNT)), 0)
    duration_sec = total_frames / fps if fps > 0 else 0.0
    delay = 1.0 / fps
    paused = False
    completed = False

    # Build a lookup from spot_id -> ParkingSpot for drawing polygons
    spot_lookup = {s.spot_id: s for s in detector.spots}
    cal_w, cal_h = detector.calibration_size

    async def send_playback_state(*, frame_index: int | None = None, done: bool = False) -> None:
        current_index = frame_index
        if current_index is None:
            pos = int(cap.get(cv2.CAP_PROP_POS_FRAMES))
            current_index = max(min(pos - 1, max(total_frames - 1, 0)), 0) if total_frames > 0 else 0
        progress = (current_index / max(total_frames - 1, 1)) if total_frames > 1 else 0.0
        await websocket.send_json({
            "type": "completed" if done else "status",
            "playback_state": "paused" if paused or done else "playing",
            "frame_number": current_index + 1 if total_frames > 0 else 0,
            "current_frame_index": current_index,
            "total_frames": total_frames,
            "fps": fps,
            "duration_sec": duration_sec,
            "current_time_sec": current_index / fps if fps > 0 else 0.0,
            "progress": progress,
        })

    async def send_processed_frame(frame: np.ndarray, frame_index: int) -> None:
        # Run parking detection
        spots = detector.detect(frame=frame, spot_ids=spot_ids if spot_ids else None)

        # Draw spot polygons and labels on the frame
        h, w = frame.shape[:2]
        for spot in spots:
            parking_spot = spot_lookup.get(spot["spotId"])
            if parking_spot is None:
                continue

            # Scale polygon from calibration resolution to current frame
            sx = w / float(cal_w)
            sy = h / float(cal_h)
            scaled_pts = parking_spot.polygon.copy()
            scaled_pts[:, 0] *= sx
            scaled_pts[:, 1] *= sy
            pts_np = scaled_pts.astype(np.int32)

            color = (0, 0, 255) if spot["occupied"] else (0, 255, 0)
            cv2.polylines(frame, [pts_np], True, color, 2)

            # Label at polygon centroid
            cx = int(pts_np[:, 0].mean())
            cy = int(pts_np[:, 1].mean())
            label = f"{spot['spotId']}: {'Occupied' if spot['occupied'] else 'Free'}"
            cv2.putText(frame, label, (cx - 40, cy), cv2.FONT_HERSHEY_SIMPLEX, 0.4, color, 1)

        # Encode annotated frame
        _, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
        frame_b64 = base64.b64encode(buf).decode("utf-8")

        occupied_count = sum(1 for s in spots if s["occupied"])
        free_count = len(spots) - occupied_count
        progress = (frame_index / max(total_frames - 1, 1)) if total_frames > 1 else 0.0

        await websocket.send_json({
            "type": "frame",
            "frame": f"data:image/jpeg;base64,{frame_b64}",
            "frame_number": frame_index + 1,
            "current_frame_index": frame_index,
            "total_frames": total_frames,
            "fps": fps,
            "duration_sec": duration_sec,
            "current_time_sec": frame_index / fps if fps > 0 else 0.0,
            "progress": progress,
            "playback_state": "paused" if paused else "playing",
            "spots": spots,
            "occupiedCount": occupied_count,
            "freeCount": free_count,
        })

    try:
        while cap.isOpened():
            # Check for mid-stream messages (e.g., switch_zone) without blocking
            try:
                raw_msg = await asyncio.wait_for(websocket.receive_text(), timeout=0.1 if paused else 0.001)
                msg = json.loads(raw_msg)
                if msg.get("type") == "switch_zone":
                    new_zone = msg.get("zone_id", "")
                    new_spot_ids = msg.get("spot_ids", [])
                    cal_path = CALIBRATION_MAP.get(new_zone)
                    if cal_path and cal_path.exists():
                        detector.load_calibration(cal_path)
                    else:
                        detector.load_calibration(CALIBRATION_PATH)
                    spot_ids = new_spot_ids
                    spot_lookup = {s.spot_id: s for s in detector.spots}
                    cal_w, cal_h = detector.calibration_size
                    print(f"[PARKING] Switched zone to {new_zone}")
                elif msg.get("type") == "pause":
                    paused = True
                    await send_playback_state()
                    continue
                elif msg.get("type") == "resume":
                    if not completed:
                        paused = False
                    await send_playback_state()
                    continue
                elif msg.get("type") == "seek":
                    next_progress = float(msg.get("progress", 0.0))
                    next_progress = min(max(next_progress, 0.0), 1.0)
                    target_index = int(round(next_progress * max(total_frames - 1, 0)))
                    cap.set(cv2.CAP_PROP_POS_FRAMES, target_index)
                    completed = False
                    ret, frame = cap.read()
                    if not ret:
                        completed = True
                        paused = True
                        await send_playback_state(frame_index=max(total_frames - 1, 0), done=True)
                        break
                    frame_index = max(target_index, 0)
                    await send_processed_frame(frame, frame_index)
                    continue
            except (asyncio.TimeoutError, Exception):
                pass

            if paused:
                continue

            ret, frame = cap.read()
            if not ret:
                completed = True
                break

            frame_index = max(int(cap.get(cv2.CAP_PROP_POS_FRAMES)) - 1, 0)
            if (frame_index + 1) % 2 != 0:
                continue

            await send_processed_frame(frame, frame_index)

            await asyncio.sleep(max(0, delay * 2 - 0.01))

        await send_playback_state(frame_index=max(total_frames - 1, 0), done=True)
    except WebSocketDisconnect:
        pass
    finally:
        cap.release()
        try:
            video_path.unlink()
        except Exception:
            pass
