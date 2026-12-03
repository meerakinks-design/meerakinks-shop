#!/usr/bin/env python3
"""Prépare les GLB « produit » du site pour le mini-jeu « Cosmetic Smash » (version allégée).

  python3 tools/optimize-product-glb.py [--triangles 5000] <produit.glb> <nom> <dossier de sortie>

Exemple (c'est ce qui a produit les fichiers de `public/assets/smash`) :

  python3 tools/optimize-product-glb.py --turn -90 --round public/models/fluffy-kinks-jar.glb jar public/assets/smash
  python3 tools/optimize-product-glb.py --turn -90 --triangles 3800 public/models/elixir-winter-50ml.glb dropper public/assets/smash
  python3 tools/optimize-product-glb.py --turn -90 --triangles 3800 public/models/brume-spray-200ml.glb bottle public/assets/smash
  python3 tools/optimize-product-glb.py --turn -90 --round meera_kinks_velvet_250ml_optimise velvet public/assets/smash
  python3 tools/optimize-product-glb.py --turn -90 --round fluffy_kinks_jar_120g fluffy public/assets/smash
  python3 tools/optimize-product-glb.py --turn -90 --triangles 3800 449248_bouteille_3d_optimisee_sous_5mo slik public/assets/smash

(`--turn -90` amène l'étiquette de chaque produit face au joueur : le jeu regarde vers +z.)

Le fichier d'origine (public/models/*.glb, celui de la fiche produit) n'est JAMAIS modifié. Le script écrit deux fichiers :

  <nom>.glb      le pot entier
  <nom>-cut.glb  le pot coupé en deux moitiés (x ≥ 0 et x ≤ 0) + un disque de crème (nœud `<nom>_cream_core`, matériau
                 « Cream interior ») : c'est la convention lue par `src/lib/smash/gl3d.ts`.

Ce que fait le script :
  1. lit le GLB (décompression meshopt comprise, voir tools/meshopt_decode.py), applique la transformation du nœud, remet
     le modèle à l'échelle (hauteur 1) et le centre ;
  2. ALLÈGE le maillage par regroupement de sommets (pot rond avec `--round` : voir plus bas) : une grille régulière dont le pas est ajusté pour atteindre le nombre
     de triangles demandé ; chaque case devient un sommet, placé par minimisation de quadriques (les arêtes vives restent
     vives). La position ne dépend que de la case (aucune fissure entre les « îlots » de texture) ; les coordonnées de
     texture et les normales sont, elles, propres à chaque îlot, donc la texture d'origine est conservée telle quelle ;
  3. ramène la texture de couleur à 512 × 512 (JPEG) ; les textures « métal/rugosité » et « normales » sont abandonnées
     (le jeu les remplace par son éclairage) ; un facteur de rugosité/métal moyen les résume ;
  4. coupe le maillage au plan x = 0 (les triangles à cheval sur le plan sont recoupés) ;
  5. ajoute le disque de crème (ellipsoïde) logé dans le corps du pot ;
  6. quantifie les sommets (KHR_mesh_quantization : positions 16 bits, normales 8 bits, UV 16 bits).
Dépendances : numpy, scipy, Pillow.
"""
import argparse
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meshopt_decode as md  # noqa: E402

TEXTURE_SIZE = 512
JPEG_QUALITY = 82
CREAM_COLOR = [0.9686274509803922, 0.8705882352941177, 0.6980392156862745, 1.0]
COMPONENT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


# --- Lecture ---------------------------------------------------------------------------------------------------------


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, _length = struct.unpack("<4sII", data[:12])
    if magic != b"glTF" or version != 2:
        raise ValueError(f"{path} n'est pas un GLB 2.0")
    offset, js, binary = 12, None, b""
    while offset < len(data):
        length, kind = struct.unpack("<II", data[offset : offset + 8])
        chunk = data[offset + 8 : offset + 8 + length]
        if kind == 0x4E4F534A:
            js = json.loads(chunk)
        elif kind == 0x004E4942:
            binary = chunk
        offset += 8 + length + ((4 - length % 4) % 4)
    return js, binary


