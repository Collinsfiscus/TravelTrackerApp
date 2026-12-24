"""Turn a stitched trail into checkable sections.

Distances are measured on the full-resolution line; simplification happens
afterwards, per section, purely for drawing. Doing it the other way round
quietly loses about a tenth of the mileage.
"""
import json, math, sys, collections

MI = 0.621371

def hav(a, b):
    R = 6371.0088
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dp = p2 - p1; dl = math.radians(b[0] - a[0])
    h = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2 * R * math.asin(min(1, math.sqrt(h)))

def dp_simplify(pts, tol):
    if len(pts) < 3: return pts
    keep = [False]*len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts)-1)]
    while stack:
        a, b = stack.pop()
        if b <= a+1: continue
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx-ax, by-ay; den = math.hypot(dx, dy)
        best, bi = -1.0, -1
        for i in range(a+1, b):
            px, py = pts[i]
            d = math.hypot(px-ax, py-ay) if den == 0 else abs(dy*px - dx*py + bx*ay - by*ax)/den
            if d > best: best, bi = d, i
        if best > tol:
            keep[bi] = True; stack.append((a, bi)); stack.append((bi, b))
    return [p for p, k in zip(pts, keep) if k]

# ---- US state lookup ------------------------------------------------------
_polys = []
for f in json.load(open('../ne50_states.geojson', encoding='utf-8'))['features']:
    pr = f['properties']
    if (pr.get('iso_a2') or pr.get('adm0_a3')) not in ('US', 'USA'): continue
    g = f['geometry']; ps = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for p in ps:
        ring = [(c[0], c[1]) for c in p[0]]
        xs = [c[0] for c in ring]; ys = [c[1] for c in ring]
        _polys.append((pr.get('postal'), min(xs), max(xs), min(ys), max(ys), ring))

def _pip(ring, lon, lat):
    hit = False; n = len(ring); j = n-1
    for i in range(n):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > lat) != (yj > lat) and lon < (xj-xi)*(lat-yi)/(yj-yi)+xi: hit = not hit
        j = i
    return hit

def state_at(lon, lat):
    for code, x0, x1, y0, y1, ring in _polys:
        if x0 <= lon <= x1 and y0 <= lat <= y1 and _pip(ring, lon, lat): return code
    return None

STATE_NAMES = json.load(open('state_names.json', encoding='utf-8'))

def build(line, name, slug, colour, target_mi, tol):
    cum = [0.0]
    for i in range(1, len(line)):
        cum.append(cum[-1] + hav(line[i-1], line[i]))
    total = cum[-1]

    # state every ~1 km, then smooth: the trail runs along state lines for
    # long stretches, so raw lookups flicker between the two.
    step_idx, j = [], 0
    for km in range(int(total) + 1):
        while j < len(cum)-1 and cum[j] < km: j += 1
        step_idx.append(j)
    raw = [state_at(*line[j]) for j in step_idx]
    W = 12
    sm = []
    for i in range(len(raw)):
        win = [s for s in raw[max(0, i-W):i+W+1] if s]
        sm.append(collections.Counter(win).most_common(1)[0][0] if win else (sm[-1] if sm else None))

    # contiguous state runs, dropping any shorter than 8 km as noise
    runs = []
    for i, st in enumerate(sm):
        if runs and runs[-1][0] == st: runs[-1][2] = i
        else: runs.append([st, i, i])
    runs = [r for r in runs if r[2]-r[1] >= 8] or runs
    merged = []
    for r in runs:
        if merged and merged[-1][0] == r[0]: merged[-1][2] = r[2]
        else: merged.append(r)

    sections, n = [], 0
    for st, k0, k1 in merged:
        a_km, b_km = float(k0), min(float(k1), total)
        span = b_km - a_km
        if span < 1: continue
        chunks = max(1, round(span * MI / target_mi))
        for c in range(chunks):
            s_km = a_km + span * c / chunks
            e_km = a_km + span * (c+1) / chunks
            i0 = next(i for i in range(len(cum)) if cum[i] >= s_km)
            i1 = next((i for i in range(i0, len(cum)) if cum[i] >= e_km), len(cum)-1)
            pts = dp_simplify(line[i0:i1+1], tol)
            if len(pts) < 2: continue
            n += 1
            sections.append({
                'id': f'{slug}-{n:03d}',
                'st': st or '??',
                'from': round(cum[i0] * MI, 1),
                'to': round(cum[i1] * MI, 1),
                'mi': round((cum[i1] - cum[i0]) * MI, 1),
                'pts': [[round(x, 4), round(y, 4)] for x, y in pts],
            })
    return {'slug': slug, 'name': name, 'color': colour,
            'total_mi': round(total * MI, 1), 'sections': sections}

if __name__ == '__main__':
    chains = json.load(open(sys.argv[1], encoding='utf-8'))
    line = [tuple(p) for p in chains[0]]
    t = build(line, sys.argv[2], sys.argv[3], sys.argv[4], float(sys.argv[5]), float(sys.argv[6]))
    json.dump(t, open(sys.argv[7], 'w'), separators=(',', ':'))
    pts = sum(len(s['pts']) for s in t['sections'])
    print(f"{t['name']}: {t['total_mi']} mi | {len(t['sections'])} sections | {pts} points")
    by = collections.OrderedDict()
    for s in t['sections']: by.setdefault(s['st'], []).append(s)
    for st, ss in by.items():
        print(f"  {st} {STATE_NAMES.get(st, st):16s} {len(ss):3d} sections  {sum(x['mi'] for x in ss):7.1f} mi")
