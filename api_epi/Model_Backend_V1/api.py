from fastapi import FastAPI, File, UploadFile
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware  # ✅ import CORS
from ultralytics import YOLO
import cv2
import numpy as np
import uvicorn

app = FastAPI()

# ✅ Autoriser les requêtes depuis le frontend (tous les origines en dev)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        # En prod, remplacer par ["http://localhost:8080"]
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Charger le modèle YOLO
model = YOLO("best.pt")

CLASS_COLORS = [
    "#2563eb", "#dc2626", "#16a34a", "#d97706",
    "#7c3aed", "#db2777", "#0891b2", "#65a30d",
]

@app.post("/detect/")
async def detect_ppe(file: UploadFile = File(...)):
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        return JSONResponse(status_code=400, content={"error": "Image non valide"})

    results = model(img)
    detections = []
    for box in results[0].boxes:
        cls  = int(box.cls[0])
        conf = float(box.conf[0])
        xyxy = box.xyxy[0].tolist()
        class_name = model.names[cls] if cls < len(model.names) else str(cls)
        color = CLASS_COLORS[cls % len(CLASS_COLORS)]
        detections.append({
            "class":      class_name,
            "confidence": conf,
            "bbox":       xyxy,
            "color":      color,
        })

    width  = img.shape[1]
    height = img.shape[0]
    print(f"[API DEBUG] {len(detections)} détection(s):", [d["class"] for d in detections])
    return {"detections": detections, "width": width, "height": height}

if __name__ == "__main__":
    uvicorn.run("api:app", host="0.0.0.0", port=8000, reload=True)