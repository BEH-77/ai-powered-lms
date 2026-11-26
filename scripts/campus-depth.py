"""Depth layers for the 3D campus scene (landing and sign-in).

Source: docs/Design_images/Better_resolution_img.jpg (1280 x 853, never
modified, never upscaled). Writes into public/images/campus/:

  campus-matte-1280.webp   8-bit matte (lossless): white = the two near trees,
                           the cedar on the left (x < 640) and the pine on the
                           right (x > 640). The scene reads their colours from
                           the photo itself (campus-bg-1280.webp).
  campus-plate-1280.webp   the "clean plate": the photo with both trees
                           filled in, so nothing is missing behind them when
                           they shift by a few pixels. Outside the matte it is
                           the photo, untouched.

So at rest the layers put back the original photo pixel for pixel; only the
slivers uncovered by parallax come from the fill.

How the matte is made (no model, only OpenCV): everything dark inside a
hand-drawn outline per tree, closed into a solid silhouette (snow on the
boughs and gaps between needles included); where a bare tree stands behind,
its thin branches are dropped first (erode, keep large parts, grow back);
then a 4 px collar and a 1 px feather.

Run: python -I scripts/campus-depth.py [preview-folder]
(needs Pillow with WebP, NumPy, OpenCV). With a folder it also writes
previews: the matte over the photo, the plate, and a shifted composite.
"""

import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "Design_images" / "Better_resolution_img.jpg"
OUT = ROOT / "public" / "images" / "campus"
PREVIEW = Path(sys.argv[1]) if len(sys.argv) > 1 else None

photo = cv2.imread(str(SRC))
h, w = photo.shape[:2]
assert (w, h) == (1280, 853), "outlines below are drawn for the 1280 x 853 original"
luma = cv2.cvtColor(photo, cv2.COLOR_BGR2LAB)[:, :, 0]

# Outlines in photo pixels (generous: the dark test decides inside them).
CEDAR = [
    (0, 0), (615, 0), (615, 58), (540, 64), (508, 148), (432, 154), (354, 206), (354, 300),
    (364, 414), (318, 432), (290, 440), (302, 470), (346, 482), (382, 506), (422, 536),
    (462, 566), (497, 596), (532, 642), (536, 690), (330, 722), (300, 792), (0, 812),
]
PINE = [
    (672, 0), (672, 72), (686, 96), (686, 162), (768, 168), (770, 216), (803, 224), (796, 300),
    (792, 408), (900, 410), (1004, 396), (1010, 335), (1100, 330), (1100, 432), (1128, 440),
    (1128, 506), (1172, 506), (1180, 536), (1255, 541), (1255, 600), (1280, 600), (1280, 0),
]


def ellipse(size: int) -> np.ndarray:
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))


def drop_small(mask: np.ndarray, area: int, value: int = 0, connectivity: int = 8) -> np.ndarray:
    """Set connected parts of `mask` smaller than `area` to `value`."""
    out = mask.copy()
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=connectivity)
    small = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] < area]
    out[np.isin(labels, small)] = value
    return out


def tree_matte(
    outline: list[tuple[int, int]],
    dark_below: int,
    close: int,
    behind: tuple[int, int, int, int],
) -> np.ndarray:
    """A solid silhouette: everything dark inside the outline, made whole.

    `behind` (x0, y0, x1, y1) is where a bare tree stands behind this one:
    there, thin dark lines (its branches) are dropped before the silhouette
    is closed, so they stay with the background.
    """
    region = np.zeros((h, w), np.uint8)
    cv2.fillPoly(region, [np.array(outline, np.int32)], 255)
    dark = ((luma < dark_below) & (region > 0)).astype(np.uint8) * 255

    x0, y0, x1, y1 = behind
    zone = np.zeros((h, w), np.uint8)
    zone[y0:y1, x0:x1] = 255
    thin = cv2.bitwise_and(dark, zone)
    seed = drop_small(cv2.erode(thin, ellipse(3)), 40)
    grown = seed
    for _ in range(6):
        grown = cv2.bitwise_and(cv2.dilate(grown, ellipse(3)), thin)
    base = cv2.bitwise_or(cv2.bitwise_and(dark, cv2.bitwise_not(zone)), grown)

    # Snow on the boughs and the gaps between needles belong to the tree.
    solid = cv2.morphologyEx(base, cv2.MORPH_CLOSE, ellipse(close))
    solid = cv2.bitwise_not(drop_small(cv2.bitwise_not(solid), 5000, connectivity=4))
    solid = drop_small(cv2.bitwise_and(solid, region), 800)

    # A collar moves the cut out into clean sky or snow; a 1 px feather.
    collar = cv2.dilate(solid, ellipse(9))
    return cv2.GaussianBlur(collar, (0, 0), 1.0)


