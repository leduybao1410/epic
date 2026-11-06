#!/usr/bin/env python3
"""
Studio cutout for social-post product photos.

The promotion posters place the real bag photo on the dark stage, so the studio
backdrop (light grey paper + cast shadow) has to go and the edges have to stay
clean. This is a two-pass matte:

  1. flood the neutral backdrop in from the frame, so white label cells inside
     the bag are kept as holes rather than punched out;
  2. refine the boundary with GrabCut, which drops the soft cast shadow that a
     plain brightness threshold keeps.

Usage:
    python3 scripts/social-posts/cutout.py <in.jpg> <out.png> [--crop 0.82]

Requires opencv-python and numpy (already installed on this machine).
"""
import argparse
import os
import sys

import cv2
import numpy as np


def cutout(src: str, dst: str, crop: float = 1.0) -> None:
    img = cv2.imread(src)
    if img is None:
        sys.exit(f"Cannot read {src}")

    h, w = img.shape[:2]
    b, g, r = [c.astype(np.int16) for c in cv2.split(img)]
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    sat = hsv[:, :, 1].astype(np.float32)
    val = hsv[:, :, 2].astype(np.float32)
    warm = (r - b).astype(np.float32)

    # studio background: desaturated, neutral (not kraft), bright enough to
    # exclude the bag itself. Shadows are grey and neutral, so they qualify.
    seed = ((sat < 30) & (warm < 18) & (val > 150)).astype(np.uint8)

    flooded = seed.copy()
    mask = np.zeros((h + 2, w + 2), np.uint8)
    for x in range(0, w, 2):
        for y in (0, h - 1):
            if flooded[y, x] == 1:
                cv2.floodFill(flooded, mask, (x, y), 2)
    for y in range(0, h, 2):
        for x in (0, w - 1):
            if flooded[y, x] == 1:
                cv2.floodFill(flooded, mask, (x, y), 2)

    background = (flooded == 2).astype(np.uint8)
    foreground = 1 - background

    # drop specks, close the label holes, pull the matte in by a pixel
    n, labels, stats, _ = cv2.connectedComponentsWithStats(foreground, 8)
    keep = np.zeros_like(foreground)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] > 3000:
            keep[labels == i] = 1
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))

    gc = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    gc[keep > 0] = cv2.GC_PR_FGD
    gc[background > 0] = cv2.GC_BGD
    bg_model = np.zeros((1, 65), np.float64)
    fg_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(img, gc, None, bg_model, fg_model, 4, cv2.GC_INIT_WITH_MASK)

    matte = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 1, 0).astype(np.uint8)
    matte = cv2.morphologyEx(matte, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    matte = cv2.erode(matte, np.ones((4, 4), np.uint8))

    ys, xs = np.where(matte > 0)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    pad_y = int((y1 - y0) * 0.012)
    pad_x = int((x1 - x0) * 0.012)
    y0, y1 = max(0, y0 - pad_y), min(h, y1 + pad_y)
    x0, x1 = max(0, x0 - pad_x), min(w, x1 + pad_x)

    colour = img[y0:y1, x0:x1]
    alpha = cv2.GaussianBlur((matte[y0:y1, x0:x1] * 255).astype(np.uint8), (3, 3), 0.7)

    if crop < 1.0:
        cut_h = int(colour.shape[0] * crop)
        colour = colour[:cut_h]
        alpha = alpha[:cut_h]

    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    cv2.imwrite(dst, np.dstack([colour, alpha]))
    print(f"{dst}  {colour.shape[1]}x{colour.shape[0]}  ratio {colour.shape[1] / colour.shape[0]:.3f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("src")
    parser.add_argument("dst")
    parser.add_argument(
        "--crop",
        type=float,
        default=1.0,
        help="keep this fraction of the height; the poster hides the cut edge in the price band",
    )
    args = parser.parse_args()
    cutout(args.src, args.dst, args.crop)