class Reader:
    """Lit les accesseurs d'un GLB, avec ou sans EXT_meshopt_compression."""

    def __init__(self, js, binary):
        self.js, self.binary, self.cache = js, binary, {}

    def view_bytes(self, index):
        if index in self.cache:
            return self.cache[index]
        view = self.js["bufferViews"][index]
        ext = view.get("extensions", {}).get("EXT_meshopt_compression")
        if ext is None:
            start = view.get("byteOffset", 0)
            data = np.frombuffer(self.binary, dtype=np.uint8, count=view["byteLength"], offset=start)
        else:
            raw = self.binary[ext["byteOffset"] : ext["byteOffset"] + ext["byteLength"]]
            stride, count, mode = ext["byteStride"], ext["count"], ext["mode"]
            if mode == "ATTRIBUTES":
                data = md.decode_vertex_buffer(raw, count, stride)
                if ext.get("filter", "NONE") == "OCTAHEDRAL":
                    data = md.decode_oct_filter(data, None).view(np.uint8)
                elif ext.get("filter", "NONE") != "NONE":
                    raise ValueError("filtre meshopt non pris en charge : " + ext["filter"])
                data = data.reshape(-1)
            elif mode == "TRIANGLES":
                indices = md.decode_index_buffer(raw, count)
                data = indices.astype(np.uint32 if stride == 4 else np.uint16).view(np.uint8)
            else:
                raise ValueError("mode meshopt non pris en charge : " + mode)
        self.cache[index] = data
        return data

    def accessor(self, index):
        a = self.js["accessors"][index]
        dtype = np.dtype(COMPONENT[a["componentType"]])
        width = COMPONENTS[a["type"]]
        view = self.js["bufferViews"][a["bufferView"]]
        raw = self.view_bytes(a["bufferView"])
        offset = a.get("byteOffset", 0)
        stride = view.get("byteStride") or dtype.itemsize * width
        count = a["count"]
        if stride == dtype.itemsize * width:
            arr = raw[offset : offset + count * stride].view(dtype).reshape(count, width)
        else:
            rows = np.lib.stride_tricks.as_strided(raw[offset:], shape=(count, dtype.itemsize * width), strides=(stride, 1))
            arr = np.ascontiguousarray(rows).view(dtype).reshape(count, width)
        if a["type"] != "SCALAR" and a.get("normalized"):
            info = np.iinfo(dtype)
            arr = np.maximum(arr.astype(np.float64) / info.max, -1.0)
        return arr


def node_matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    rot = np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )
    matrix = np.eye(4)
    matrix[:3, :3] = rot * np.array(node.get("scale", [1, 1, 1]))
    matrix[:3, 3] = node.get("translation", [0, 0, 0])
    return matrix


def load_product(path: Path):
    """→ positions, normales, UV, triangles (tous en float64 / uint32), image de couleur, rugosité, métal."""
    js, binary = read_glb(path)
    reader = Reader(js, binary)
    nodes = [n for n in js["nodes"] if "mesh" in n]
    if len(nodes) != 1 or len(js["meshes"][nodes[0]["mesh"]]["primitives"]) != 1:
        raise ValueError("un seul nœud et une seule primitive attendus")
    node = nodes[0]
    primitive = js["meshes"][node["mesh"]]["primitives"][0]
    attributes = primitive["attributes"]
    positions = reader.accessor(attributes["POSITION"]).astype(np.float64)
    normals = reader.accessor(attributes["NORMAL"]).astype(np.float64)
    uvs = reader.accessor(attributes["TEXCOORD_0"]).astype(np.float64)
    triangles = reader.accessor(primitive["indices"]).astype(np.int64).reshape(-1, 3)
    matrix = node_matrix(node)
    positions = positions @ matrix[:3, :3].T + matrix[:3, 3]
    scale = np.linalg.norm(matrix[:3, :3], axis=0)
    normals = normals @ (matrix[:3, :3] / scale).T
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)

    material = js["materials"][primitive["material"]]
    pbr = material["pbrMetallicRoughness"]

    def image_of(texture_info):
        source = js["textures"][texture_info["index"]]["source"]
        raw = reader.view_bytes(js["images"][source]["bufferView"])
        return Image.open(io.BytesIO(raw.tobytes()))

    color = image_of(pbr["baseColorTexture"]).convert("RGB")
    roughness, metal = 0.5, 0.0
    if "metallicRoughnessTexture" in pbr:
        orm = np.asarray(image_of(pbr["metallicRoughnessTexture"]).convert("RGB")).astype(np.float64) / 255.0
        roughness = float(np.clip(orm[..., 1].mean(), 0.0, 1.0))
        metal = float(np.clip(orm[..., 2].mean(), 0.0, 1.0))
    return positions, normals, uvs, triangles, color, roughness, metal


def recenter(positions):
    """Hauteur 1, centré sur la boîte englobante."""
    low, high = positions.min(axis=0), positions.max(axis=0)
    scale = 1.0 / (high[1] - low[1])
    return (positions - (low + high) / 2.0) * scale


# --- Allègement par regroupement de sommets --------------------------------------------------------------------------


def cell_keys(positions, size):
    origin = positions.min(axis=0) - 0.5 * size
    ijk = np.floor((positions - origin) / size).astype(np.int64)
    dims = ijk.max(axis=0) + 2
    return (ijk[:, 0] * dims[1] + ijk[:, 1]) * dims[2] + ijk[:, 2], ijk, origin


def surviving(cells, triangles):
    corners = cells[triangles]
    keep = (corners[:, 0] != corners[:, 1]) & (corners[:, 1] != corners[:, 2]) & (corners[:, 0] != corners[:, 2])
    corners = corners[keep]
    ordered = np.sort(corners, axis=1)
    _, first = np.unique(ordered, axis=0, return_index=True)
    return np.flatnonzero(keep)[np.sort(first)]


