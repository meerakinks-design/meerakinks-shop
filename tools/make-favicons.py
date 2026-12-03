#!/usr/bin/env python3
"""Régénère les icônes de l'onglet du navigateur et de Google à partir de public/brand/favicon-icon.png.

    python3 tools/make-favicons.py

Pourquoi : le dessin d'origine est large (deux chignons) et transparent. Posé tel quel dans un carré de 16 à 48 px, il
devient minuscule et marron sur le fond sombre d'un onglet : illisible. On le recadre sur son contenu, on le pose sur un
disque beige (couleur de la charte) et on produit :
  - public/favicon.ico            16, 32 et 48 px (PNG dans l'ICO)
  - public/brand/favicon-48.png   48 px  (Google demande un multiple de 48 px)
  - public/brand/favicon-192.png  192 px (manifeste, Android)
Le fichier favicon-icon.png (512 px) n'est PAS modifié : il sert d'illustration dans le héros et l'admin.
"""
from __future__ import annotations

import io
import struct
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public" / "brand" / "favicon-icon.png"
BEIGE = (248, 238, 220, 255)  # --color-beige
FILL = 0.88  # largeur du dessin, en part du diamètre du disque
SUPERSAMPLE = 4


def crop_to_content(image: Image.Image) -> Image.Image:
    alpha = image.getchannel("A").point(lambda value: 255 if value > 8 else 0)
    box = alpha.getbbox()
    if box is None:
        raise SystemExit("favicon-icon.png est vide.")
    return image.crop(box)


def render(art: Image.Image, size: int) -> Image.Image:
    big = size * SUPERSAMPLE
    canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    ImageDraw.Draw(canvas).ellipse((0, 0, big - 1, big - 1), fill=BEIGE)
    width = int(big * FILL)
    height = round(art.size[1] * width / art.size[0])
    canvas.alpha_composite(art.resize((width, height), Image.LANCZOS), ((big - width) // 2, (big - height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def png_bytes(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def write_ico(path: Path, images: list[Image.Image]) -> None:
    """ICO « PNG dans ICO » : chaque taille est rendue séparément (pas de réduction automatique)."""
    blobs = [png_bytes(image) for image in images]
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    directory = b""
    for image, blob in zip(images, blobs):
        width, height = image.size
        directory += struct.pack("<BBBBHHII", width % 256, height % 256, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
    path.write_bytes(header + directory + b"".join(blobs))


def main() -> None:
    art = crop_to_content(Image.open(SOURCE).convert("RGBA"))
    write_ico(ROOT / "public" / "favicon.ico", [render(art, size) for size in (16, 32, 48)])
    (ROOT / "public" / "brand" / "favicon-48.png").write_bytes(png_bytes(render(art, 48)))
    (ROOT / "public" / "brand" / "favicon-192.png").write_bytes(png_bytes(render(art, 192)))
    print("favicon.ico (16/32/48), brand/favicon-48.png, brand/favicon-192.png écrits.")


if __name__ == "__main__":
    main()
