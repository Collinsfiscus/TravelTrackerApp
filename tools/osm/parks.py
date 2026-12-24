"""Build the US National Parks list from the OSM dumps.

Two things make this harder than it looks.

**Picking the parks.** `protection_title="National Park"` alone returns 67
relations: the real parks, plus Saguaro's two districts as separate entries
alongside their parent, plus Nez Perce National Historical Park, which is
mis-tagged. The clean discriminator is `network:wikidata=Q34918903`, "National
Parks of the United States" -- exactly the 64 wanted, and every one of them
carries a `wikidata` id we can build a stable slug from. Do not fall back to
matching on the name.

**Picking the dot.** A park's own centroid is often nothing: the middle of a
canyon, or open sea for Dry Tortugas. The visitor centre is where you actually
go, so that is the dot. Candidates come from a bounding-box query rather than
`map_to_area`, which generates no area for most of these relations (it found
visitor centres for 15 parks out of 64). A bounding box is loose -- it catches
visitor centres for neighbouring parks and for whatever else is nearby -- so
candidates are scored rather than taken on trust, and a park with nothing
convincing falls back to its centroid and is reported.

**Two `out` statements.** Overpass takes one geometry mode per `out`, so
`out tags center bb` does not give both -- `bb` wins and every park comes back
without a centre. Ask twice for the same set instead:

    rel[...]["network:wikidata"="Q34918903"]->.parks;
    .parks out tags center;
    .parks out ids bb;

Relations are merged by id here, so splitting them across two downloads works
just as well as one.

Run after the overpass downloads, from a scratch directory:

    parks.py np.json <any number of overpass json files>
"""
import json, io, math, re, sys, unicodedata

PROJ = r'C:\Users\colli\Desktop\Travel App'

NETWORK = 'Q34918903'          # National Parks of the United States
NEAR_KM = 60                   # a visitor centre further out is not this park's


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9 ]', ' ', s.lower())


def haversine(la1, lo1, la2, lo2):
    R = 6371.0088
    p = math.pi / 180
    return 2 * R * math.asin(math.sqrt(
        math.sin((la2 - la1) * p / 2) ** 2 +
        math.cos(la1 * p) * math.cos(la2 * p) * math.sin((lo2 - lo1) * p / 2) ** 2))


def slug_of(name):
    """A stable id from the park's name, never its position in the list.

    Progress is stored as these ids, so renumbering or reordering would
    silently move someone's ticks to different parks -- the same rule that
    governs trail section ids.
    """
    s = norm(name).replace('national park', '').strip()
    return 'np-' + re.sub(r'\s+', '-', s)


def park_words(name):
    """The words that make this park's name distinctive."""
    stop = {'national', 'park', 'and', 'preserve', 'of', 'the', 'great', 'mountains'}
    return [w for w in norm(name).split() if w and w not in stop]


def centre_of(e):
    """Overpass puts a node's position on the element itself and a way's or
    relation's under `center`. Reading only one of the two silently drops
    every node, which is most of the visitor centres. Falls back to the middle
    of the bounding box for a relation fetched with `out bb`."""
    if e.get('lat') is not None:
        return e['lat'], e['lon']
    c = e.get('center') or {}
    if c:
        return c.get('lat'), c.get('lon')
    b = e.get('bounds')
    if b:
        return (b['minlat'] + b['maxlat']) / 2, (b['minlon'] + b['maxlon']) / 2
    return None, None


def in_bounds(lat, lon, b):
    return (b['minlat'] <= lat <= b['maxlat']) and (b['minlon'] <= lon <= b['maxlon'])


def score(cand, park):
    """How much this candidate looks like *this* park's main visitor centre."""
    t = cand['tags']
    nm = norm(t.get('name', ''))
    s = 0
    words = park_words(park['tags']['name'])
    if words and all(w in nm for w in words):
        s += 100                       # "Zion Canyon Visitor Center"
    elif words and any(w in nm for w in words):
        s += 55
    if t.get('information') == 'visitor_centre':
        s += 30                        # a ranger station is the fallback
    op = t.get('operator', '')
    if 'National Park Service' in op:
        s += 25
    if re.search(r'\bmain\b|\bheadquarters\b', nm):
        s += 10
    # closer to the middle of the park beats further away, gently
    pla, plo = centre_of(park)
    cla, clo = centre_of(cand)
    s -= haversine(pla, plo, cla, clo) / 25.0
    return s


