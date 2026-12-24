import json, io, os, math
PROJ = r"C:/Users/colli/Desktop/Travel App"
names = json.load(io.open(os.path.join(PROJ,"data","country-names.json"), encoding="utf-8"))
countries = json.load(io.open("ne50.geojson", encoding="utf-8"))
states    = json.load(io.open("ne50_states.geojson", encoding="utf-8"))

def polys_of(g):
    if g["type"] == "Polygon": return [g["coordinates"]]
    if g["type"] == "MultiPolygon": return g["coordinates"]
    return []

def span(r):
    xs=[p[0] for p in r]; ys=[p[1] for p in r]
    return max(max(xs)-min(xs), max(ys)-min(ys))

def dp(points, tol):
    if len(points) < 4: return points
    keep=[False]*len(points); keep[0]=keep[-1]=True
    stack=[(0,len(points)-1)]
    while stack:
        a,b = stack.pop()
        if b <= a+1: continue
        ax,ay = points[a]; bx,by = points[b]
        dx,dy = bx-ax, by-ay; den = math.hypot(dx,dy)
        best,bi = -1.0,-1
        for i in range(a+1,b):
            px,py = points[i]
            d = math.hypot(px-ax,py-ay) if den==0 else abs(dy*px-dx*py+bx*ay-by*ax)/den
            if d>best: best,bi = d,i
        if best > tol:
            keep[bi]=True; stack.append((a,bi)); stack.append((bi,b))
    return [p for p,k in zip(points,keep) if k]

MIN_SPAN = 0.5

# A small island is worth keeping only if you could actually log a city on it.
# That keeps Guadeloupe, Martinique, Mayotte, Gibraltar and friends without
# dragging in several thousand uninhabited rocks.
CITY_GRID = {}
with io.open(os.path.join(PROJ, "data", "cities.txt"), encoding="utf-8") as fh:
    for line in fh:
        f = line.rstrip("\n").split("\t")
        if len(f) < 6:
            continue
        try:
            la, lo = float(f[4]), float(f[5])
        except ValueError:
            continue
        CITY_GRID.setdefault((int(math.floor(lo)), int(math.floor(la))), []).append((lo, la))

def point_in(ring, lon, lat):
    hit = False; n = len(ring); j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit

def has_city(ring):
    """Strictly, a city inside the ring. Failing that -- a 1:50m outline of a
    small island is crude enough to leave its own towns just offshore -- a city
    within about 2 km of it. The fallback is deliberately tight: anything wider
    picks up the neighbours across a land border."""
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    near = []
    for gx in range(int(math.floor(x0)), int(math.floor(x1)) + 1):
        for gy in range(int(math.floor(y0)), int(math.floor(y1)) + 1):
            for lo, la in CITY_GRID.get((gx, gy), ()):
                if x0 <= lo <= x1 and y0 <= la <= y1 and point_in(ring, lo, la):
                    return True
                if x0 - 0.02 <= lo <= x1 + 0.02 and y0 - 0.02 <= la <= y1 + 0.02:
                    near.append(1)
    return bool(near) and max(x1 - x0, y1 - y0) < 1.0

def simplify_feature(geom):
    polys = polys_of(geom)
    sized = sorted(polys, key=lambda p: -span(p[0]))
    kept = []
    for idx, poly in enumerate(sized):
        if idx > 0 and span(poly[0]) < MIN_SPAN and not has_city(poly[0]):
            continue                                    # always keep the biggest piece
        rings = []
        for ri, ring in enumerate(poly):
            if ri > 0 and span(ring) < 1.0:             # drop small lakes
                continue
            tol = max(0.004, min(0.12, span(ring) / 60.0))
            sr = dp([tuple(p[:2]) for p in ring], tol)
            sr = [[round(x, 3), round(y, 3)] for x, y in sr]
            if len(sr) >= 3:
                if sr[0] != sr[-1]: sr.append(sr[0])
                if len(sr) >= 4: rings.append(sr)
        if rings: kept.append(rings)
    if not kept: return None
    return {"type": "Polygon", "coordinates": kept[0]} if len(kept) == 1 \
      else {"type": "MultiPolygon", "coordinates": kept}

feats = []
for ft in countries["features"]:
    pr = ft["properties"]
    iso = pr.get("ISO_A2_EH") or pr.get("ISO_A2") or ""
    if iso in ("-99","",None) or iso == "US":            # the US comes from the states file
        continue
    g = simplify_feature(ft["geometry"])
    if g: feats.append({"type":"Feature","properties":{"iso":iso,"name":names.get(iso) or pr.get("NAME")},"geometry":g})

for ft in states["features"]:
    pr = ft["properties"]
    if (pr.get("iso_a2") or pr.get("adm0_a3")) not in ("US","USA"): continue
    g = simplify_feature(ft["geometry"])
    if g: feats.append({"type":"Feature",
                        "properties":{"iso":"US","adm1":pr.get("postal"),"name":pr.get("name")},
                        "geometry":g})

path = os.path.join(PROJ,"data","regions.json")
json.dump({"type":"FeatureCollection","features":feats},
          io.open(path,"w",encoding="utf-8"), ensure_ascii=False, separators=(",",":"))

rings = sum(len(p) for f in feats for p in (f["geometry"]["coordinates"] if f["geometry"]["type"]=="MultiPolygon" else [f["geometry"]["coordinates"]]))
verts = 0
for f in feats:
    ps = f["geometry"]["coordinates"] if f["geometry"]["type"]=="MultiPolygon" else [f["geometry"]["coordinates"]]
    for poly in ps:
        for r in poly: verts += len(r)
print("features:", len(feats), "| rings:", rings, "| vertices:", verts, "| bytes:", os.path.getsize(path))
us = [f for f in feats if f["properties"].get("adm1")]
print("US states:", len(us), "| sample:", [f["properties"]["adm1"] for f in us[:8]])
for cc in ("SG","JP","FR","MT"):
    print(" ", cc, any(f["properties"]["iso"]==cc for f in feats))
