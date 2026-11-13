"""The page background: responsive copies of the snowy campus photo.

Source: docs/Design_images/Better_resolution_img.jpg (1280 x 853, the
highest-resolution original; never modified, never upscaled).
Writes public/images/campus/campus-bg-{640,960,1280}.{avif,webp} at quality 85.
Widths above the original's (1920, 2560, 3840) are not made: they would only be
upscaled copies. Prints each file and the darkest / brightest colours of the
photo as seen through frosted glass (blurred by 12 px), which
tests/contrast.test.ts uses.

Run: python -I scripts/campus-backdrop.py   (needs Pillow with AVIF, NumPy, OpenCV)
"""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "Design_images" / "Better_resolution_img.jpg"
OUT = ROOT / "public" / "images" / "campus"
WANTED = [640, 960, 1280, 1920, 2560, 3840]

photo = Image.open(SRC).convert("RGB")
w, h = photo.size
print(f"original {SRC.name}: {w} x {h}")

for width in [x for x in WANTED if x <= w]:
    copy = photo if width == w else photo.resize((width, round(width * h / w)), Image.Resampling.LANCZOS)
    for fmt, opts in [("avif", {"quality": 85, "speed": 4}), ("webp", {"quality": 85, "method": 6})]:
        path = OUT / f"campus-bg-{width}.{fmt}"
        copy.save(path, fmt.upper(), **opts)
        print(f"{path.name}: {copy.size[0]} x {copy.size[1]}, {path.stat().st_size // 1024} KB")
skipped = [x for x in WANTED if x > w]
if skipped:
    print("not made (wider than the original):", ", ".join(map(str, skipped)))

# Extremes seen through the frosted panels (blur at least 12 px).
small = np.asarray(photo.resize((960, round(960 * h / w)), Image.Resampling.LANCZOS))
blurred = cv2.GaussianBlur(small, (0, 0), 12)
lo = blurred.reshape(-1, 3).min(axis=0)
hi = blurred.reshape(-1, 3).max(axis=0)
print("blurred extremes rgb:", tuple(int(v) for v in lo), tuple(int(v) for v in hi))
