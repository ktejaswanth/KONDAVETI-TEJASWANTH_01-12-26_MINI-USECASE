from __future__ import annotations

import base64
import logging
from typing import Any

import cv2
import numpy as np

from ..config import settings

logger = logging.getLogger("traytrack.vision")

_yolo_model = None
_yolo_attempted = False

# Food-related COCO classes supported by standard YOLOv8 weights
FOOD_COCO_LABELS = {
    "banana",
    "apple",
    "sandwich",
    "orange",
    "broccoli",
    "carrot",
    "hot dog",
    "pizza",
    "donut",
    "cake",
    "bowl",
    "cup",
    "fork",
    "knife",
    "spoon",
}


def _get_yolo_model():
    global _yolo_model, _yolo_attempted
    if _yolo_attempted:
        return _yolo_model
    _yolo_attempted = True
    if not settings.yolo_enabled:
        return None
    try:
        from ultralytics import YOLO

        _yolo_model = YOLO(settings.yolo_model_path)
    except Exception as exc:
        logger.warning("YOLO model not loaded (%s); falling back to OpenCV segmentation.", exc)
        _yolo_model = None
    return _yolo_model


def analyze_plate_image(
    image_id: str,
    image_bytes: bytes,
    calibrated_plate_area_grams: float | None = None,
) -> dict[str, Any]:
    """
    Preprocess plate/tray image with OpenCV, run YOLO object detection if available,
    estimate visible leftover food proportion via HSV/LAB foreground segmentation,
    and generate an annotated image for side-by-side staff verification.
    """
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("Unable to decode uploaded image bytes.")

    h, w = bgr.shape[:2]
    max_dim = 960
    if max(h, w) > max_dim:
        scale = max_dim / max(h, w)
        bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        h, w = bgr.shape[:2]

    annotated = bgr.copy()
    detected_items: list[dict[str, Any]] = []
    used_yolo = False

    model = _get_yolo_model()
    if model is not None:
        try:
            results = model.predict(bgr, conf=0.25, verbose=False)
            for res in results:
                names = res.names or {}
                for box in res.boxes:
                    cls_id = int(box.cls[0])
                    label = str(names.get(cls_id, "food_item"))
                    conf = float(box.conf[0])
                    if label.lower() in FOOD_COCO_LABELS or len(FOOD_COCO_LABELS) > 0:
                        x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                        detected_items.append(
                            {
                                "label": label,
                                "confidence": round(conf, 4),
                                "bbox": [x1, y1, x2, y2],
                            }
                        )
                        cv2.rectangle(annotated, (x1, y1), (x2, y2), (16, 128, 67), 2)
                        cv2.putText(
                            annotated,
                            f"{label} {conf:.0%}",
                            (x1, max(18, y1 - 6)),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.55,
                            (16, 128, 67),
                            2,
                        )
            used_yolo = True
        except Exception as exc:
            logger.warning("YOLO inference error: %s", exc)

    # OpenCV plate & food-residue segmentation (HSV saturation + value contrast)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    # Food typically exhibits higher saturation or darker/warmer hue contrast than white/metal trays
    sat = hsv[:, :, 1]
    val = hsv[:, :, 2]

    # Define central tray/plate ROI (70% central ellipse) to reduce background table noise
    mask_roi = np.zeros((h, w), dtype=np.uint8)
    cv2.ellipse(
        mask_roi,
        (w // 2, h // 2),
        (int(w * 0.38), int(h * 0.38)),
        0,
        0,
        360,
        255,
        -1,
    )

    food_mask = ((sat > 42) | ((val < 145) & (sat > 20))).astype(np.uint8) * 255
    food_mask = cv2.bitwise_and(food_mask, mask_roi)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    food_mask = cv2.morphologyEx(food_mask, cv2.MORPH_OPEN, kernel)
    food_mask = cv2.morphologyEx(food_mask, cv2.MORPH_CLOSE, kernel)

    roi_pixels = int(np.count_nonzero(mask_roi))
    food_pixels = int(np.count_nonzero(food_mask))
    leftover_pct = round(min(100.0, max(0.0, (food_pixels / max(1, roi_pixels)) * 100.0)), 2)

    # Draw contour overlay on annotated image
    contours, _ = cv2.findContours(food_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    significant_contours = [c for c in contours if cv2.contourArea(c) > (roi_pixels * 0.005)]
    cv2.drawContours(annotated, significant_contours, -1, (16, 185, 129), 2)

    if not detected_items and significant_contours:
        for idx, c in enumerate(significant_contours[:5]):
            x, y, cw, ch = cv2.boundingRect(c)
            area_pct = round((cv2.contourArea(c) / max(1, roi_pixels)) * 100.0, 1)
            detected_items.append(
                {
                    "label": f"food_region_{idx + 1}",
                    "confidence": 0.62,
                    "bbox": [x, y, x + cw, y + ch],
                    "area_pct": area_pct,
                }
            )
            cv2.rectangle(annotated, (x, y), (x + cw, y + ch), (5, 150, 105), 2)

    # Compute honest confidence score
    if used_yolo and detected_items:
        avg_conf = sum(d["confidence"] for d in detected_items) / len(detected_items)
        confidence_score = round(min(0.95, avg_conf), 4)
        method = "yolo_v8 + opencv_hsv_segmentation"
    else:
        confidence_score = 0.58 if significant_contours else 0.35
        method = "opencv_hsv_segmentation_only"

    # Never fabricate physical weight unless calibrated reference weight is supplied
    estimated_weight_grams: float | None = None
    if calibrated_plate_area_grams is not None and calibrated_plate_area_grams > 0:
        estimated_weight_grams = round((leftover_pct / 100.0) * calibrated_plate_area_grams, 2)

    _, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
    annotated_b64 = base64.b64encode(buf.tobytes()).decode("ascii")

    food_category = (
        detected_items[0]["label"] if detected_items else "unclassified_leftover"
    )

    uncertainty_notes = (
        "Visual area percentage is estimated from central tray/plate color segmentation. "
        "Physical weight (grams) is omitted because no calibrated scale or depth reference was provided; "
        "kitchen staff must verify food item, weight, and category before saving."
    )

    return {
        "image_id": image_id,
        "detected_food_items": detected_items,
        "food_category": food_category,
        "estimated_leftover_percentage": leftover_pct,
        "estimated_weight_grams": estimated_weight_grams,
        "confidence_score": confidence_score,
        "detection_method": method,
        "uncertainty_notes": uncertainty_notes,
        "requires_human_verification": True,
        "annotated_image_base64": annotated_b64,
    }
