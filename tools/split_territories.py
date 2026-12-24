"""Split far-flung territories out of their parent country's shape.

A country's outline in Natural Earth is one feature, so France includes Reunion
and French Guiana. Visiting Paris then lights up a chunk of the Indian Ocean.

Rather than guessing by distance (which would also chop up Greece's islands),
this asks our own city list: for each disconnected piece of a country, which
country code do the cities inside it actually carry? Where GeoNames already
treats a territory as its own country, we follow it. Where it does not -- the
Greek islands, Corsica, the Canaries -- the piece stays with its parent.
"""
import sys, json, collections, math

def hav(a_lon, a_lat, b_lon, b_lat):
    R = 6371.0
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = p2 - p1, math.radians(b_lon - a_lon)
    h = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2 * R * math.asin(min(1.0, math.sqrt(h)))

regions_p, cities_p, out_p = sys.argv[1], sys.argv[2], sys.argv[3]

cities = []
with open(cities_p, encoding='utf-8') as fh:
    for line in fh:
        f = line.rstrip('\n').split('\t')
        if len(f) < 6:
            continue
        try:
            cities.append((float(f[4]), float(f[5]), f[3]))
        except ValueError:
            pass
print(f'{len(cities):,} cities')

def inside(ring, lon, lat):
    hit = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit

doc = json.load(open(regions_p, encoding='utf-8'))
names = json.load(open('C:/Users/colli/Desktop/Travel App/data/country-names.json', encoding='utf-8'))

moved, out = [], []
for feat in doc['features']:
    iso = feat['properties'].get('iso')
    geom = feat['geometry']
    if geom['type'] != 'MultiPolygon' or not iso or '-' in str(iso):
        out.append(feat)
        continue

    # The offshore fallback below is only safe for a piece that is genuinely
    # far away. An exclave that merely touches a neighbour -- Brunei's
    # Temburong, say -- must not adopt that neighbour's cities.
    main = max(geom['coordinates'], key=lambda q: len(q[0]))[0]
    mlon = sum(c[0] for c in main) / len(main)
    mlat = sum(c[1] for c in main) / len(main)

    keep, split = [], collections.defaultdict(list)
    for poly in geom['coordinates']:
        ring = poly[0]
        xs = [c[0] for c in ring]; ys = [c[1] for c in ring]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        votes = collections.Counter(
            cc for lat, lon, cc in cities
            if x0 <= lon <= x1 and y0 <= lat <= y1 and inside(ring, lon, lat))
        far = hav(mlon, mlat, (x0 + x1) / 2, (y0 + y1) / 2) > 400
        if not votes and far and max(x1 - x0, y1 - y0) < 1.0:
            # Mirror the builder: a small island whose own towns fall just
            # outside its coarse outline. Kept tight so a part sitting on a
            # land border cannot adopt the neighbouring country's cities.
            votes = collections.Counter(
                cc for lat, lon, cc in cities
                if x0 - 0.02 <= lon <= x1 + 0.02 and y0 - 0.02 <= lat <= y1 + 0.02)
        if votes:
            cc, n = votes.most_common(1)[0]
            if cc != iso and n / sum(votes.values()) >= 0.6:
                split[cc].append(poly)
                moved.append((iso, cc, n, round((x0+x1)/2, 1), round((y0+y1)/2, 1)))
                continue
        keep.append(poly)

    if not split:
        out.append(feat)
        continue
    feat['geometry'] = {'type': 'MultiPolygon', 'coordinates': keep}
    out.append(feat)
    for cc, polys in split.items():
        out.append({'type': 'Feature',
                    'properties': {'iso': cc, 'name': names.get(cc, cc)},
                    'geometry': {'type': 'MultiPolygon', 'coordinates': polys}})

# A piece moved into a country that already has a shape (Crimea into Ukraine)
# would otherwise leave two features under one code. Fold them together.
merged, by_iso = [], {}
for f in out:
    pr = f['properties']
    if 'adm1' in pr:                       # US states stay one feature each
        merged.append(f); continue
    prev = by_iso.get(pr['iso'])
    if prev is None:
        g = f['geometry']
        if g['type'] == 'Polygon':
            f['geometry'] = {'type': 'MultiPolygon', 'coordinates': [g['coordinates']]}
        by_iso[pr['iso']] = f
        merged.append(f)
    else:
        g = f['geometry']
        prev['geometry']['coordinates'] += (
            g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']])

doc['features'] = merged
json.dump(doc, open(out_p, 'w', encoding='utf-8'), separators=(',', ':'))
print(f'\n{len(moved)} pieces moved out:')
for parent, cc, n, lon, lat in sorted(moved):
    print(f'  {parent} -> {cc:3s} {names.get(cc, "?"):34s} {n:3d} cities  at {lon},{lat}')
print(f'\nfeatures {len(doc["features"])}')