def load_states(proj):
    """US state polygons, for naming the state a park's dot falls in."""
    with io.open(proj + r'\data\regions.json', encoding='utf-8') as f:
        d = json.load(f)
    out = []
    for feat in d['features']:
        p = feat['properties']
        if p.get('iso') != 'US' or not p.get('adm1'):
            continue
        g = feat['geometry']
        rings = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
        out.append((p['name'], rings))
    return out


def point_in_ring(lon, lat, ring):
    inside = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        if (y1 > lat) != (y2 > lat):
            xx = (x2 - x1) * (lat - y1) / (y2 - y1) + x1
            if lon < xx:
                inside = not inside
    return inside


def state_of(lat, lon, states):
    """The state a dot falls in, or the nearest one.

    regions.json is simplified for drawing, so a park on a barrier island, a
    reef or a coastline -- Dry Tortugas, Biscayne, Channel Islands, Acadia --
    falls outside every polygon even though it is plainly in a state. The
    nearest shape is right in every one of those cases, so fall back to it
    rather than leaving the subtitle blank. American Samoa and the Virgin
    Islands have no state at all and stay empty."""
    best, best_d = '', float('inf')
    for name, rings in states:
        for ring in rings:
            outer = ring[0] if isinstance(ring[0][0], list) else ring
            if point_in_ring(lon, lat, outer):
                return name
            for x, y in outer:
                d = (x - lon) ** 2 + ((y - lat) * 1.0) ** 2
                if d < best_d:
                    best_d, best = d, name
    # about 250 km at mid latitudes; further than that and it is not a state
    return best if best_d < 5.0 else ''


def main(out_path, paths):
    by_id, cands = {}, {}
    for path in paths:
        with io.open(path, encoding='utf-8') as f:
            for e in json.load(f)['elements']:
                if e['type'] == 'relation':
                    by_id.setdefault(e['id'], {}).update(e)
                elif centre_of(e)[0] is not None:
                    cands[(e['type'], e['id'])] = e

    parks = [e for e in by_id.values()
             if e.get('tags', {}).get('network:wikidata') == NETWORK]
    cands = list(cands.values())
    missing = [e['tags']['name'] for e in parks if not (e.get('center') or e.get('bounds'))]
    assert not missing, 'no position for: %r' % missing

    print('parks: %d   visitor-centre candidates: %d' % (len(parks), len(cands)))
    states = load_states(PROJ)

    items, fell_back = [], []
    for park in sorted(parks, key=lambda e: e['tags']['name']):
        name = park['tags']['name']
        b = park['bounds']
        pla, plo = centre_of(park)
        near = [c for c in cands
                if in_bounds(centre_of(c)[0], centre_of(c)[1], b)
                and haversine(pla, plo, *centre_of(c)) <= NEAR_KM]
        best = max(near, key=lambda c: score(c, park)) if near else None
        if best is not None and score(best, park) > 25:
            lat, lon = centre_of(best)
            src = best['tags'].get('name', 'visitor centre')
        else:
            lat, lon = pla, plo
            src = None
            fell_back.append(name)
        items.append({
            'id': slug_of(name),
            'name': name.replace(' National Park', ''),
            'state': state_of(lat, lon, states),
            'lat': round(lat, 5),
            'lon': round(lon, 5),
            'at': src or 'park centre',
        })

    ids = [i['id'] for i in items]
    assert len(set(ids)) == len(ids), 'duplicate slug: %r' % [i for i in ids if ids.count(i) > 1]
    no_state = [i['name'] for i in items if not i['state']]

    out = {'slug': 'usnp', 'name': 'US National Parks', 'short': 'Parks',
           'color': '#3fb950', 'items': items}
    with io.open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    print('wrote %s with %d parks' % (out_path, len(items)))
    print('fell back to the park centre (%d): %s' % (len(fell_back), ', '.join(fell_back) or '-'))
    print('no state resolved (%d): %s' % (len(no_state), ', '.join(no_state) or '-'))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