def simplify(positions, normals, uvs, triangles, target):
    used = np.zeros(len(positions), dtype=bool)
    used[triangles.ravel()] = True

    # Îlots de texture : composantes connexes du graphe des sommets (les coutures de texture et les arêtes vives
    # DÉDOUBLENT les sommets, donc séparent les composantes).
    edges = np.concatenate([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]])
    graph = coo_matrix((np.ones(len(edges), dtype=np.int8), (edges[:, 0], edges[:, 1])), shape=(len(positions),) * 2)
    island_count, island = connected_components(graph, directed=False)
    # Un îlot peut se refermer sur lui-même (flanc d'un flacon : l'étiquette fait le tour, la couture de texture sépare u ≈ 0 de
    # u ≈ 1) : deux sommets d'une même case dont les UV sont éloignées ne doivent JAMAIS être fusionnés (leur moyenne
    # tomberait au milieu de la texture). On les sépare par « seau » de UV de 0,1.
    bucket = np.floor(np.clip(uvs, 0, 6.3) / 0.1).astype(np.int64)
    island = island * 4096 + bucket[:, 0] * 64 + bucket[:, 1]
    island_count *= 4096

    keys = None
    low, high = 0.004, 0.2
    for _ in range(22):
        size = (low * high) ** 0.5
        keys, _, _ = cell_keys(positions, size)
        count = len(surviving(keys, triangles))
        if count > target:
            low = size
        else:
            high = size
    size = high
    keys, ijk, origin = cell_keys(positions, size)
    cell_ids = np.unique(keys[used], return_inverse=True)[1]
    cell_of = np.full(len(positions), -1, dtype=np.int64)
    cell_of[used] = cell_ids
    kept = surviving(cell_of, triangles)
    tris = triangles[kept]
    cell_count = int(cell_ids.max()) + 1

    # Quadriques : somme, par case, des plans (pondérés par l'aire) des triangles dont un coin tombe dans la case.
    # Les coins de TOUS les triangles d'origine (pas seulement ceux qui survivent) alimentent leur case : la forme de la
    # surface écrasée reste donc bien représentée.
    quad = np.zeros((cell_count, 4, 4))
    a_all, b_all, c_all = (positions[triangles[:, i]] for i in range(3))
    cross_all = np.cross(b_all - a_all, c_all - a_all)
    area_all = np.linalg.norm(cross_all, axis=1)
    unit_all = cross_all / np.maximum(area_all[:, None], 1e-18)
    plane_all = np.concatenate([unit_all, -(unit_all * a_all).sum(axis=1, keepdims=True)], axis=1)
    outer = plane_all[:, :, None] * plane_all[:, None, :] * (area_all / 2.0)[:, None, None]
    for corner in range(3):
        np.add.at(quad, cell_of[triangles[:, corner]], outer)
    centroid = np.zeros((cell_count, 3))
    members = np.bincount(cell_of[used], minlength=cell_count).astype(np.float64)
    for axis in range(3):
        centroid[:, axis] = np.bincount(cell_of[used], weights=positions[used, axis], minlength=cell_count) / np.maximum(members, 1)
    matrix = quad[:, :3, :3]
    rhs = -quad[:, :3, 3]
    lam = 0.02 * np.trace(matrix, axis1=1, axis2=2) / 3.0 + 1e-12
    system = matrix + lam[:, None, None] * np.eye(3)
    solution = np.linalg.solve(system, (rhs + lam[:, None] * centroid)[:, :, None])[:, :, 0]
    # Une case ne peut pas déplacer son sommet loin d'elle-même.
    first_vertex = np.zeros(cell_count, dtype=np.int64)
    first_vertex[cell_of[used]] = np.flatnonzero(used)
    box_low = origin + ijk[first_vertex] * size - 0.25 * size
    solution = np.clip(solution, box_low, box_low + 1.5 * size)

    # Sommets finaux : une case × un îlot.
    corner_cells = cell_of[tris]
    corner_island = island[tris]
    pair = corner_cells.astype(np.int64) * island_count + corner_island
    unique_pairs, pair_index = np.unique(pair.ravel(), return_inverse=True)
    new_tris = pair_index.reshape(-1, 3)
    pair_of_vertex = np.full(len(positions), -1, dtype=np.int64)
    pair_of_vertex[used] = cell_of[used] * island_count + island[used]
    slot = np.searchsorted(unique_pairs, pair_of_vertex[used])
    slot = np.clip(slot, 0, len(unique_pairs) - 1)
    valid = unique_pairs[slot] == pair_of_vertex[used]
    vertex_ids = np.flatnonzero(used)[valid]
    slot = slot[valid]
    count = np.bincount(slot, minlength=len(unique_pairs)).astype(np.float64)
    new_uv = np.zeros((len(unique_pairs), 2))
    new_normal = np.zeros((len(unique_pairs), 3))
    for axis in range(2):
        new_uv[:, axis] = np.bincount(slot, weights=uvs[vertex_ids, axis], minlength=len(unique_pairs)) / np.maximum(count, 1)
    for axis in range(3):
        new_normal[:, axis] = np.bincount(slot, weights=normals[vertex_ids, axis], minlength=len(unique_pairs))
    cell_normal = np.zeros((cell_count, 3))
    for axis in range(3):
        cell_normal[:, axis] = np.bincount(cell_of[used], weights=normals[used, axis], minlength=cell_count)
    new_cell = unique_pairs // island_count
    own_length = np.linalg.norm(new_normal, axis=1)
    shared = cell_normal[new_cell]
    shared_length = np.linalg.norm(shared, axis=1)
    own = new_normal / np.maximum(own_length[:, None], 1e-12)
    common = shared / np.maximum(shared_length[:, None], 1e-12)
    smooth = ((own * common).sum(axis=1) > np.cos(np.radians(40))) & (shared_length > 0.5 * members[new_cell])
    final_normal = np.where(smooth[:, None], common, own)
    final_normal /= np.maximum(np.linalg.norm(final_normal, axis=1, keepdims=True), 1e-12)
    return solution[new_cell], final_normal, new_uv, new_tris.astype(np.int64), size


