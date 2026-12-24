import json, io, os, math
from PIL import Image, ImageDraw

PROJ = r"C:/Users/colli/Desktop/Travel App"
names = json.load(io.open(os.path.join(PROJ, "data", "country-names.json"), encoding="utf-8"))

countries = json.load(io.open("ne50.geojson", encoding="utf-8"))
states    = json.load(io.open("ne50_states.geojson", encoding="utf-8"))

# ---------------------------------------------------------------- helpers --
def polys_of(geom):
    """Always return a list of polygons, each a list of rings."""
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []

def span(ring):
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
    return max(max(xs) - min(xs), max(ys) - min(ys))

def dp(points, tol):
    """Douglas-Peucker, iterative."""
    if len(points) < 3: return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1: continue
        ax, ay = points[a]; bx, by = points[b]
        dx, dy = bx - ax, by - ay
        den = math.hypot(dx, dy)
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if den == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                d = abs(dy * px - dx * py + bx * ay - by * ax) / den
            if d > best: best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack.append((a, bi)); stack.append((bi, b))
    return [p for p, k in zip(points, keep) if k]

# ================================================================ TEXTURE ==
W, H = 4096, 2048
SS = 2                                   # supersample factor
OCEAN  = (14, 20, 31)
LAND   = (42, 53, 71)
BORDER = (78, 95, 122)
STATE  = (58, 72, 96)

img = Image.new("RGB", (W * SS, H * SS), OCEAN)
d = ImageDraw.Draw(img)

def to_px(ring, shift=0.0):
    return [(((lon + shift) + 180.0) / 360.0 * W * SS,
             (90.0 - lat) / 180.0 * H * SS) for lon, lat in ring]

def draw_ring(ring, fill=None, outline=None, width=1):
    """Draw a ring, repeating it across the dateline seam when it wraps."""
    lons = [p[0] for p in ring]
    shifts = [0.0]
    if max(lons) - min(lons) > 180.0:                 # wraps the seam
        ring = [(lon + 360.0 if lon < 0 else lon, lat) for lon, lat in ring]
        shifts = [0.0, -360.0]
    for sh in shifts:
        px = to_px(ring, sh)
        if len(px) < 3: continue
        if fill is not None:
            d.polygon(px, fill=fill)
        if outline is not None:
            d.line(px + [px[0]], fill=outline, width=width)

# land fill (exteriors, then punch lakes back out)
for ft in countries["features"]:
    for poly in polys_of(ft["geometry"]):
        for i, ring in enumerate(poly):
            draw_ring(ring, fill=LAND if i == 0 else OCEAN)

# US state borders first (fainter), then every country border on top
for ft in states["features"]:
    if (ft["properties"].get("iso_a2") or ft["properties"].get("adm0_a3")) not in ("US", "USA"):
        continue
    for poly in polys_of(ft["geometry"]):
        for ring in poly:
            draw_ring(ring, outline=STATE, width=SS)

for ft in countries["features"]:
    for poly in polys_of(ft["geometry"]):
        for ring in poly:
            draw_ring(ring, outline=BORDER, width=SS)

img = img.resize((W, H), Image.LANCZOS)
out = os.path.join(PROJ, "assets", "world.png")
img.save(out, optimize=True)
print("texture:", out, os.path.getsize(out) // 1024, "KB")
