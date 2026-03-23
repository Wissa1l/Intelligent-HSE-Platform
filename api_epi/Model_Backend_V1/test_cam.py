import cv2
from ultralytics import YOLO

# Load the pre-trained YOLOv8 nano model (lightweight and fast)
model = YOLO("Model-Testing/best.pt")  # Use trained model with correct path
# model = YOLO('yolov8n.pt')

# Open the webcam (0 is the default camera)
cap = cv2.VideoCapture(0)

while True:
    ret, frame = cap.read()
    if not ret:
        break

    # Run inference on the frame
    results = model(frame)

    # Draw bounding boxes, labels, and confidences on the frame
    annotated_frame = results[0].plot()


    # Get the screen height using tkinter (cross-platform)
    try:
        import tkinter as tk
        root = tk.Tk()
        root.withdraw()
        screen_height = root.winfo_screenheight()
        root.destroy()
    except Exception:
        screen_height = 800  # fallback

    # Resize frame to fit full screen height, keep aspect ratio for width
    h, w = annotated_frame.shape[:2]
    scale = screen_height / h
    new_w = int(w * scale)
    resized_frame = cv2.resize(annotated_frame, (new_w, screen_height))

    cv2.namedWindow('YOLOv8 Real-Time Detection', cv2.WINDOW_NORMAL)
    cv2.setWindowProperty('YOLOv8 Real-Time Detection', cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
    cv2.imshow('YOLOv8 Real-Time Detection', resized_frame)

    # Press 'q' to quit
    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

# Release resources
cap.release()
cv2.destroyAllWindows()