# --- Pots ronds : maillage par révolution + nouvel atlas (projection cylindrique + deux disques) ---------------------------
#
# L'atlas d'origine d'un pot « générateur 3D » est un patchwork de centaines d'îlots : dès qu'on allège le maillage, les
# petits détails (étiquette, liseré doré) sont déchirés, et un maillage allégé par regroupement reste bosselé. Pour un
# pot rond (le pot de crème) on repart de zéro : le maillage est le profil du pot tourné autour de son axe, le flanc est
# déplié en bande (angle × hauteur), le dessus et le dessous sont deux disques (vue de dessus). La texture est ensuite
# « cuite » : chaque texel prend la couleur du point le plus proche de la surface d'origine.

ATLAS_W, ATLAS_H = 1024, 512
BAND_H = 320  # hauteur (en texels) de la bande du flanc ; les deux disques occupent les 192 lignes restantes
DISC = ATLAS_H - BAND_H
CAP_NORMAL = 0.75  # |n.y| au-delà duquel un triangle appartient au dessus / au dessous


def douglas_peucker(points, tolerance):
    """Simplifie une polyligne (n, 2) : garde les points qui s'écartent de plus de `tolerance` du segment courant."""
    keep = np.zeros(len(points), dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        if last <= first + 1:
            continue
        a, b = points[first], points[last]
        ab = b - a
        length = np.linalg.norm(ab)
        between = points[first + 1 : last] - a
        if length < 1e-12:
            distance = np.linalg.norm(between, axis=1)
        else:
            distance = np.abs(ab[0] * between[:, 1] - ab[1] * between[:, 0]) / length
        worst = int(np.argmax(distance))
        if distance[worst] > tolerance:
            index = first + 1 + worst
            keep[index] = True
            stack += [(first, index), (index, last)]
    return points[keep]


def lathe_mesh(positions, segments=40, tolerance=0.004, bins=200):
    """Pot rond (axe vertical) : profil (rayon extérieur en fonction de la hauteur) tourné autour de l'axe.
    → positions, triangles (sommets partagés le long de la couture ; pôles = un seul sommet)."""
    radius = np.hypot(positions[:, 0], positions[:, 2])
    low, high = positions[:, 1].min(), positions[:, 1].max()
    edges = np.linspace(low, high, bins + 1)
    which = np.clip(np.digitize(positions[:, 1], edges) - 1, 0, bins - 1)
    profile = []
    for k in range(bins):
        values = radius[which == k]
        if len(values):
            profile.append(((edges[k] + edges[k + 1]) / 2, float(np.percentile(values, 99))))
    profile = np.array(profile)
    # Les extrémités du profil sont posées sur les plans du dessus et du dessous.
    points = np.concatenate([[[0.0, low]], [[profile[0, 1], low]], np.stack([profile[1:-1, 1], profile[1:-1, 0]], axis=1), [[profile[-1, 1], high]], [[0.0, high]]])
    points = douglas_peucker(points, tolerance)
    rings = [(r, y) for r, y in points]
    vertices, faces = [], []
    ring_start = []
    for r, y in rings:
        if r < 1e-9:
            ring_start.append((len(vertices), 1))
            vertices.append([0.0, y, 0.0])
        else:
            ring_start.append((len(vertices), segments))
            for i in range(segments):
                angle = 2 * np.pi * i / segments
                vertices.append([r * np.cos(angle), y, r * np.sin(angle)])
    for k in range(len(rings) - 1):
        (a0, an), (b0, bn) = ring_start[k], ring_start[k + 1]
        if an == 1:  # pôle du bas : éventail ; l'orientation regarde vers le bas
            for i in range(segments):
                faces.append([a0, b0 + (i + 1) % segments, b0 + i])
        elif bn == 1:  # pôle du haut
            for i in range(segments):
                faces.append([a0 + i, a0 + (i + 1) % segments, b0])
        else:
            for i in range(segments):
                j = (i + 1) % segments
                faces.append([a0 + i, a0 + j, b0 + j])
                faces.append([a0 + i, b0 + j, b0 + i])
    return np.array(vertices), np.array(faces, dtype=np.int64), len(rings)


def smooth_normals(p, faces):
    """Normales lissées du maillage allégé (moyenne des normales de faces pondérée par l'aire)."""
    a, b, c = (p[faces[:, i]] for i in range(3))
    face_normal = np.cross(b - a, c - a)  # sa longueur = 2 × l'aire
    n = np.zeros_like(p)
    for corner in range(3):
        np.add.at(n, faces[:, corner], face_normal)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-18)


