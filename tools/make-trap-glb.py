#!/usr/bin/env python3
"""Fabrique les modèles 3D du POT PIÈGE du mini-jeu « Cosmetic Smash » (mode « durer »).

  python3 tools/make-trap-glb.py [dossier de sortie]        (par défaut : public/assets/smash)

Écrit deux fichiers, au même format que les pots produits (lus par src/lib/smash/glb.ts) :
  - trap.glb      : le bocal ENTIER (verre fumé plein de bêtes, étiquette rouge « interdit », couvercle noir) ;
  - trap-cut.glb  : le même bocal COUPÉ au plan x = 0 : deux moitiés (+x et −x) dont la face de coupe montre l'intérieur grouillant,
                    et un disque « trap_cream_core » (le nom finit par « cream_core » : c'est la convention du chargeur) qui apparaît
                    au cœur de la coupe.

Géométrie : une surface de révolution (« tour »), axe Y vers le haut, bocal de hauteur 1 posé sur y = 0. Les textures sont peintes
ici même (aucune image à fournir) : le verre est enroulé autour du bocal avec l'étiquette face à l'observateur (u = 0,5), la coupe
est un plan z / y.

Dépendance : Pillow (pip install pillow). Les fichiers sont déterministes : relancer le script redonne les mêmes octets.
"""
import io
import json
import math
import random
import struct
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

# --------------------------------------------------------------------------------------------------------------------
# Profil du bocal : (rayon, hauteur), du centre du fond jusqu'en haut. Les arêtes sont arrondies : normales lisses.
# --------------------------------------------------------------------------------------------------------------------
GLASS_PROFILE = [
    (0.0, 0.0), (0.26, 0.0), (0.345, 0.012), (0.382, 0.042), (0.39, 0.09),
    (0.39, 0.68), (0.384, 0.72), (0.345, 0.762), (0.29, 0.792), (0.266, 0.818), (0.266, 0.862),
]
LID_PROFILE = [
    (0.296, 0.846), (0.306, 0.858), (0.306, 0.972), (0.292, 0.992), (0.24, 1.0), (0.0, 1.0),
]
BODY_TOP = 0.68  # hauteur jusqu'où le bocal est rempli de bêtes
WALL = 0.03  # épaisseur de la paroi de verre (pour l'image de la coupe)
RING = 48  # segments autour de l'axe (entier : 2 moitiés de RING/2)
GLASS_TEX = (768, 384)
CUT_TEX = (384, 384)
R_MAX = 0.39


def interp(profile, y):
    """Rayon du profil à la hauteur y (interpolation linéaire), ou None hors du profil."""
    best = None
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        lo, hi = min(y0, y1), max(y0, y1)
        if y < lo - 1e-9 or y > hi + 1e-9 or hi - lo < 1e-9:
            continue
        r = r0 + (r1 - r0) * ((y - y0) / (y1 - y0))
        best = r if best is None else max(best, r)
    return best


def outer_radius(y):
    values = [v for v in (interp(GLASS_PROFILE, y), interp(LID_PROFILE, y)) if v is not None]
    return max(values) if values else None


def section_rows():
    """Lignes (hauteur, rayon) de la coupe : les hauteurs de tous les sommets des profils, rayon = enveloppe des deux profils."""
    rows = []
    for y in sorted({round(y, 5) for _, y in GLASS_PROFILE + LID_PROFILE}):
        r = outer_radius(y)
        if r is not None:
            rows.append((y, r))
    return rows


# --------------------------------------------------------------------------------------------------------------------
# Peinture : bêtes (punaise, pou, cafard), vues de dessus, tête vers le haut. Même esprit que src/lib/smash/bugs.ts.
# --------------------------------------------------------------------------------------------------------------------
SS = 3  # sur-échantillonnage des petites images de bêtes


