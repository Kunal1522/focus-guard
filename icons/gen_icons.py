#!/usr/bin/env python3
"""Generate icon PNGs for Focus Guard. stdlib only."""
import struct, zlib, pathlib

def png(size, draw):
    raw = b''
    for y in range(size):
        raw += b'\x00'
        for x in range(size):
            raw += bytes(draw(x, y, size))
    compressed = zlib.compress(raw)
    def chunk(name, data):
        crc = zlib.crc32(name + data) & 0xffffffff
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', crc)
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', compressed) + chunk(b'IEND', b'')

def draw(x, y, size):
    cx = cy = size / 2
    r = ((x - cx)**2 + (y - cy)**2) ** 0.5
    ring_outer = size * 0.45
    ring_inner = size * 0.35
    dot = size * 0.18
    accent = (79, 142, 247)
    white = (220, 230, 245)
    bg = (15, 17, 23)
    if ring_inner <= r <= ring_outer:
        return accent
    if r <= dot:
        return white
    return bg

here = pathlib.Path(__file__).parent
for size in (16, 48, 128):
    (here / f'icon{size}.png').write_bytes(png(size, draw))
    print(f'wrote icon{size}.png')