def cylinder_atlas(p, n, faces):
    """→ positions, normales, UV (en [0, 1]), triangles : les sommets sont dupliqués par zone et le long de la couture."""
    a, b, c = (p[faces[:, i]] for i in range(3))
    normal = np.cross(b - a, c - a)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-18)
    zone = np.where(normal[:, 1] > CAP_NORMAL, 1, np.where(normal[:, 1] < -CAP_NORMAL, 2, 0))
    corner = p[faces]  # (m, 3, 3)
    # Flanc : u = angle, v = hauteur. Un triangle à cheval sur la couture (u passe de 1 à 0) prend u + 1 pour ses sommets bas.
    u = np.arctan2(corner[..., 2], corner[..., 0]) / (2 * np.pi) + 0.5
    wrapped = (u.max(axis=1) - u.min(axis=1)) > 0.5
    u = np.where(wrapped[:, None] & (u < 0.5), u + 1.0, u)
    px = np.empty(corner.shape[:2] + (2,))
    px[..., 0] = u * ATLAS_W
    px[..., 1] = (0.5 - corner[..., 1]) * BAND_H
    for z, left in ((1, 0), (2, DISC)):  # dessus, dessous : vue de dessus, un disque de DISC × DISC texels
        mask = zone == z
        px[mask, :, 0] = left + (corner[mask][..., 0] + 0.5) * DISC
        px[mask, :, 1] = BAND_H + (corner[mask][..., 2] + 0.5) * DISC
    # Sommets : un par (sommet d'origine, UV) — la même position peut porter plusieurs UV (zones, couture).
    key = np.concatenate([faces.reshape(-1, 1).astype(np.float64), px.reshape(-1, 2)], axis=1)
    unique, inverse = np.unique(np.round(key, 3), axis=0, return_inverse=True)
    source = unique[:, 0].astype(np.int64)
    uv = unique[:, 1:] / np.array([ATLAS_W, ATLAS_H])
    return p[source], n[source], uv, inverse.reshape(-1, 3).astype(np.int64), px, zone


def rasterize_positions(px, faces_pos):
    """Pour chaque texel couvert par un triangle de l'atlas : la position 3D correspondante. → (carte, masque)."""
    position = np.zeros((ATLAS_H, ATLAS_W, 3))
    covered = np.zeros((ATLAS_H, ATLAS_W), dtype=bool)
    for tri_px, tri_pos in zip(px, faces_pos):
        x0, x1 = int(np.floor(tri_px[:, 0].min())) - 1, int(np.ceil(tri_px[:, 0].max())) + 1
        y0, y1 = max(int(np.floor(tri_px[:, 1].min())) - 1, 0), min(int(np.ceil(tri_px[:, 1].max())) + 1, ATLAS_H - 1)
        if y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = tri_px
        det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(det) < 1e-9:
            continue
        w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / det
        w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / det
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.03) & (w1 >= -0.03) & (w2 >= -0.03)
        if not inside.any():
            continue
        w = np.stack([np.clip(w0, 0, 1), np.clip(w1, 0, 1), np.clip(w2, 0, 1)], axis=-1)[inside]
        w /= w.sum(axis=1, keepdims=True)
        where_x = (xs[inside].astype(np.int64)) % ATLAS_W
        where_y = ys[inside].astype(np.int64)
        position[where_y, where_x] = w @ tri_pos
        covered[where_y, where_x] = True
    return position, covered


