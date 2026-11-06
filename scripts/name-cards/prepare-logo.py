#!/usr/bin/env python3
"""Prepares the two brand pieces a name card needs, from the site's own assets.

1. Wordmark — the EPIC lettering, cropped out of the illustrated lockup in
   `public/assets/logo.png` and converted from "black on white" to "black with
   alpha", so the grain lines inside the letters show the card instead of a
   white plate.

2. Badge — the site favicon (`public/android-chrome-512x512.png`), used as-is:
   the orange line-art globe on its dark disc, already circular with a
   transparent field around it. It is the version of the mark drawn to survive
   small sizes, which is exactly what a 13 mm circle needs.

Run after replacing either source:
    python3 scripts/name-cards/prepare-logo.py
"""
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent.parent / "public"
SOURCE = PUBLIC / "assets" / "logo.png"
FAVICON = PUBLIC / "android-chrome-512x512.png"

OUT_DIR = HERE / "assets"
OUT = OUT_DIR / "epic-wordmark.png"
OUT_ACCENT = OUT_DIR / "epic-wordmark-accent.png"
OUT_BADGE = OUT_DIR / "epic-badge.png"

# Straight from the logo files — no invented colours:
#   #06232D  the favicon's disc
#   #F89868  the favicon's line art (the lockup's illustration uses #F08040,
#            a near-twin; the favicon value wins because the badge is on-card)
DARK = (6, 35, 45)
ACCENT = (248, 152, 104)

# Measured on the 906 x 1314 source: the EPIC glyphs occupy y 233-474 and
# x 158-756. The box below adds ~8 px of breathing room on every side.
CROP = (150, 225, 765, 485)

# Luminance → alpha. Pixels at or above WHITE become fully transparent, pixels
# at or below INK become fully opaque, and the anti-aliased edge in between is
# interpolated — so the glyph edges stay smooth on any background.
WHITE = 245.0
INK = 10.0


def main() -> None:
    for required in (SOURCE, FAVICON):
        if not required.exists():
            raise SystemExit(f"Missing source asset: {required}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Wordmark: black lettering, alpha from luminance.
    image = Image.open(SOURCE).convert("RGB").crop(CROP)
    width, height = image.size

    luminance = np.asarray(image.convert("L"), dtype=np.float32)
    alpha = np.clip((WHITE - luminance) / (WHITE - INK), 0.0, 1.0)

    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    rgba[:, :, 3] = (alpha * 255.0).round().astype(np.uint8)
    Image.fromarray(rgba).save(OUT, optimize=True)

    # Same silhouette, logo orange — the dark card's wordmark.
    accent = np.zeros((height, width, 4), dtype=np.uint8)
    accent[:, :, 0], accent[:, :, 1], accent[:, :, 2] = ACCENT
    accent[:, :, 3] = rgba[:, :, 3]
    Image.fromarray(accent).save(OUT_ACCENT, optimize=True)

    # Badge: the favicon, byte-for-byte. Resizing it here would only lose the
    # crisp edges the renderer needs at 300 dpi.
    shutil.copyfile(FAVICON, OUT_BADGE)

    print(
        f"{OUT.relative_to(HERE.parent.parent)}  {width}x{height}  "
        f"{int((alpha > 0.02).sum()):,} ink pixels"
    )
    print(f"{OUT_ACCENT.relative_to(HERE.parent.parent)}  {width}x{height}  logo orange")
    print(f"{OUT_BADGE.relative_to(HERE.parent.parent)}  {Image.open(FAVICON).size[0]}x"
          f"{Image.open(FAVICON).size[1]}")


if __name__ == "__main__":
    main()