def bez(p0, c1, c2, p1, n=10):
    pts = []
    for i in range(1, n + 1):
        t = i / n
        a = (1 - t) ** 3
        b = 3 * (1 - t) ** 2 * t
        c = 3 * (1 - t) * t ** 2
        d = t ** 3
        pts.append((a * p0[0] + b * c1[0] + c * c2[0] + d * p1[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p1[1]))
    return pts


def shield():
    pts = [(0.0, -11.2)]
    segs = [
        ((2.2, -11.2), (3.1, -9.6), (3.2, -8.2)), ((5.5, -7.6), (8.4, -5.6), (8.4, -3.2)), ((8.6, 3), (7.4, 8.2), (3.8, 10.8)),
        ((2.2, 11.8), (-2.2, 11.8), (-3.8, 10.8)), ((-7.4, 8.2), (-8.6, 3), (-8.4, -3.2)), ((-8.4, -5.6), (-5.5, -7.6), (-3.2, -8.2)),
        ((-3.1, -9.6), (-2.2, -11.2), (0.0, -11.2)),
    ]
    for c1, c2, end in segs:
        pts += bez(pts[-1], c1, c2, end)
    return pts


PUNAISE = [((168, 146, 82), (111, 93, 44), (44, 34, 16)), ((154, 106, 66), (93, 58, 31), (36, 20, 8)), ((127, 138, 76), (72, 83, 42), (28, 35, 16))]
CAFARD = [((184, 103, 44), (107, 52, 22), (34, 13, 5)), ((158, 85, 40), (85, 39, 15), (26, 10, 4)), ((138, 74, 34), (67, 32, 12), (21, 8, 3))]
POU = [((227, 214, 180), (185, 164, 122), (106, 86, 50)), ((214, 199, 162), (168, 148, 102), (95, 77, 44)), ((194, 74, 58), (126, 36, 24), (46, 12, 8))]

BUG_LENGTH = {"punaise": 23, "pou": 10, "cafard": 31}


def bug_sprite(species, variant, px_per_unit):
    """Une bête (RGBA, tête vers le haut) dans une boîte de 44 × 46 unités centrée, pattes comprises."""
    s = px_per_unit * SS
    w, h = int(44 * s), int(46 * s)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = w / 2, h / 2

    def P(x, y):
        return (cx + x * s, cy + y * s)

    def poly(points, fill, scale=1.0):
        d.polygon([P(x * scale, y * scale) for x, y in points], fill=fill)

    def ell(x, y, rx, ry, fill):
        d.ellipse([P(x - rx, y - ry), P(x + rx, y + ry)], fill=fill)

    rnd = random.Random(31 + variant * 7)
    legs = {"punaise": ([(-5.2, 4.6), (-0.4, 6.8), (4.6, 5.4)], (5.4, 6.2), (48, 6, -42), 0.95, (36, 22, 8), (-9.8, 9.5)),
            "pou": ([(-1.9, 1.5), (-0.8, 2.0), (0.5, 1.8)], (2.6, 3.0), (42, 6, -38), 0.62, (74, 58, 34), (-4.8, 2.6)),
            "cafard": ([(-10.0, 3.8), (-4.4, 5.4), (3.0, 5.6)], (8.4, 10.4), (50, 4, -46), 1.1, (42, 18, 6), (-15.0, 26.0))}[species]
    attach, (s1, s2), base, lw, lcol, (ay, alen) = legs
    for side in (-1, 1):
        for (ay_, ax_), deg in zip(attach, base):
            a = math.radians(deg + rnd.uniform(-14, 14))
            kx, ky = side * (ax_ + math.cos(a) * s1), ay_ - math.sin(a) * s1
            sh = a - 0.5
            fx, fy = kx + side * math.cos(sh) * s2, ky - math.sin(sh) * s2
            d.line([P(side * ax_ * 0.55, ay_), P(side * ax_, ay_), P(kx, ky), P(fx, fy)], fill=lcol + (255,), width=max(1, int(lw * s)), joint="curve")
        wob = rnd.uniform(-0.2, 0.2) * alen
        d.line([P(side * 1.6, ay), P(side * (1.6 + alen * 0.42 + wob), ay - alen * 0.5), P(side * (1.6 + alen * 0.22 + wob * 1.8), ay - alen)], fill=lcol + (255,), width=max(1, int(0.6 * s)))

    if species == "punaise":
        light, base_c, dark = PUNAISE[variant % 3]
        body = shield()
        poly(body, dark + (255,))
        poly(body, base_c + (255,), 0.9)
        poly(body, light + (255,), 0.55)
        for _ in range(20):
            x, y = rnd.uniform(-6, 6), rnd.uniform(-6, 8)
            ell(x, y, 0.45, 0.45, (24, 14, 6, 150))
        d.polygon([P(-7.6, -3.4), P(-4.8, -6.6), P(4.8, -6.6), P(7.6, -3.4), P(0, -2.4)], fill=(28, 18, 8, 120))
        d.polygon([P(-4.4, -3), P(4.4, -3), P(0, 7.4)], fill=light + (255,))
        ell(0, 6.5, 0.9, 0.9, (232, 220, 176, 255))
        ell(0, -8.9, 2.7, 2.5, base_c + (255,))
        for x in (-1.95, 1.95):
            ell(x, -8.4, 0.85, 0.85, (8, 5, 3, 255))
        d.line([P(x, y) for x, y in body] + [P(*body[0])], fill=(18, 10, 4, 255), width=max(1, int(0.7 * s)))
    elif species == "cafard":
        light, base_c, dark = CAFARD[variant % 3]
        ell(0, 3.4, 6.5, 12.4, dark + (255,))
        ell(-0.5, 3, 5.6, 11.4, base_c + (255,))
        ell(-1.8, 0.6, 3.0, 8.0, light + (255,))
        d.line([P(0, -4.6), P(0.5, 6), P(0, 15.8)], fill=(14, 5, 2, 255), width=max(1, int(0.7 * s)))
        ell(0, -8.7, 5.8, 4.7, (217, 162, 75, 255))
        ell(0, -8.6, 3.5, 2.8, dark + (255,))
        ell(0, -13.4, 2.6, 2.7, base_c + (255,))
        for x in (-1.6, 1.6):
            ell(x, -13.7, 0.85, 0.85, (8, 5, 3, 255))
    else:
        light, base_c, dark = POU[variant % 3]
        tan = POU[0] if variant != 2 else POU[1]
        ell(0, 2.4, 2.9, 3.7, base_c + (255,))
        ell(-0.6, 1.6, 1.6, 2.4, light + (255,))
        for k in range(5):
            y = k * 1.35
            d.arc([P(-2.6, y - 0.4), P(2.6, y + 0.9)], 10, 170, fill=dark + (255,), width=max(1, int(0.3 * s)))
        ell(0, -1.4, 2.1, 1.5, tan[1] + (255,))
        ell(0, -3.9, 1.5, 1.35, tan[1] + (255,))
        for x in (-0.95, 0.95):
            ell(x, -4.15, 0.36, 0.36, (18, 10, 5, 255))
    img = img.filter(ImageFilter.GaussianBlur(radius=0.35 * SS))
    return img.resize((w // SS, h // SS), Image.LANCZOS)


def safe_composite(canvas, sprite, x, y):
    """alpha_composite qui accepte une position négative ou qui déborde (la partie hors image est simplement coupée)."""
    left, top = max(0, -x), max(0, -y)
    right, bottom = min(sprite.width, canvas.width - x), min(sprite.height, canvas.height - y)
    if right <= left or bottom <= top:
        return
    canvas.alpha_composite(sprite.crop((left, top, right, bottom)), (x + left, y + top))


class Bugs:
    """Réserve de sprites (9) : on les tourne et on les colle."""

    def __init__(self, px_per_unit):
        self.px = px_per_unit
        self.sprites = {(sp, v): bug_sprite(sp, v, px_per_unit) for sp in BUG_LENGTH for v in range(3)}

    def paste(self, canvas, x, y, length_px, angle_deg, species, variant):
        sprite = self.sprites[(species, variant)]
        k = length_px / (BUG_LENGTH[species] * self.px)
        scaled = sprite.resize((max(2, int(sprite.width * k)), max(2, int(sprite.height * k))), Image.BILINEAR).rotate(angle_deg, resample=Image.BICUBIC, expand=True)
        safe_composite(canvas, scaled, int(x - scaled.width / 2), int(y - scaled.height / 2))


def scatter(canvas, bugs, rnd, box, count, scale):
    """Entasse `count` bêtes dans `box` (x0, y0, x1, y1), les plus lointaines d'abord."""
    x0, y0, x1, y1 = box
    placed = []
    for _ in range(count):
        species = rnd.choices(["punaise", "pou", "cafard"], [0.5, 0.3, 0.2])[0]
        placed.append((rnd.uniform(x0, x1), rnd.uniform(y0, y1), species, rnd.randrange(3), rnd.uniform(0, 360)))
    placed.sort(key=lambda p: p[1])
    for x, y, species, variant, angle in placed:
        length = {"punaise": 21, "pou": 11, "cafard": 29}[species] * scale * rnd.uniform(0.85, 1.2)
        bugs.paste(canvas, x, y, length, angle, species, variant)


# --------------------------------------------------------------------------------------------------------------------
# Textures
# --------------------------------------------------------------------------------------------------------------------
def vertical_gradient(size, top, bottom):
    w, h = size
    img = Image.new("RGBA", size)
    px = img.load()
    for y in range(h):
        t = y / (h - 1)
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
        for x in range(w):
            px[x, y] = c
    return img


def paint_label(img, bugs):
    """Étiquette rouge face à l'observateur (u = 0,5) : rond blanc, punaise noire, barre oblique d'interdiction."""
    w, h = img.size
    ss = 3
    layer = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx = w * ss // 2
    half = int(w * ss * 0.17)
    top, bot = int(h * ss * 0.5), int(h * ss * 0.79)
    d.rounded_rectangle([cx - half, top, cx + half, bot], radius=int(6 * ss), fill=(190, 36, 26, 255))
    d.rounded_rectangle([cx - half + 2 * ss, top + 2 * ss, cx + half - 2 * ss, bot - 2 * ss], radius=int(5 * ss), outline=(255, 238, 216, 255), width=2 * ss)
    mid = (top + bot) // 2
    r = int((bot - top) * 0.36)
    d.ellipse([cx - r, mid - r, cx + r, mid + r], fill=(250, 240, 224, 255))
    layer = layer.resize((w, h), Image.LANCZOS)
    img.alpha_composite(layer)
    # Punaise noire au centre du rond (sprite teinté sombre), puis anneau rouge et barre oblique.
    mid_px, r_px = (int(h * 0.5) + int(h * 0.79)) // 2, int((h * 0.79 - h * 0.5) * 0.36)
    bug = bugs.sprites[("punaise", 1)]
    k = (r_px * 1.15) / (BUG_LENGTH["punaise"] * bugs.px)
    bug = bug.resize((max(2, int(bug.width * k)), max(2, int(bug.height * k))), Image.BILINEAR)
    img.alpha_composite(bug, (w // 2 - bug.width // 2, mid_px - bug.height // 2))
    d2 = ImageDraw.Draw(img)
    d2.ellipse([w // 2 - r_px, mid_px - r_px, w // 2 + r_px, mid_px + r_px], outline=(196, 40, 30, 255), width=max(2, int(r_px * 0.16)))
    off = int(r_px * 0.7)
    d2.line([(w // 2 - off, mid_px + off), (w // 2 + off, mid_px - off)], fill=(196, 40, 30, 255), width=max(2, int(r_px * 0.16)))


def glass_texture(bugs, rnd):
    w, h = GLASS_TEX
    img = vertical_gradient(GLASS_TEX, (66, 76, 46), (30, 38, 20))
    d = ImageDraw.Draw(img)
    # Légères traînées de condensation sur l'épaule et le col.
    for _ in range(40):
        x = rnd.randrange(w)
        d.line([(x, int(h * 0.12)), (x + rnd.randint(-3, 3), int(h * rnd.uniform(0.2, 0.34)))], fill=(120, 140, 100, 40), width=1)
    # Les bêtes, vues à travers le verre : sur toute la hauteur remplie, un peu au-dessus aussi (quelques-unes collées à la paroi).
    y_top = int(h * (1 - BODY_TOP))
    scatter(img, bugs, rnd, (0, y_top, w, int(h * 0.97)), 78, 1.9)
    scatter(img, bugs, rnd, (0, int(h * 0.26), w, y_top), 5, 1.9)
    # Voile de verre fumé par-dessus : les bêtes sont DERRIÈRE la paroi.
    veil = Image.new("RGBA", img.size, (10, 16, 6, 38))
    img.alpha_composite(veil)
    paint_label(img, bugs)
    # Raccord horizontal : le bord droit reprend le gauche (le dos du bocal ne se voit jamais, mais la couture ne doit pas se voir).
    return img.convert("RGB")


def cut_texture(bugs, rnd):
    """Coupe du bocal (plan z / y) : paroi de verre, grouillement de bêtes, couvercle en métal sombre."""
    w, h = CUT_TEX
    img = Image.new("RGBA", CUT_TEX, (16, 14, 8, 255))
    d = ImageDraw.Draw(img)

    def px_x(z):
        return (z + R_MAX) / (2 * R_MAX) * w

    def px_y(y):
        return (1 - y) * h

    scatter(img, bugs, rnd, (w * 0.08, px_y(BODY_TOP), w * 0.92, h * 0.96), 70, 1.55)
    scatter(img, bugs, rnd, (w * 0.2, px_y(0.8), w * 0.8, px_y(BODY_TOP)), 3, 1.55)
    # Couvercle : métal sombre vu en coupe, avec la bague rouge dessous.
    d.rectangle([0, 0, w, px_y(0.846)], fill=(44, 46, 52, 255))
    d.rectangle([0, px_y(0.99), w, px_y(0.99) + 2], fill=(120, 124, 132, 255))
    d.rectangle([0, px_y(0.856) - 3, w, px_y(0.846) + 2], fill=(176, 36, 26, 255))
    # Paroi de verre : un liseré clair le long du profil, des deux côtés.
    for sign in (-1, 1):
        pts = [(px_x(sign * outer_radius(y)), px_y(y)) for y in [i / 80 for i in range(0, 86)] if outer_radius(y)]
        d.line(pts, fill=(132, 156, 118, 255), width=int(WALL * h * 0.9), joint="curve")
    return img.convert("RGB")


def jpeg(img, quality):
    out = io.BytesIO()
    img.save(out, "JPEG", quality=quality, optimize=True, progressive=True)
    return out.getvalue()


# --------------------------------------------------------------------------------------------------------------------
# Maillages
# --------------------------------------------------------------------------------------------------------------------
class Mesh:
    def __init__(self):
        self.pos, self.nor, self.uv, self.idx = [], [], [], []

    def vertex(self, p, n, uv):
        self.pos.append(p)
        self.nor.append(n)
        self.uv.append(uv)
        return len(self.pos) - 1

    def tri(self, a, b, c):
        self.idx += [a, b, c]


def profile_normals(profile):
    """Normale sortante (nr, ny) de chaque sommet du profil : moyenne des deux segments voisins."""
    segs = []
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        dr, dy = r1 - r0, y1 - y0
        length = math.hypot(dr, dy) or 1
        segs.append((dy / length, -dr / length))
    normals = []
    for i in range(len(profile)):
        a = segs[max(0, i - 1)]
        b = segs[min(len(segs) - 1, i)]
        nr, ny = a[0] + b[0], a[1] + b[1]
        length = math.hypot(nr, ny) or 1
        normals.append((nr / length, ny / length))
    return normals


def lathe(profile, a0, a1, steps, v_of=lambda y: 1 - y):
    """Surface de révolution de l'angle a0 à a1 (x = r·sin a, z = r·cos a : a = 0 face à l'observateur)."""
    mesh = Mesh()
    normals = profile_normals(profile)
    rows = []
    for (r, y), (nr, ny) in zip(profile, normals):
        row = []
        for j in range(steps + 1):
            a = a0 + (a1 - a0) * j / steps
            u = (a + math.pi) / (2 * math.pi)
            row.append(mesh.vertex((r * math.sin(a), y, r * math.cos(a)), (nr * math.sin(a), ny, nr * math.cos(a)), (u, v_of(y))))
        rows.append(row)
    for i in range(len(profile) - 1):
        for j in range(steps):
            a, b, c, d = rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]
            if profile[i][0] == 0 and profile[i + 1][0] == 0:
                continue
            mesh.tri(a, b, c)
            mesh.tri(a, c, d)
    return mesh


def section(rows, normal_x, scale=1.0, x=0.0):
    """Plan de coupe (z / y) à l'abscisse x : une bande de triangles entre les lignes du profil."""
    mesh = Mesh()
    ids = []
    for y, r in rows:
        rr = r * scale
        yy = 0.5 + (y - 0.5) * scale
        left = mesh.vertex((x, yy, -rr), (normal_x, 0.0, 0.0), ((-rr + R_MAX) / (2 * R_MAX), 1 - yy))
        right = mesh.vertex((x, yy, rr), (normal_x, 0.0, 0.0), ((rr + R_MAX) / (2 * R_MAX), 1 - yy))
        ids.append((left, right))
    for (l0, r0), (l1, r1) in zip(ids, ids[1:]):
        if normal_x < 0:  # visible depuis −x : sens horaire vu depuis +x
            mesh.tri(l0, r0, r1)
            mesh.tri(l0, r1, l1)
        else:
            mesh.tri(l0, r1, r0)
            mesh.tri(l0, l1, r1)
    return mesh


# --------------------------------------------------------------------------------------------------------------------
# GLB
# --------------------------------------------------------------------------------------------------------------------
class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors, self.meshes, self.nodes, self.materials, self.images, self.textures = [], [], [], [], [], [], []

    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        view = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}
        if target:
            view["target"] = target
        self.bin += data
        self.views.append(view)
        return len(self.views) - 1

    def _accessor(self, data, comp, count, kind, target, lo=None, hi=None):
        acc = {"bufferView": self._view(data, target), "componentType": comp, "count": count, "type": kind}
        if lo is not None:
            acc["min"], acc["max"] = lo, hi
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def image(self, jpeg_bytes):
        self.images.append({"bufferView": self._view(jpeg_bytes), "mimeType": "image/jpeg"})
        self.textures.append({"source": len(self.images) - 1})
        return len(self.textures) - 1

    def material(self, name, color, metallic, roughness, texture=None, double_sided=False):
        pbr = {"baseColorFactor": color, "metallicFactor": metallic, "roughnessFactor": roughness}
        if texture is not None:
            pbr["baseColorTexture"] = {"index": texture}
        material = {"name": name, "pbrMetallicRoughness": pbr}
        if double_sided:
            material["doubleSided"] = True
        self.materials.append(material)
        return len(self.materials) - 1

    def node(self, name, mesh, material):
        n = len(mesh.pos)
        flat = [c for p in mesh.pos for c in p]
        pos = self._accessor(struct.pack(f"<{len(flat)}f", *flat), 5126, n, "VEC3", 34962, [min(flat[i::3]) for i in range(3)], [max(flat[i::3]) for i in range(3)])
        nor = self._accessor(struct.pack(f"<{n * 3}f", *[c for p in mesh.nor for c in p]), 5126, n, "VEC3", 34962)
        uv = self._accessor(struct.pack(f"<{n * 2}f", *[c for p in mesh.uv for c in p]), 5126, n, "VEC2", 34962)
        idx = self._accessor(struct.pack(f"<{len(mesh.idx)}H", *mesh.idx), 5123, len(mesh.idx), "SCALAR", 34963)
        self.meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": pos, "NORMAL": nor, "TEXCOORD_0": uv}, "indices": idx, "material": material, "mode": 4}]})
        self.nodes.append({"name": name, "mesh": len(self.meshes) - 1})

    def write(self, path):
        js = {"asset": {"version": "2.0", "generator": "tools/make-trap-glb.py"}, "scene": 0, "scenes": [{"nodes": list(range(len(self.nodes)))}],
              "nodes": self.nodes, "meshes": self.meshes, "materials": self.materials, "accessors": self.accessors, "bufferViews": self.views,
              "buffers": [{"byteLength": len(self.bin)}]}
        if self.images:
            js["images"], js["textures"] = self.images, self.textures
        text = json.dumps(js, separators=(",", ":")).encode()
        text += b" " * ((4 - len(text) % 4) % 4)
        binary = bytes(self.bin) + b"\x00" * ((4 - len(self.bin) % 4) % 4)
        total = 12 + 8 + len(text) + 8 + len(binary)
        Path(path).write_bytes(struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + binary)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "public/assets/smash")
    out.mkdir(parents=True, exist_ok=True)
    rnd = random.Random(2026)
    bugs = Bugs(6)
    glass_jpg = jpeg(glass_texture(bugs, rnd), 80)
    cut_jpg = jpeg(cut_texture(bugs, rnd), 80)

    # --- Bocal entier -----------------------------------------------------------------------------------------------
    whole = Glb()
    glass = whole.material("Smoked glass", [1, 1, 1, 1], 0.0, 0.2, whole.image(glass_jpg))
    lid = whole.material("Dark lid", [0.16, 0.16, 0.18, 1], 0.8, 0.38)
    whole.node("trap_glass", lathe(GLASS_PROFILE, -math.pi, math.pi, RING), glass)
    whole.node("trap_lid", lathe(LID_PROFILE, -math.pi, math.pi, RING), lid)
    whole.write(out / "trap.glb")

    # --- Bocal coupé : deux moitiés (+x puis −x) et le disque de l'intérieur -----------------------------------------------
    cut = Glb()
    glass = cut.material("Smoked glass", [1, 1, 1, 1], 0.0, 0.2, cut.image(glass_jpg))
    lid = cut.material("Dark lid", [0.16, 0.16, 0.18, 1], 0.8, 0.38)
    cross_tex = cut.image(cut_jpg)
    interior = cut.material("Bug interior", [1, 1, 1, 1], 0.0, 0.45, cross_tex, double_sided=True)
    rows = section_rows()
    half = RING // 2
    for name, a0, a1, nx in (("pos", 0.0, math.pi, -1.0), ("neg", -math.pi, 0.0, 1.0)):
        for tag, profile, material in (("glass", GLASS_PROFILE, glass), ("lid", LID_PROFILE, lid)):
            cut.node(f"trap_half_{name}_{tag}", lathe(profile, a0, a1, half), material)
        # La face de coupe est décalée d'un rien du côté de SA moitié : le chargeur range un nœud selon le signe de son centre en x.
        cut.node(f"trap_half_{name}_face", section(rows, nx, x=-nx * 0.0008), interior)
    cut.node("trap_cream_core", section(rows, 1.0, 0.94), interior)
    cut.write(out / "trap-cut.glb")
    for name in ("trap.glb", "trap-cut.glb"):
        print(f"{name}: {(out / name).stat().st_size / 1024:.0f} Ko")


if __name__ == "__main__":
    main()