def bilinear(image, uv):
    """Échantillonne une image (h, w, 3) en float aux coordonnées uv (n, 2) ∈ [0, 1] (origine en haut à gauche)."""
    h, w = image.shape[:2]
    x = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001)
    y = np.clip(uv[:, 1] * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    top = image[y0, x0] * (1 - fx) + image[y0, x0 + 1] * fx
    bottom = image[y0 + 1, x0] * (1 - fx) + image[y0 + 1, x0 + 1] * fx
    return top * (1 - fy) + bottom * fy


def bake_atlas(px, positions_by_triangle, source_positions, source_normals, source_uvs, source_triangles, source_image, samples=3_000_000):
    """Texture « cuite » de l'atlas : couleur du point le plus proche sur la surface d'origine (échantillonnée finement)."""
    from scipy.spatial import cKDTree
    from scipy.ndimage import distance_transform_edt

    a, b, c = (source_positions[source_triangles[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    rng = np.random.default_rng(7)
    pick = rng.choice(len(source_triangles), samples, p=area / area.sum())
    r = rng.random((samples, 2))
    flip = r.sum(axis=1) > 1
    r[flip] = 1 - r[flip]
    w = np.stack([1 - r[:, 0] - r[:, 1], r[:, 0], r[:, 1]], axis=1)
    corners = source_triangles[pick]
    points = np.einsum("ij,ijk->ik", w, source_positions[corners])
    uv = np.einsum("ij,ijk->ik", w, source_uvs[corners])
    colors = bilinear(np.asarray(source_image).astype(np.float64), uv)
    tree = cKDTree(points)

    position, covered = rasterize_positions(px, positions_by_triangle)
    texel_positions = position[covered]
    _, nearest = tree.query(texel_positions, workers=-1)
    picture = np.zeros((ATLAS_H, ATLAS_W, 3))
    picture[covered] = colors[nearest]
    # Marge : les texels non couverts reprennent la couleur du plus proche texel couvert (évite les liserés au mip-mapping).
    _, (iy, ix) = distance_transform_edt(~covered, return_indices=True)
    picture = picture[iy, ix]
    return Image.fromarray(np.clip(picture, 0, 255).astype(np.uint8), "RGB")


# --- Découpe au plan x = 0 -------------------------------------------------------------------------------------------


class Builder:
    def __init__(self, positions, normals, uvs):
        self.source = (positions, normals, uvs)
        self.p, self.n, self.t = [], [], []
        self.index = {}
        self.cut_vertices = {}

    def original(self, i):
        if ("o", i) not in self.index:
            self.index[("o", i)] = len(self.p)
            self.p.append(self.source[0][i])
            self.n.append(self.source[1][i])
            self.t.append(self.source[2][i])
        return self.index[("o", i)]

    def on_plane(self, i, j):
        key = ("e", min(i, j), max(i, j))
        if key not in self.index:
            pos, nor, uv = self.source
            s = pos[i][0] / (pos[i][0] - pos[j][0])
            point = pos[i] + (pos[j] - pos[i]) * s
            point[0] = 0.0
            normal = nor[i] + (nor[j] - nor[i]) * s
            self.index[key] = len(self.p)
            self.p.append(point)
            self.n.append(normal / max(np.linalg.norm(normal), 1e-12))
            self.t.append(uv[i] + (uv[j] - uv[i]) * s)
        return self.index[key]

    def arrays(self):
        return np.array(self.p), np.array(self.n), np.array(self.t)


def clip(polygon, positions, side, builder):
    """Sutherland-Hodgman contre x ≥ 0 (side = 1) ou x ≤ 0 (side = -1). `polygon` : liste d'indices d'origine."""
    out = []
    for k, i in enumerate(polygon):
        j = polygon[(k + 1) % len(polygon)]
        di, dj = side * positions[i][0], side * positions[j][0]
        if di >= 0:
            out.append(builder.original(i))
        if (di > 0 and dj < 0) or (di < 0 and dj > 0):
            out.append(builder.on_plane(i, j))
    return out


def slice_mesh(positions, normals, uvs, triangles):
    halves = {}
    for side in (1, -1):
        builder = Builder(positions, normals, uvs)
        faces = []
        x = positions[triangles][:, :, 0] * side
        inside = (x >= 0).all(axis=1)
        for tri in triangles[inside]:
            faces.append([builder.original(v) for v in tri])
        crossing = ((x < 0).any(axis=1)) & ((x > 0).any(axis=1))
        for tri in triangles[crossing]:
            polygon = clip(list(tri), positions, side, builder)
            for k in range(1, len(polygon) - 1):
                faces.append([polygon[0], polygon[k], polygon[k + 1]])
        p, n, t = builder.arrays()
        faces = np.array(faces, dtype=np.int64).reshape(-1, 3)
        # Triangles dégénérés (deux sommets confondus sur le plan).
        if len(faces):
            area = np.linalg.norm(np.cross(p[faces[:, 1]] - p[faces[:, 0]], p[faces[:, 2]] - p[faces[:, 0]]), axis=1)
            faces = faces[area > 1e-12]
        halves[side] = (p, n, t, faces)
    return halves


# --- Disque de crème -------------------------------------------------------------------------------------------------


def surface_samples(positions, triangles, count=200_000):
    """Points répartis (au hasard, selon l'aire) sur la surface : un maillage peu dense n'a pas de sommets sur ses grands plans."""
    a, b, c = (positions[triangles[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    rng = np.random.default_rng(3)
    pick = rng.choice(len(triangles), count, p=area / area.sum())
    r = rng.random((count, 2))
    flip = r.sum(axis=1) > 1
    r[flip] = 1 - r[flip]
    return a[pick] + (b[pick] - a[pick]) * r[:, :1] + (c[pick] - a[pick]) * r[:, 1:]


def body_profile(points, bins=40):
    """Rayon maximal (distance à l'axe vertical) par tranche de hauteur."""
    radius = np.hypot(points[:, 0], points[:, 2])
    heights = np.linspace(points[:, 1].min(), points[:, 1].max(), bins + 1)
    which = np.clip(np.digitize(points[:, 1], heights) - 1, 0, bins - 1)
    out = np.zeros(bins)
    np.maximum.at(out, which, radius)
    return heights, out


def cream_ellipsoid(points):
    """Disque de crème : logé dans le corps du pot (la plus longue plage de hauteurs proche du rayon maximal).
    → hauteur du centre, demi-hauteur, demi-profondeur (en hauteurs de pot)."""
    heights, radius = body_profile(points)
    wide = radius >= 0.75 * radius.max()
    best, run_start, run_best = (0, 1), None, 0
    for k, flag in enumerate(list(wide) + [False]):
        if flag and run_start is None:
            run_start = k
        if not flag and run_start is not None:
            if k - run_start > run_best:
                run_best, best = k - run_start, (run_start, k)
            run_start = None
    low, high = heights[best[0]], heights[best[1]]
    body_radius = float(radius[best[0] : best[1]].mean())
    return (low + high) / 2.0, 0.25 * (high - low), 0.55 * body_radius


def ellipsoid_mesh(centre_y, half_height, half_depth, half_width=0.05, longitudes=24, latitudes=12):
    vertices, normals = [], []
    radii = np.array([half_width, half_height, half_depth])
    for i in range(latitudes + 1):
        phi = np.pi * i / latitudes
        for j in range(longitudes + 1):
            theta = 2 * np.pi * j / longitudes
            unit = np.array([np.sin(phi) * np.cos(theta), np.cos(phi), np.sin(phi) * np.sin(theta)])
            vertices.append(unit * radii + [0, centre_y, 0])
            normal = unit / radii
            normals.append(normal / np.linalg.norm(normal))
    faces = []
    stride = longitudes + 1
    for i in range(latitudes):
        for j in range(longitudes):
            a, b = i * stride + j, i * stride + j + 1
            c, d = (i + 1) * stride + j, (i + 1) * stride + j + 1
            faces += [[a, b, c], [b, d, c]]
    return np.array(vertices), np.array(normals), np.array(faces, dtype=np.int64)


# --- Écriture --------------------------------------------------------------------------------------------------------


class GlbWriter:
    def __init__(self):
        self.binary = bytearray()
        self.views, self.accessors = [], []

    def _view(self, data: bytes, target=None, stride=None):
        while len(self.binary) % 4:
            self.binary.append(0)
        view = {"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data)}
        if stride:
            view["byteStride"] = stride
        if target:
            view["target"] = target
        self.binary += data
        self.views.append(view)
        return len(self.views) - 1

    def add(self, array, kind, component, target, normalized=False, bounds=False):
        """`array` : (n, k) ; k peut dépasser le nombre de composantes du type (remplissage à 4 octets)."""
        data = np.ascontiguousarray(array)
        width = COMPONENTS[kind]
        stride = data.shape[1] * data.dtype.itemsize if data.ndim == 2 and data.shape[1] != width else None
        accessor = {"bufferView": self._view(data.tobytes(), target, stride), "componentType": component, "count": int(len(data)), "type": kind}
        if normalized:
            accessor["normalized"] = True
        if bounds:
            accessor["min"] = [int(v) for v in data[:, :width].min(axis=0)]
            accessor["max"] = [int(v) for v in data[:, :width].max(axis=0)]
        self.accessors.append(accessor)
        return len(self.accessors) - 1

    def image(self, data: bytes):
        return self._view(data)


def quantize_positions(p, scale):
    q = np.zeros((len(p), 4), dtype=np.int16)
    q[:, :3] = np.clip(np.round(p / scale * 32767.0), -32767, 32767)
    return q


def quantize_normals(n):
    q = np.zeros((len(n), 4), dtype=np.int8)
    q[:, :3] = np.clip(np.round(n * 127.0), -127, 127)
    return q


def quantize_uvs(t):
    return np.clip(np.round(t * 65535.0), 0, 65535).astype(np.uint16)


def write_glb(path: Path, js: dict, binary: bytes) -> None:
    json_bytes = json.dumps(js, separators=(",", ":")).encode()
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
        + struct.pack("<II", len(binary), 0x004E4942) + binary
    )


def build_glb(name, parts, jpeg: bytes, roughness: float, metal: float, with_cream: bool):
    """parts : [(nom de nœud, positions, normales, uv, triangles, indice de matériau)].

    Sommets quantifiés (KHR_mesh_quantization) : positions en entiers 16 bits normalisés (le nœud porte l'échelle),
    normales en entiers 8 bits, UV en entiers 16 bits : 16 octets par sommet au lieu de 32. `src/lib/smash/glb.ts`
    les relit tels quels."""
    writer = GlbWriter()
    scale = max(float(np.abs(part[1]).max()) for part in parts)
    nodes, meshes = [], []
    for node_name, p, n, t, faces, material in parts:
        attributes = {
            "POSITION": writer.add(quantize_positions(p, scale), "VEC3", 5122, 34962, normalized=True, bounds=True),
            "NORMAL": writer.add(quantize_normals(n), "VEC3", 5120, 34962, normalized=True),
        }
        if t is not None:
            if t.min() >= 0.0 and t.max() <= 1.0:
                attributes["TEXCOORD_0"] = writer.add(quantize_uvs(t), "VEC2", 5123, 34962, normalized=True)
            else:  # UV hors de [0, 1] (couture de l'atlas cylindrique, texture répétée) : flottants
                attributes["TEXCOORD_0"] = writer.add(t.astype(np.float32), "VEC2", 5126, 34962)
        index_type, dtype = (5123, np.uint16) if len(p) < 65536 else (5125, np.uint32)
        indices = writer.add(faces.reshape(-1, 1).astype(dtype), "SCALAR", index_type, 34963)
        meshes.append({"name": node_name, "primitives": [{"attributes": attributes, "indices": indices, "material": material, "mode": 4}]})
        nodes.append({"name": node_name, "mesh": len(meshes) - 1, "scale": [scale, scale, scale]})
    image_view = writer.image(jpeg)
    materials = [{"name": f"{name} produit", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "baseColorFactor": [1, 1, 1, 1], "metallicFactor": round(metal, 3), "roughnessFactor": round(roughness, 3)}, "doubleSided": True}]
    if with_cream:
        materials.append({"name": "Cream interior", "pbrMetallicRoughness": {"baseColorFactor": CREAM_COLOR, "roughnessFactor": 0.42, "metallicFactor": 0.0}, "doubleSided": False})
    js = {
        "asset": {"version": "2.0", "generator": "tools/optimize-product-glb.py"},
        "extensionsUsed": ["KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "images": [{"bufferView": image_view, "mimeType": "image/jpeg"}],
        "textures": [{"source": 0}],
        "accessors": writer.accessors,
        "bufferViews": writer.views,
        "buffers": [{"byteLength": len(writer.binary)}],
    }
    return js, bytes(writer.binary)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path)
    parser.add_argument("name")
    parser.add_argument("out_dir", type=Path)
    parser.add_argument("--triangles", type=int, default=5000, help="nombre de triangles visé pour le pot entier")
    parser.add_argument("--turn", type=float, default=0.0, help="rotation (degrés) autour de l'axe vertical avant tout : amène l'étiquette face au joueur (le jeu regarde vers +z)")
    parser.add_argument("--round", action="store_true", help="pot rond (axe vertical) : reconstruit par révolution d'un profil et nouvelle texture cuite (flanc + dessus + dessous)")
    args = parser.parse_args()

    positions, normals, uvs, triangles, color, roughness, metal = load_product(args.source)
    positions = recenter(positions)
    if args.turn:
        a = np.radians(args.turn)
        turn = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
        positions, normals = positions @ turn.T, normals @ turn.T
    print(f"{args.source.name}: {len(positions)} sommets, {len(triangles)} triangles")
    if args.round:
        p, faces, ring_count = lathe_mesh(positions)
        n = smooth_normals(p, faces)
        p, n, t, faces, px, _zone = cylinder_atlas(p, n, faces)
        print(f"  pot rond : profil de {ring_count} anneaux ; texture cuite sur un nouvel atlas (flanc + dessus + dessous)…")
        picture = bake_atlas(px, p[faces], positions, normals, uvs, triangles, color)
        size = 0.0
    else:
        p, n, t, faces, size = simplify(positions, normals, uvs, triangles, args.triangles)
        picture = color.resize((TEXTURE_SIZE, TEXTURE_SIZE), Image.LANCZOS)
    print(f"  → {len(p)} sommets, {len(faces)} triangles" + (f" (case {size:.4f})" if size else ""))

    out = io.BytesIO()
    picture.save(out, "JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    jpeg = out.getvalue()
    roughness = float(np.clip(roughness * 1.6, 0.25, 0.6))
    metal = float(np.clip(metal, 0.0, 0.25))

    args.out_dir.mkdir(parents=True, exist_ok=True)
    whole_js, whole_bin = build_glb(args.name, [(f"{args.name}_whole", p, n, t, faces, 0)], jpeg, roughness, metal, False)
    write_glb(args.out_dir / f"{args.name}.glb", whole_js, whole_bin)

    halves = slice_mesh(p, n, t, faces)
    centre_y, half_height, half_depth = cream_ellipsoid(surface_samples(positions, triangles))
    core_p, core_n, core_f = ellipsoid_mesh(centre_y, half_height, half_depth)
    parts = [
        (f"{args.name}_left", *halves[1], 0),
        (f"{args.name}_right", *halves[-1], 0),
        (f"{args.name}_cream_core", core_p, core_n, None, core_f, 1),
    ]
    cut_js, cut_bin = build_glb(args.name, parts, jpeg, roughness, metal, True)
    write_glb(args.out_dir / f"{args.name}-cut.glb", cut_js, cut_bin)
    for suffix in ("", "-cut"):
        file = args.out_dir / f"{args.name}{suffix}.glb"
        print(f"  {file.name}: {file.stat().st_size / 1024:.0f} Ko")


if __name__ == "__main__":
    main()
