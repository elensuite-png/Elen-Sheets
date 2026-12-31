#!/usr/bin/env python3
"""Génère les icônes d'Elen Sheets (PNG + ICO) à partir de assets/img/elen-sheets.png.
Aucune dépendance externe : décodeur/encodeur PNG minimal en Python standard.
Usage : python3 scripts/make-icons.py
"""
import os
import struct
import sys
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'img', 'elen-sheets.png')
OUT_TAURI = os.path.join(ROOT, 'src-tauri', 'icons')
OUT_ASSETS = os.path.join(ROOT, 'assets', 'icons')


def read_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'PNG invalide'
    pos = 8
    idat = b''
    w = h = bit = ctype = None
    while pos < len(data):
        length, ctype_chunk = struct.unpack('>I4s', data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype_chunk == b'IHDR':
            w, h, bit, ctype, comp, filt, inter = struct.unpack('>IIBBBBB', chunk)
            assert bit == 8 and ctype in (2, 6) and inter == 0, 'PNG non pris en charge'
        elif ctype_chunk == b'IDAT':
            idat += chunk
        elif ctype_chunk == b'IEND':
            break
    raw = zlib.decompress(idat)
    bpp = 3 if ctype == 2 else 4
    stride = w * bpp
    rows = []
    prev = bytearray(stride)
    p = 0
    for _ in range(h):
        ft = raw[p]
        p += 1
        line = bytearray(raw[p:p + stride])
        p += stride
        if ft == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif ft == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
        rows.append(line)
        prev = line
    rgb = []
    for line in rows:
        row = []
        for x in range(w):
            o = x * bpp
            if bpp == 4 and line[o + 3] == 255:
                row.append((line[o], line[o + 1], line[o + 2]))
            else:
                row.append((line[o], line[o + 1], line[o + 2]))
        rgb.append(row)
    return w, h, rgb


def resize(rgb, sw, sh, dw, dh):
    """Sous-échantillonnage bilinéaire simple."""
    out = []
    for y in range(dh):
        sy = (y + 0.5) * sh / dh - 0.5
        y0 = max(0, min(sh - 1, int(sy)))
        y1 = min(sh - 1, y0 + 1)
        fy = max(0.0, min(1.0, sy - y0))
        row = []
        for x in range(dw):
            sx = (x + 0.5) * sw / dw - 0.5
            x0 = max(0, min(sw - 1, int(sx)))
            x1 = min(sw - 1, x0 + 1)
            fx = max(0.0, min(1.0, sx - x0))
            c00 = rgb[y0][x0]; c10 = rgb[y0][x1]; c01 = rgb[y1][x0]; c11 = rgb[y1][x1]
            r = (c00[0] * (1 - fx) + c10[0] * fx) * (1 - fy) + (c01[0] * (1 - fx) + c11[0] * fx) * fy
            g = (c00[1] * (1 - fx) + c10[1] * fx) * (1 - fy) + (c01[1] * (1 - fx) + c11[1] * fx) * fy
            b = (c00[2] * (1 - fx) + c10[2] * fx) * (1 - fy) + (c01[2] * (1 - fx) + c11[2] * fx) * fy
            row.append((int(r + 0.5), int(g + 0.5), int(b + 0.5)))
        out.append(row)
    return out


def write_png(path, rgb, with_alpha=False):
    h = len(rgb); w = len(rgb[0])
    raw = bytearray()
    for row in rgb:
        raw.append(0)
        for px in row:
            if with_alpha:
                raw.extend((px[0], px[1], px[2], px[3] if len(px) > 3 else 255))
            else:
                raw.extend(px)

    def chunk(tag, payload):
        return struct.pack('>I', len(payload)) + tag + payload + struct.pack('>I', zlib.crc32(tag + payload) & 0xffffffff)

    ctype = 6 if with_alpha else 2
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, ctype, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(png)
    return png


def write_ico(path, pngs):
    """ICO avec images PNG intégrées. pngs = liste de (taille, bytes)."""
    pngs = sorted(pngs, key=lambda t: t[0])
    header = struct.pack('<HHH', 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries = b''
    blobs = b''
    for size, data in pngs:
        dim = 0 if size >= 256 else size
        entries += struct.pack('<BBBBHHII', dim, dim, 0, 0, 1, 32, len(data), offset)
        blobs += data
        offset += len(data)
    open(path, 'wb').write(header + entries + blobs)


def main():
    if not os.path.exists(SRC):
        print('Source introuvable :', SRC)
        return 1
    w, h, rgb = read_png(SRC)
    os.makedirs(OUT_TAURI, exist_ok=True)
    sizes = {32: '32x32.png', 128: '128x128.png', 256: '128x128@2x.png', 512: 'icon.png'}
    ico_pngs = []
    for size, name in sizes.items():
        resized = resize(rgb, w, h, size, size)
        png = write_png(os.path.join(OUT_TAURI, name), resized)
        if size in (128, 256):
            os.makedirs(OUT_ASSETS, exist_ok=True)
            write_png(os.path.join(OUT_ASSETS, 'icon-%d.png' % size), resized)
        print('écrit', os.path.relpath(os.path.join(OUT_TAURI, name), ROOT), png[:4], len(png), 'octets')
    for size in (16, 32, 48, 256):
        resized = resize(rgb, w, h, size, size)
        tmp = os.path.join(OUT_TAURI, '_ico_%d.png' % size)
        png = write_png(tmp, resized)
        ico_pngs.append((size, png))
        os.remove(tmp)
    ico_path = os.path.join(OUT_TAURI, 'icon.ico')
    write_ico(ico_path, ico_pngs)
    print('écrit', os.path.relpath(ico_path, ROOT), os.path.getsize(ico_path), 'octets')
    # Icône principale aussi dans assets/
    write_png(os.path.join(OUT_ASSETS, 'icon.png'), resize(rgb, w, h, 512, 512))
    return 0


if __name__ == '__main__':
    sys.exit(main())
