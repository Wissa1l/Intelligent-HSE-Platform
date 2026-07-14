from pathlib import Path

from ultralytics import YOLO


BASE_DIR = Path(__file__).resolve().parent
PT_PATH = BASE_DIR / "models" / "best.pt"


def main() -> None:
    if not PT_PATH.exists():
        raise FileNotFoundError(f"Modele introuvable: {PT_PATH}")

    model = YOLO(str(PT_PATH))
    output_path = model.export(format="onnx", imgsz=640, opset=12)
    print(f"Export ONNX termine: {output_path}")


if __name__ == "__main__":
    main()
