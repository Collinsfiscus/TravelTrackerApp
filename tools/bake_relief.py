"""Composite a hillshade from the elevation raster onto the flat world texture.

Doing this offline means the relief needs no directional light at runtime, so
the globe keeps its flat even lighting and there is no day/night terminator.
"""
import sys, math
from PIL import Image
import numpy as np

base_p, topo_p, out_p = sys.argv[1], sys.argv[2], sys.argv[3]

base = Image.open(base_p).convert('RGB')
W, H = base.size
topo = Image.open(topo_p).convert('L').resize((W, H), Image.LANCZOS)

e = np.asarray(topo, dtype=np.float32) / 255.0
# Light from the upper left, the cartographic convention.
az, alt = math.radians(315.0), math.radians(45.0)
dy, dx = np.gradient(e * 26.0)          # vertical exaggeration
slope = np.arctan(np.hypot(dx, dy))
aspect = np.arctan2(-dx, dy)
shade = (math.sin(alt) * np.cos(slope) +
         math.cos(alt) * np.sin(slope) * np.cos(az - aspect))
shade = np.clip(shade, 0.0, 1.0)

# Only shade land; the ocean in the base texture stays flat and dark.
land = (e > 0.004).astype(np.float32)
# Soften the coastline so the hillshade does not cut a hard edge.
k = np.ones((3, 3), np.float32) / 9.0
for _ in range(2):
    p = np.pad(land, 1, mode='edge')
    land = sum(p[i:i+H, j:j+W] * k[i, j] for i in range(3) for j in range(3))

STRENGTH = 0.55
f = (1.0 - STRENGTH) + STRENGTH * (shade * 1.55)        # ~0.45 .. 1.30
f = 1.0 + (f - 1.0) * land                              # flat over water
arr = np.asarray(base, dtype=np.float32) * f[..., None]
out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
out.convert('P', palette=Image.ADAPTIVE, colors=256).save(out_p, optimize=True)
print('wrote', out_p, out.size)
