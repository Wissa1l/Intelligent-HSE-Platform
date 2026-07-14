import os
import uuid
import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse, unquote

from fastapi import FastAPI, File, UploadFile
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from ultralytics import YOLO
import cv2
import httpx
import numpy as np

BASE_DIR = os.path.dirname(__file__)
MODEL_PATH = os.path.join(BASE_DIR, 'models', 'best.pt')
ONNX_PATH = os.path.join(BASE_DIR, 'models', 'best.onnx')
ACTIVE_MODEL_PATH = ONNX_PATH

UPLOADS_DIR = os.path.join(BASE_DIR, 'uploads')
CACHE_DIR = os.path.join(BASE_DIR, 'cache')
VIDEOS_DIR = os.path.join(BASE_DIR, 'videos')
os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(CACHE_DIR, exist_ok=True)
os.makedirs(VIDEOS_DIR, exist_ok=True)


def _cache_key(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()[:16]


def _cache_path(key: str) -> Path:
    return Path(CACHE_DIR) / f"{key}.json"


app = FastAPI(title="Backend EPI", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/videos", StaticFiles(directory=VIDEOS_DIR), name="videos")

model = None


@app.on_event("startup")
async def startup():
    global model
    if not os.path.exists(ACTIVE_MODEL_PATH):
        raise FileNotFoundError(f"Modele ONNX introuvable: {ACTIVE_MODEL_PATH}")
    print(f"Loading ONNX model: {ACTIVE_MODEL_PATH}")
    model = YOLO(ACTIVE_MODEL_PATH, task="detect")
    dummy = np.zeros((640, 640, 3), dtype=np.uint8)
    model(dummy, verbose=False)


@app.get("/health")
async def health():
    return {"status": "ok", "module": "epi"}


@app.get("/videos-local")
async def list_local_videos():
    videos = []
    for path in sorted(Path(VIDEOS_DIR).iterdir()):
        if not path.is_file():
            continue
        if path.suffix.lower() not in {".mp4", ".avi", ".mov", ".mkv", ".webm"}:
            continue
        videos.append({
            "name": path.name,
            "url": f"http://localhost:8000/videos/{path.name}",
            "path": str(path),
        })
    return videos


@app.get("/cache/clear")
async def clear_cache():
    import shutil
    count = 0
    for f in Path(CACHE_DIR).iterdir():
        if f.is_file() and f.suffix == ".json":
            f.unlink()
            count += 1
        elif f.is_dir():
            shutil.rmtree(f, ignore_errors=True)
            count += 1
    return {"cleared": count}


class AnalyzeRequest(BaseModel):
    url: str
    path: str | None = None


def _resolve_local_video_path(video_url: str) -> str | None:
    parsed = urlparse(video_url)
    if parsed.path.startswith("/videos/"):
        file_name = os.path.basename(unquote(parsed.path))
        local_path = os.path.join(VIDEOS_DIR, file_name)
        if os.path.exists(local_path):
            return local_path
    return None


@app.post("/analyze")
async def analyze_video(request: AnalyzeRequest):
    """Run YOLO tracking on video, return all detection data as JSON. Cached by URL."""
    ck = _cache_key(request.url)
    cache_file = _cache_path(ck)

    if cache_file.exists():
        print(f"[CACHE HIT] {ck}")
        return JSONResponse(content=json.loads(cache_file.read_text()))

    print(f"[CACHE MISS] Analyzing {ck}")
    local_video_path = None
    if request.path and os.path.exists(request.path):
        local_video_path = request.path
    else:
        local_video_path = _resolve_local_video_path(request.url)
    temporary_download = False

    if local_video_path:
        video_path = local_video_path
    else:
        video_path = os.path.join(UPLOADS_DIR, f"{uuid.uuid4()}.mp4")
        temporary_download = True

        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.get(request.url)
            resp.raise_for_status()
            with open(video_path, "wb") as f:
                f.write(resp.content)

    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    if fps <= 0 or fps > 120:
        fps = 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    tracker = YOLO(ACTIVE_MODEL_PATH, task="detect")

    frames_data: dict[str, list] = {}
    frame_number = 0

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        frame_number += 1
        if frame_number % 2 != 0:
            continue

        results = tracker.track(frame, conf=0.3, persist=True, imgsz=640, verbose=False)

        detections = []
        for r in results:
            if r.boxes is None:
                continue
            for i in range(len(r.boxes)):
                x1, y1, x2, y2 = r.boxes.xyxy[i].cpu().numpy().astype(int)
                conf = float(r.boxes.conf[i])
                cls = int(r.boxes.cls[i])
                tid = int(r.boxes.id[i]) if r.boxes.id is not None else -1
                cls_name = tracker.names.get(cls, f"cls{cls}")
                is_violation = cls_name.lower().startswith("no ")
                detections.append({
                    "class": cls_name,
                    "confidence": round(conf, 2),
                    "bbox": [int(x1), int(y1), int(x2), int(y2)],
                    "track_id": tid,
                    "violation": is_violation,
                })

        if detections:
            frames_data[str(frame_number)] = detections

    cap.release()
    if temporary_download:
        try:
            os.remove(video_path)
        except Exception:
            pass

    result = {
        "fps": fps,
        "width": width,
        "height": height,
        "total_frames": total_frames,
        "analyzed_frames": len(frames_data),
        "frames": frames_data,
    }

    cache_file.write_text(json.dumps(result))
    print(f"[CACHE SAVED] {len(frames_data)} frames as {ck}")
    return result


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
