"""
Packs rendered Blender 3D fire frames (fire_00.png .. fire_19.png) into a single
5x4 RGBA WebP sprite sheet with smooth luminance-derived alpha (unmultiplied RGB)
so the 3D volumetric fire glows cleanly over any bright or dark live camera feed.
"""

import os
from PIL import Image

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRAMES_DIR = os.path.join(BASE_DIR, "frames")
OUT_WEBP = os.path.join(os.path.dirname(BASE_DIR), "fire_sheet.webp")

COLS = 5
ROWS = 4
NUM_FRAMES = COLS * ROWS


def rgb_black_to_fire_rgba(img: Image.Image) -> Image.Image:
    rgb = img.convert("RGB")
    w, h = rgb.size
    src = rgb.load()
    out = Image.new("RGBA", (w, h))
    dst = out.load()

    for y in range(h):
        for x in range(w):
            r, g, b = src[x, y]
            # Smooth fiery alpha from max channel (preserves vivid orange/red edges without black halo)
            mx = max(r, g, b)
            if mx <= 4:
                dst[x, y] = (0, 0, 0, 0)
                continue

            # Boost alpha curve so outer red flame tips remain crisp & visible on bright backgrounds
            a_norm = min(1.0, ((mx - 4) / 215.0) ** 0.78)
            a = int(round(a_norm * 255))

            # Un-premultiply RGB by alpha so edges stay vibrant fiery orange/red instead of dark gray
            inv_a = 1.0 / max(0.18, a_norm)
            ur = min(255, int(r * inv_a))
            ug = min(255, int(g * inv_a))
            ub = min(255, int(b * inv_a))
            dst[x, y] = (ur, ug, ub, a)

    return out


def main():
    first = Image.open(os.path.join(FRAMES_DIR, "fire_00.png"))
    fw, fh = first.size
    sheet = Image.new("RGBA", (fw * COLS, fh * ROWS), (0, 0, 0, 0))

    for idx in range(NUM_FRAMES):
        path = os.path.join(FRAMES_DIR, f"fire_{idx:02d}.png")
        frame = rgb_black_to_fire_rgba(Image.open(path))
        col = idx % COLS
        row = idx // COLS
        sheet.paste(frame, (col * fw, row * fh))

    sheet.save(OUT_WEBP, "WEBP", quality=88, method=6)
    size_kb = os.path.getsize(OUT_WEBP) / 1024
    print(f"Packed {NUM_FRAMES} frames ({fw}x{fh}) -> {OUT_WEBP} ({sheet.width}x{sheet.height}, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
