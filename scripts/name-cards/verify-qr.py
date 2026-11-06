#!/usr/bin/env python3
"""Decodes the QR code in a rendered card back and prints its payload.

Called by render.mjs as a safety net: a printed card is expensive to redo, and
a QR that does not decode is the single most likely silent failure.

Needs opencv-python (`python3 -m pip install opencv-python`). When cv2 is not
installed the script exits 2, which the renderer reports as "skipped" rather
than failing the build.

Exit codes:
  0  decoded, payload on stdout
  2  opencv not installed (verification skipped)
  3  image could not be read
  4  no QR found in the image
"""
import sys

try:
    import cv2
except ImportError:
    sys.exit(2)

if len(sys.argv) < 2:
    sys.exit(3)

image = cv2.imread(sys.argv[1])
if image is None:
    sys.exit(3)

payload, _points, _straight = cv2.QRCodeDetector().detectAndDecode(image)
if not payload:
    sys.exit(4)

print(payload)
