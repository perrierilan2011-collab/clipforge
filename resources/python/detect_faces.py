#!/usr/bin/env python3
"""ClipForge face tracker helper.

Samples a video segment and detects the main face candidates so the main
process can build a smooth crop trajectory. Works with YuNet (recommended)
and falls back to the bundled OpenCV Haar cascade.
"""
import argparse
import json
import os
import sys
import traceback


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True)
    parser.add_argument("--start", type=float, required=True)
    parser.add_argument("--duration", type=float, required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--model", default="")
    parser.add_argument("--sample", type=float, default=0.35)
    args = parser.parse_args()

    try:
        import cv2
        import numpy as np
    except Exception as exc:
        print(f"DEPENDENCY_ERROR: {exc}", file=sys.stderr, flush=True)
        return 2

    try:
        cap = cv2.VideoCapture(args.video)
        if not cap.isOpened():
            print("OPEN_ERROR: cannot open video", file=sys.stderr, flush=True)
            return 3
        start_ms = max(0.0, args.start * 1000.0)
        cap.set(cv2.CAP_PROP_POS_MSEC, start_ms)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
        if fps <= 0 or fps > 240:
            fps = 30.0
        end_ms = start_ms + max(0.5, args.duration) * 1000.0
        if width <= 0 or height <= 0:
            print("PROBE_ERROR: invalid dimensions", file=sys.stderr, flush=True)
            return 3

        yunet = None
        if args.model and os.path.exists(args.model):
            try:
                yunet = cv2.FaceDetectorYN.create(args.model, "", (320, 320), 0.6, 0.3, 5000)
            except Exception as exc:
                print(f"YUNET_WARN: {exc}", file=sys.stderr, flush=True)
                yunet = None
        cascade = None
        if yunet is None:
            try:
                cascade = cv2.CascadeClassifier(
                    os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
                )
                if cascade.empty():
                    cascade = None
            except Exception:
                cascade = None

        cv2.setNumThreads(2)
        sample = max(0.15, args.sample)
        next_sample_ms = start_ms
        points = []
        frame_index = 0
        last_progress = -1
        duration_ms = max(1.0, args.duration * 1000.0)
        prev_faces = []

        def mouth_signature(frame, cx, cy, w, h, fw, fh):
            """Normalized grayscale patch of the mouth area, relative to the face box."""
            x0 = (cx - w / 2.0) * fw
            y0 = (cy - h / 2.0) * fh
            bw = w * fw
            bh = h * fh
            mx0 = int(max(0, x0 + bw * 0.16))
            mx1 = int(min(fw, x0 + bw * 0.84))
            my0 = int(max(0, y0 + bh * 0.52))
            my1 = int(min(fh, y0 + bh * 0.96))
            if mx1 - mx0 < 6 or my1 - my0 < 3:
                return None
            patch = frame[my0:my1, mx0:mx1]
            if patch.ndim == 3:
                patch = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY)
            patch = cv2.resize(patch, (32, 16), interpolation=cv2.INTER_AREA).astype(np.float32)
            return (patch - float(patch.mean())) / (float(patch.std()) + 1e-3)

        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                break
            current_ms = float(cap.get(cv2.CAP_PROP_POS_MSEC) or 0)
            if current_ms <= 0:
                current_ms = start_ms + (frame_index / fps) * 1000.0
            if current_ms > end_ms:
                break
            if current_ms >= next_sample_ms:
                next_sample_ms = current_ms + sample * 1000.0
                rel_t = max(0.0, (current_ms - start_ms) / 1000.0)
                raw_faces = []
                # Downscale for faster detection
                scale = min(1.0, 720.0 / max(width, height))
                small = cv2.resize(frame, (max(2, int(width * scale)), max(2, int(height * scale)))) if scale < 1.0 else frame
                sh, sw = small.shape[:2]
                if yunet is not None:
                    try:
                        yunet.setInputSize((sw, sh))
                        _, detections = yunet.detect(small)
                        if detections is not None:
                            for det in detections:
                                x, y, w, h, score = det[0], det[1], det[2], det[3], det[-1]
                                cx = (x + w / 2.0) / sw
                                cy = (y + h / 2.0) / sh
                                raw_faces.append([float(cx), float(cy), float(w / sw), float(h / sh), float(score)])
                    except Exception as exc:
                        print(f"YUNET_DETECT_WARN: {exc}", file=sys.stderr, flush=True)
                elif cascade is not None:
                    try:
                        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
                        gray = cv2.equalizeHist(gray)
                        min_size = max(24, int(min(sw, sh) * 0.06))
                        rects = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(min_size, min_size))
                        for (x, y, w, h) in rects:
                            cx = (x + w / 2.0) / sw
                            cy = (y + h / 2.0) / sh
                            raw_faces.append([float(cx), float(cy), float(w / sw), float(h / sh), 0.8])
                    except Exception as exc:
                        print(f"HAAR_WARN: {exc}", file=sys.stderr, flush=True)

                # Active-speaker hint: compare the mouth patch with the same face
                # at the previous sample. The face whose mouth moves the most is
                # most likely the person currently speaking.
                raw_faces.sort(key=lambda f: f[2] * f[3], reverse=True)
                next_prev = []
                for f in raw_faces[:6]:
                    cx, cy, w, h, score = f[0], f[1], f[2], f[3], f[4]
                    sig = mouth_signature(small, cx, cy, w, h, sw, sh)
                    match = None
                    best_dist = 1e9
                    for pf in prev_faces:
                        psize = max(0.04, (pf["w"] + pf["h"]) / 2.0)
                        size = max(0.04, (w + h) / 2.0)
                        ratio = size / psize
                        if ratio < 0.55 or ratio > 1.8:
                            continue
                        dist = ((cx - pf["cx"]) ** 2 + (cy - pf["cy"]) ** 2) ** 0.5 / max(psize, size)
                        if dist < 0.7 and dist < best_dist:
                            best_dist = dist
                            match = pf
                    motion = 0.0
                    if sig is not None and match is not None and match.get("sig") is not None:
                        motion = float(np.mean(np.abs(sig - match["sig"])))
                    level = float(min(1.0, motion / 1.15))
                    if match is not None:
                        level = 0.4 * float(match.get("speak", 0.0)) + 0.6 * level
                    if sig is not None:
                        next_prev.append({"cx": cx, "cy": cy, "w": w, "h": h, "sig": sig, "speak": level})
                    f.append(round(level, 4))
                for f in raw_faces:
                    if len(f) < 6:
                        f.append(0.0)
                prev_faces = next_prev
                points.append({"t": round(rel_t, 3), "faces": [[round(v, 4) for v in f[:6]] for f in raw_faces[:3]]})
                progress = int(min(99, max(0, ((current_ms - start_ms) / duration_ms) * 100)))
                if progress != last_progress:
                    last_progress = progress
                    print(f"PROGRESS {progress}", flush=True)
            frame_index += 1

        payload = {
            "width": width,
            "height": height,
            "fps": fps,
            "points": points,
            "detector": "yunet" if yunet is not None else ("haar" if cascade is not None else "none"),
        }
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False)
        print("PROGRESS 100", flush=True)
        print("DONE", flush=True)
        return 0
    except Exception as exc:
        print(f"FACE_ERROR: {exc}", file=sys.stderr, flush=True)
        traceback.print_exc(file=sys.stderr)
        return 4
    finally:
        try:
            cap.release()
        except Exception:
            pass


if __name__ == "__main__":
    sys.exit(main())
