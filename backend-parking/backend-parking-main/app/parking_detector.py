from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from ultralytics import YOLO
from shapely.geometry import Polygon as ShapelyPolygon, box as shapely_box


@dataclass
class ParkingSpot:
    spot_id: str
    polygon: np.ndarray


class ParkingDetector:
    def __init__(self, model_path: Path, calibration_path: Path) -> None:
        # Prefer ONNX model for faster CPU inference if available
        onnx_path = model_path.with_suffix(".onnx")
        self.model = YOLO(str(onnx_path) if onnx_path.exists() else str(model_path))
        self.spots, self.calibration_size = self._load_calibration(calibration_path)
        self._polygon_cache: dict[tuple[int, int, str], np.ndarray] = {}

    def load_calibration(self, calibration_path: Path) -> None:
        """Load (or reload) a calibration file, replacing current spots."""
        self.spots, self.calibration_size = self._parse_calibration(calibration_path)
        self._polygon_cache.clear()

    @staticmethod
    def _parse_calibration(calibration_path: Path) -> tuple[list[ParkingSpot], tuple[int, int]]:
        with calibration_path.open("r", encoding="utf-8") as f:
            raw = json.load(f)

        original_w, original_h = raw.get("original_image_size", [1920, 1080])
        spots: list[ParkingSpot] = []
        for place in raw.get("places", []):
            spot_id = place["id"]
            polygon = np.array(place["polygon"], dtype=np.float32)
            spots.append(ParkingSpot(spot_id=spot_id, polygon=polygon))
        return spots, (int(original_w), int(original_h))

    def _load_calibration(self, calibration_path: Path) -> tuple[list[ParkingSpot], tuple[int, int]]:
        return self._parse_calibration(calibration_path)

    @staticmethod
    def _vehicle_like_labels(names: dict[int, str]) -> set[int]:
        allowed = {"car", "truck", "bus", "motorbike", "motorcycle", "vehicle"}
        matched = {idx for idx, label in names.items() if str(label).lower() in allowed}
        if matched:
            return matched
        return set(names.keys())

    @staticmethod
    def _box_points_bottom(x1: float, y1: float, x2: float, y2: float) -> list[tuple[float, float]]:
        """
        Heuristique parking: on privilégie la partie basse du bbox
        (empreinte au sol / roues) pour décider si la place est occupée.
        """
        bottom_y = y2
        left_x = x1
        center_x = (x1 + x2) / 2.0
        right_x = x2
        return [
            (left_x, bottom_y),
            (center_x, bottom_y),
            (right_x, bottom_y),
        ]

    def _scaled_polygon(self, polygon: np.ndarray, frame_w: int, frame_h: int, spot_id: str) -> np.ndarray:
        cache_key = (frame_w, frame_h, spot_id)
        if cache_key in self._polygon_cache:
            return self._polygon_cache[cache_key]
        base_w, base_h = self.calibration_size
        sx = frame_w / float(base_w)
        sy = frame_h / float(base_h)
        scaled = polygon.copy()
        scaled[:, 0] *= sx
        scaled[:, 1] *= sy
        self._polygon_cache[cache_key] = scaled
        return scaled

    @staticmethod
    def _is_box_in_spot(
        box: tuple[float, float, float, float],
        polygon: np.ndarray,
        *,
        overlap_threshold: float = 0.3,
    ) -> bool:
        """Check if a vehicle bbox overlaps a parking spot polygon by >= 30% (Shapely intersection)."""
        x1, y1, x2, y2 = box
        vehicle_poly = shapely_box(x1, y1, x2, y2)
        spot_poly = ShapelyPolygon(polygon.tolist())

        if not spot_poly.is_valid:
            spot_poly = spot_poly.buffer(0)
        if not vehicle_poly.is_valid:
            vehicle_poly = vehicle_poly.buffer(0)
        if spot_poly.is_empty or vehicle_poly.is_empty:
            return False

        try:
            if spot_poly.intersects(vehicle_poly):
                inter_area = spot_poly.intersection(vehicle_poly).area
                if spot_poly.area > 0 and inter_area / spot_poly.area >= overlap_threshold:
                    return True
        except Exception:
            try:
                clean_spot = spot_poly.buffer(0)
                clean_vehicle = vehicle_poly.buffer(0)
                if clean_spot.is_valid and clean_vehicle.is_valid and clean_spot.intersects(clean_vehicle):
                    inter_area = clean_spot.intersection(clean_vehicle).area
                    if clean_spot.area > 0 and inter_area / clean_spot.area >= overlap_threshold:
                        return True
            except Exception:
                pass
        return False

    def detect(self, frame: np.ndarray, spot_ids: list[str] | None = None) -> list[dict[str, Any]]:
        if frame is None or frame.size == 0:
            raise ValueError("Invalid frame")

        frame_h, frame_w = frame.shape[:2]
        selected_ids = set(spot_ids or [s.spot_id for s in self.spots])
        selected_spots = [s for s in self.spots if s.spot_id in selected_ids]

        result = self.model.predict(source=frame, verbose=False, conf=0.35, imgsz=640)[0]
        names = {int(k): str(v) for k, v in result.names.items()}
        allowed_classes = self._vehicle_like_labels(names)

        vehicle_boxes: list[tuple[tuple[float, float, float, float], float]] = []
        if result.boxes is not None and len(result.boxes) > 0:
            for b in result.boxes:
                cls_idx = int(b.cls.item())
                if cls_idx not in allowed_classes:
                    continue
                x1, y1, x2, y2 = b.xyxy[0].tolist()
                conf = float(b.conf.item())
                # conf threshold already enforced in predict(conf=0.4)
                vehicle_boxes.append(((x1, y1, x2, y2), conf))

        detections: list[dict[str, Any]] = []
        for spot in selected_spots:
            poly = self._scaled_polygon(spot.polygon, frame_w, frame_h, spot.spot_id)
            occupied = False
            best_conf = 0.0
            for box, conf in vehicle_boxes:
                if self._is_box_in_spot(box, poly):
                    occupied = True
                    best_conf = max(best_conf, conf)

            detections.append(
                {
                    "spotId": spot.spot_id,
                    "occupied": occupied,
                    "confidence": round(best_conf if occupied else 0.95, 3),
                    "alert": "Spot occupé" if occupied else None,
                }
            )

        return detections
