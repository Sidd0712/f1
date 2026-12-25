"""Sizes the site's big pictures for every screen.

    python render/images.py photo monaco.jpg monaco        a circuit photo, from the full-size original
    python render/images.py photo spa.jpg spa .28          the same, leaving out the top 28%
    python render/images.py grid grid_hi.png               the 11520 px grid render: Grid Lab's plate and the plain hero

Each picture is written as WebP at the widths in WIDTHS that the original can fill, never enlarged. A 1600 px JPEG
stays as the fallback, and is what the share card draws from.
"""
import io
import sys
from pathlib import Path

from PIL import Image, ImageCms, ImageOps

OUT = Path(__file__).resolve().parent.parent / "public" / "img"
WIDTHS = (1600, 2560, 3840)
Image.MAX_IMAGE_PIXELS = None


def sizes(im: Image.Image, name: str) -> None:
    d = OUT / "circuits"
    done = []
    for w in sorted({min(w, im.width) for w in WIDTHS}):
        s = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        s.save(d / f"{name}-{w}.webp", quality=80 if w < 3000 else 72, method=6)
        done.append(w)
        if w == 1600:
            s.save(d / f"{name}.jpg", quality=84, progressive=True, optimize=True)
    print(name, im.size, "->", done)


if __name__ == "__main__":
    kind, src = sys.argv[1:3]
    im = ImageOps.exif_transpose(Image.open(src))
    if im.info.get("icc_profile"):  # the copies carry no profile, so bring the colours to sRGB first
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(im.info["icc_profile"])), ImageCms.createProfile("sRGB"))
    im = im.convert("RGB")
    if kind == "photo":
        if len(sys.argv) > 4:
            im = im.crop((0, round(im.height * float(sys.argv[4])), im.width, im.height))
        sizes(im, sys.argv[3])
    else:
        k = im.height / 2160
        for w in (5760, 8320):  # 8320 fills Grid Lab's 780 px tall view on a 2x screen
            im.resize((w, w * 1080 // 5760), Image.LANCZOS).save(OUT / "grid" / f"plate-{w}.webp", quality=76, method=6)
        sizes(im.crop((im.width - round(3840 * k), 0, im.width, im.height)), "grid")  # the last 64 m, up to the line
