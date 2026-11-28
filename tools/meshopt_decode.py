"""Décodeur meshopt (EXT_meshopt_compression) en Python pur + numpy : codec de sommets v0, codec d'index (triangles),
filtre OCTAHEDRAL. Suffisant pour relire les GLB compressés par gltfpack. Aucune dépendance réseau."""
import numpy as np

K_GROUP = 16


def _decode_bytes_group(data, pos, bitslog2, out, off):
    if bitslog2 == 0:
        for i in range(16):
            out[off + i] = 0
        return pos
    if bitslog2 == 3:
        out[off:off + 16] = np.frombuffer(data[pos:pos + 16], dtype=np.uint8)
        return pos + 16
    bits = 2 if bitslog2 == 1 else 4
    fixed = 4 if bitslog2 == 1 else 8
    var = pos + fixed
    sentinel = (1 << bits) - 1
    per_byte = 8 // bits
    k = 0
    for b in range(fixed):
        byte = data[pos + b]
        for j in range(per_byte):
            enc = (byte >> (8 - bits)) & sentinel
            byte = (byte << bits) & 0xFF
            if enc == sentinel:
                out[off + k] = data[var]
                var += 1
            else:
                out[off + k] = enc
            k += 1
    return var


def _decode_bytes(data, pos, count):
    """Décode `count` octets (multiple de 16) ; rend (tableau, nouvelle position)."""
    out = np.zeros(count, dtype=np.uint8)
    header_size = (count // K_GROUP + 3) // 4
    header = data[pos:pos + header_size]
    pos += header_size
    for g in range(count // K_GROUP):
        mode = (header[g // 4] >> ((g % 4) * 2)) & 3
        pos = _decode_bytes_group(data, pos, mode, out, g * K_GROUP)
    return out, pos


def _decode_vertex_block(data, pos, count, vsize, last):
    aligned = (count + K_GROUP - 1) & ~(K_GROUP - 1)
    out = np.zeros((count, vsize), dtype=np.uint8)
    for k in range(vsize):
        buf, pos = _decode_bytes(data, pos, aligned)
        buf = buf[:count].astype(np.int16)
        delta = ((-(buf & 1)) ^ (buf >> 1)) & 0xFF  # unzigzag8
        out[:, k] = (np.cumsum(delta.astype(np.int64)) + int(last[k])) & 0xFF
        last[k] = out[count - 1, k]
    return out, pos


def decode_vertex_buffer(buf, count, vsize):
    data = bytes(buf)
    header = data[0]
    if (header & 0xF0) != 0xA0:
        raise ValueError('en-tête de sommets meshopt inconnu : %#x' % header)
    if (header & 0x0F) != 0:
        raise ValueError('codec de sommets v%d non pris en charge' % (header & 0x0F))
    block = min((8192 // vsize) & ~15, 256)
    # La « queue » du flux : le premier sommet (octets de référence de la prédiction), tout à la fin, après un éventuel remplissage de zéros.
    if len(data) < 1 + vsize:
        raise ValueError('flux meshopt trop court')
    last = np.frombuffer(data[-vsize:], dtype=np.uint8).copy()
    pos = 1
    res = np.zeros((count, vsize), dtype=np.uint8)
    done = 0
    while done < count:
        n = min(block, count - done)
        blockdata, pos = _decode_vertex_block(data, pos, n, vsize, last)
        res[done:done + n] = blockdata
        done += n
    return res


def decode_oct_filter(raw, dtype):
    """raw : (n, stride) uint8 → normales entières normalisées (int8 stride 4, int16 stride 8)."""
    n, stride = raw.shape
    if stride == 4:
        a = raw.view(np.int8).reshape(n, 4).astype(np.float64)
        mx = 127.0
    else:
        a = raw.view(np.int16).reshape(n, 4).astype(np.float64)
        mx = 32767.0
    x, y = a[:, 0], a[:, 1]
    z = a[:, 2] - np.abs(x) - np.abs(y)
    t = np.where(z >= 0, 0.0, z)
    x = x + np.where(x >= 0, t, -t)
    y = y + np.where(y >= 0, t, -t)
    l = np.sqrt(x * x + y * y + z * z)
    s = mx / np.where(l == 0, 1, l)
    out = a.copy()
    for i, v in enumerate((x, y, z)):
        out[:, i] = np.floor(v * s + np.where(v >= 0, 0.5, -0.5)) if False else np.trunc(v * s + np.where(v >= 0, 0.5, -0.5))
    return out.astype(np.int8 if stride == 4 else np.int16)


def decode_index_buffer(buf, index_count):
    data = bytes(buf)
    if (data[0] & 0xF0) != 0xE0:
        raise ValueError('en-tête d\'index meshopt inconnu')
    version = data[0] & 0x0F
    fecmax = 13 if version >= 1 else 15
    edge = [(0, 0)] * 16
    efo = 0
    vfifo = [0] * 16
    vfo = 0
    nxt = 0
    last = 0
    ntri = index_count // 3
    code = 1
    pos = code + ntri
    aux_base = len(data) - 16
    aux = data[aux_base:]
    out = np.zeros(index_count, dtype=np.uint32)

    def vbyte(p):
        lead = data[p]
        p += 1
        if lead < 128:
            return lead, p
        r = lead & 127
        shift = 7
        for _ in range(4):
            g = data[p]
            p += 1
            r |= (g & 127) << shift
            shift += 7
            if g < 128:
                break
        return r, p

    def decode_index(p, last):
        v, p = vbyte(p)
        d = (v >> 1) ^ -(v & 1)
        return (last + d) & 0xFFFFFFFF, p

    for t in range(ntri):
        ct = data[code]
        code += 1
        if ct < 0xF0:
            fe = ct >> 4
            a, b = edge[(efo - 1 - fe) & 15]
            fec = ct & 15
            if fec != 15:
                if fec == 0:
                    c = nxt
                    nxt += 1
                    vfifo[vfo] = c
                    vfo = (vfo + 1) & 15
                elif fec >= fecmax:
                    # v1 : opérandes 13 / 14 = last - 1 / last + 1
                    c = (last + (fec - (fec ^ 3))) & 0xFFFFFFFF
                    last = c
                    vfifo[vfo] = c
                    vfo = (vfo + 1) & 15
                else:
                    c = vfifo[(vfo - 1 - fec) & 15]
            else:
                c, pos = decode_index(pos, last)
                last = c
                vfifo[vfo] = c
                vfo = (vfo + 1) & 15
            out[3 * t:3 * t + 3] = (a, b, c)
            edge[efo] = (c, b)
            efo = (efo + 1) & 15
            edge[efo] = (a, c)
            efo = (efo + 1) & 15
        else:
            if ct < 0xFE:
                ca = aux[ct & 15]
                feb, fec = ca >> 4, ca & 15
                a = nxt
                nxt += 1
                if feb == 0:
                    b = nxt
                    nxt += 1
                else:
                    b = vfifo[(vfo - feb) & 15]
                if fec == 0:
                    c = nxt
                    nxt += 1
                else:
                    c = vfifo[(vfo - fec) & 15]
                vfifo[vfo] = a
                vfo = (vfo + 1) & 15
                if feb == 0:
                    vfifo[vfo] = b
                    vfo = (vfo + 1) & 15
                if fec == 0:
                    vfifo[vfo] = c
                    vfo = (vfo + 1) & 15
            else:
                ca = data[pos]
                pos += 1
                fea = 0 if ct == 0xFE else 15
                feb, fec = ca >> 4, ca & 15
                a = nxt if fea == 0 else 0
                if fea == 0:
                    nxt += 1
                if feb == 0:
                    b = nxt
                    nxt += 1
                else:
                    b = vfifo[(vfo - feb) & 15]
                if fec == 0:
                    c = nxt
                    nxt += 1
                else:
                    c = vfifo[(vfo - fec) & 15]
                if fea == 15:
                    a, pos = decode_index(pos, last)
                    last = a
                if feb == 15:
                    b, pos = decode_index(pos, last)
                    last = b
                if fec == 15:
                    c, pos = decode_index(pos, last)
                    last = c
                for v, f in ((a, fea), (b, feb), (c, fec)):
                    if f == 0 or f == 15:
                        vfifo[vfo] = v
                        vfo = (vfo + 1) & 15
            out[3 * t:3 * t + 3] = (a, b, c)
            edge[efo] = (b, a)
            efo = (efo + 1) & 15
            edge[efo] = (c, b)
            efo = (efo + 1) & 15
            edge[efo] = (a, c)
            efo = (efo + 1) & 15
    return out
