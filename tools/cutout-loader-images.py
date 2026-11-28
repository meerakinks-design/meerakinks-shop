#!/usr/bin/env python3
"""Prépare les images produit du loader : WebP sans arrière-plan, recadrées au plus près du flacon.

Usage :
  python3 -I tools/cutout-loader-images.py <dossier sources> <dossier sortie> [--check <dossier contrôle>]
  Les sources sont des PNG (ou WebP) avec canal alpha ; un nom par produit est lu dans NAMES ci-dessous.

Ce que fait le script, pour chaque image :
  1. lit l'alpha d'origine (ici les images sont déjà détourées : le « fond noir » vu dans certains lecteurs est de la transparence) ;
     si l'image n'a pas d'alpha utile, retombe sur un détourage GrabCut (rectangle initial + seuils luminance/saturation) ;
  2. garde la plus grande forme (supprime les poussières), bouche les petits trous, adoucit le bord de 1 px ;
  3. décontamine le bord : la couleur des pixels semi-transparents est remplacée par celle de l'intérieur opaque proche
     (aucun liseré noir, blanc ou orange du halo) ;
  4. recadre à 2 % de marge autour du produit, ramène le grand côté à 720 px max, enregistre en WebP (qualité 85, alpha).
"""
import argparse
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

# nom du fichier de sortie -> nom du fichier source (sans extension)
NAMES = {
    'elixir-wunter': 'e7742fdf-image',
    'mousse-kinky': '57ce2271-image',
    'velvet': '10ea0c4c-image',
    'slik': '1168dd74-image',
    'brume': '47592dda-image',
}
MAX_SIDE = 720
MARGIN = 0.02
QUALITY = 85
BACKGROUNDS = {'beige': (248, 238, 220), 'orange': (244, 124, 38), 'peche': (242, 181, 144)}


def load_rgba(path: Path) -> np.ndarray:
    return np.array(Image.open(path).convert('RGBA'))


def grabcut_alpha(rgb: np.ndarray) -> np.ndarray:
    """Repli : détourage d'un produit sur fond noir quand l'image n'a pas d'alpha utile."""
    h, w = rgb.shape[:2]
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    lum = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    mask[(lum < 12)] = cv2.GC_BGD
    mask[(hsv[..., 1] > 120) & (lum > 60)] = cv2.GC_FGD  # étiquette orange saturée = sûrement le produit
    mask[: int(h * 0.01)] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(rgb, mask, None, bgd, fgd, 5, cv2.GC_INIT_WITH_MASK)
    return np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)


def clean_alpha(alpha: np.ndarray) -> np.ndarray:
    solid = (alpha > 127).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    if count > 1:
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        solid = (labels == keep).astype(np.uint8)
    # bouche les trous internes
    inv = 1 - solid
    count, labels, stats, _ = cv2.connectedComponentsWithStats(inv, connectivity=4)
    border = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    for index in range(1, count):
        if index not in border:
            solid[labels == index] = 1
    # alpha final : alpha d'origine limité à la forme (sans poussière), bord adouci de 1 px
    out = np.where(solid > 0, np.maximum(alpha, 255 * (cv2.erode(solid, np.ones((3, 3), np.uint8)))), 0).astype(np.uint8)
    # bord : on retire 1 px de franges très faibles, puis on adoucit
    out = cv2.GaussianBlur(out, (0, 0), 0.8)
    out[solid == 0] = np.minimum(out[solid == 0], 255)  # le flou peut déborder d'1 px : c'est voulu (bord doux)
    far = cv2.dilate(solid, np.ones((7, 7), np.uint8)) == 0
    out[far] = 0
    return out


def decontaminate(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Remplace la couleur des pixels de bord (alpha < 250) par celle de l'intérieur opaque le plus proche."""
    interior = (alpha >= 250).astype(np.uint8)
    interior = cv2.erode(interior, np.ones((3, 3), np.uint8))  # un pixel de marge : le vrai intérieur
    to_fix = (interior == 0).astype(np.uint8) * 255
    fixed = cv2.inpaint(np.ascontiguousarray(rgb), to_fix, 3, cv2.INPAINT_TELEA)
    return fixed


def process(src: Path) -> Image.Image:
    rgba = load_rgba(src)
    rgb, alpha = rgba[..., :3], rgba[..., 3]
    if (alpha > 127).mean() > 0.97 or (alpha > 127).mean() < 0.02:  # pas d'alpha utile
        alpha = grabcut_alpha(rgb)
    alpha = clean_alpha(alpha)
    rgb = decontaminate(rgb, alpha)
    ys, xs = np.where(alpha > 8)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    mx, my = int((x1 - x0) * MARGIN), int((y1 - y0) * MARGIN)
    x0, x1 = max(0, x0 - mx), min(rgb.shape[1], x1 + mx)
    y0, y1 = max(0, y0 - my), min(rgb.shape[0], y1 + my)
    out = Image.fromarray(np.dstack([rgb, alpha])[y0:y1, x0:x1], 'RGBA')
    scale = MAX_SIDE / max(out.size)
    if scale < 1:
        # redimensionne en alpha pré-multiplié pour ne pas ré-introduire de liseré sombre
        arr = np.array(out).astype(np.float32)
        arr[..., :3] *= arr[..., 3:4] / 255.0
        size = (round(out.size[0] * scale), round(out.size[1] * scale))
        pm = cv2.resize(arr, size, interpolation=cv2.INTER_AREA)
        a = pm[..., 3:4]
        rgb_s = np.where(a > 0.5, pm[..., :3] * 255.0 / np.maximum(a, 1e-3), 0)
        out = Image.fromarray(np.clip(np.dstack([rgb_s, a[..., 0]]), 0, 255).astype(np.uint8), 'RGBA')
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('sources', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--check', type=Path, default=None)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for name, source in NAMES.items():
        path = next((p for p in (args.sources / f'{source}.png', args.sources / f'{source}.webp') if p.exists()), None)
        if path is None:
            print(f'manquant : {source}', file=sys.stderr)
            return 1
        image = process(path)
        target = args.output / f'{name}.webp'
        image.save(target, 'WEBP', quality=QUALITY, method=6, exact=True)
        print(f'{name}: {image.size[0]}x{image.size[1]} ratio {image.size[0] / image.size[1]:.3f} {target.stat().st_size / 1024:.1f} Ko')
        if args.check:
            args.check.mkdir(parents=True, exist_ok=True)
            final = Image.open(target).convert('RGBA')
            for bg, color in BACKGROUNDS.items():
                base = Image.new('RGBA', final.size, color + (255,))
                base.alpha_composite(final)
                base.convert('RGB').save(args.check / f'{name}_{bg}.png')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