cedar = tree_matte(CEDAR, dark_below=125, close=19, behind=(300, 0, 640, 320))
pine = tree_matte(PINE, dark_below=135, close=13, behind=(640, 0, 870, 420))
assert not ((cedar[:, 640:] > 0).any() or (pine[:, :640] > 0).any()), "each tree stays in its half"
matte = np.maximum(cedar, pine)

# The clean plate. Near the cut, each hidden pixel takes the colour of its
# mirror image across the edge (the background's own texture, reflected: no
# smear, no stretch); deep inside, where nothing is ever uncovered, a soft
# fill from the surroundings.
hole = (matte > 0).astype(np.uint8) * 255
dist, labels = cv2.distanceTransformWithLabels(hole, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
ys, xs = np.nonzero(hole == 0)
nearest = np.zeros((labels.max() + 1, 2), np.int32)
nearest[labels[ys, xs]] = np.stack([ys, xs], axis=1)
by, bx = nearest[labels][:, :, 0], nearest[labels][:, :, 1]
yy, xx = np.mgrid[0:h, 0:w]
my = np.clip(2 * by - yy, 0, h - 1)
mx = np.clip(2 * bx - xx, 0, w - 1)
mirror = photo[my, mx]
mirror_ok = (hole[my, mx] == 0).astype(np.float32)

smooth = cv2.inpaint(photo, hole, 5, cv2.INPAINT_TELEA)
smooth = cv2.GaussianBlur(smooth, (0, 0), 5)
# Mirror up to 16 px from the edge (where it has a source), fading to the soft fill by 30 px.
weight = (mirror_ok * np.clip((30 - dist) / 14, 0, 1))[:, :, None]
fill = mirror * weight + smooth * (1 - weight)
inside = (hole > 0)[:, :, None]
plate = np.where(inside, fill, photo).astype(np.uint8)

Image.fromarray(matte, "L").save(OUT / "campus-matte-1280.webp", "WEBP", lossless=True, method=6)
Image.fromarray(cv2.cvtColor(plate, cv2.COLOR_BGR2RGB)).save(OUT / "campus-plate-1280.webp", "WEBP", quality=85, method=6)
for name in ("campus-matte-1280.webp", "campus-plate-1280.webp"):
    print(f"{name}: {(OUT / name).stat().st_size // 1024} KB")
print(f"matte covers {100 * (matte > 127).mean():.1f} % of the photo (cedar {100 * (cedar > 127).mean():.1f}, pine {100 * (pine > 127).mean():.1f})")

if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    tint = photo.copy()
    tint[:, :, 2] = np.maximum(tint[:, :, 2], cedar)
    tint[:, :, 1] = np.maximum(tint[:, :, 1], pine)
    cv2.imwrite(str(PREVIEW / "matte-over-photo.jpg"), tint, [cv2.IMWRITE_JPEG_QUALITY, 88])
    cv2.imwrite(str(PREVIEW / "matte.png"), matte)
    cv2.imwrite(str(PREVIEW / "plate.jpg"), plate, [cv2.IMWRITE_JPEG_QUALITY, 90])

    def composite(dx_cedar: float, dx_pine: float) -> np.ndarray:
        out = plate.astype(np.float32)
        for layer, dx in ((pine, dx_pine), (cedar, dx_cedar)):
            move = np.float32([[1, 0, dx], [0, 1, dx * 0.4]])
            a = cv2.warpAffine(layer, move, (w, h), flags=cv2.INTER_LINEAR).astype(np.float32)[:, :, None] / 255
            c = cv2.warpAffine(photo, move, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
            out = c * a + out * (1 - a)
        return out.astype(np.uint8)

    rest = composite(0, 0)
    diff = np.abs(rest.astype(int) - photo.astype(int)).max(axis=2)
    print(
        "at rest vs the photo: mean difference",
        round(float(diff.mean()), 3),
        "· pixels off by more than 8 levels:",
        f"{100 * (diff > 8).mean():.2f} %",
    )
    for name, dc, dp in (("shift-right", 10, 4), ("shift-left", -10, -4)):
        shifted = composite(dc, dp)
        cv2.imwrite(str(PREVIEW / f"{name}.jpg"), shifted, [cv2.IMWRITE_JPEG_QUALITY, 90])
        for crop, (x0, y0, x1, y1) in {"cedar-top": (150, 0, 660, 320), "cedar-mid": (120, 280, 620, 700), "pine": (640, 0, 1280, 420)}.items():
            big = cv2.resize(shifted[y0:y1, x0:x1], None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
            cv2.imwrite(str(PREVIEW / f"{name}-{crop}.jpg"), big, [cv2.IMWRITE_JPEG_QUALITY, 88])
