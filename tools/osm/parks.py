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


def in_bounds(lat, lon, b, pad=0.0):
    return (b['minlat'] - pad <= lat <= b['maxlat'] + pad) and \
           (b['minlon'] - pad <= lon <= b['maxlon'] + pad)


VC_NAME = re.compile(r'visitor (cent(er|re)|information)')
# Things named after the visitor centre that are not the building: its access
# road, its car park, the shuttle stop outside it.
NOT_A_BUILDING = re.compile(
    r'\b(loop|parking|car park|trail|road|drive|shuttle|stop|overlook|campground|bus|webcam)\b')


# Somewhere else's visitor centre. These sit inside or beside a park's
# bounding box and are not the park's: a refuge next door, a county estate, a
# state park, the military camp inside Hawaii Volcanoes.
SOMEONE_ELSES = re.compile(
    r'national (wildlife refuge|forest|monument|recreation)|state park|'
    r'\bestate\b|military camp|chamber of commerce|welcome cent')

# The gateway town outside the gate: West Yellowstone, East Glacier. Its
# visitor centre is the town's, not the park's, and it carries the park's name
# so strongly that it beat both Old Faithful and Albright on name alone.
GATEWAY_TOWN = re.compile(r'\b(north|south|east|west)\s+(%s)\b')


def is_gateway_town(cand, park):
    nm = norm(cand['tags'].get('name', ''))
    words = park_words(park['tags']['name'])
    return bool(words) and bool(
        re.search(GATEWAY_TOWN.pattern % '|'.join(map(re.escape, words)), nm))


def looks_like_vc(cand):
    """Is this a visitor centre at all?

    Decided before any ranking, because "which of these is this park's visitor
    centre" is only a sensible question once the list is visitor centres.

    The name decides it, not `information=visitor_centre`. That tag is applied
    both too narrowly -- plenty of real ones are tagged only as an office or a
    building -- and too loosely: trusting it put Acadia's dot on Thunder Hole,
    and Indiana Dunes' on an environmental learning centre. An unnamed node
    carrying the tag is still allowed, since there is nothing else to go on and
    Everglades' Gulf Coast centre is one.
    """
    t = cand['tags']
    nm = norm(t.get('name', ''))
    if t.get('highway') or t.get('railway') or t.get('amenity') == 'parking':
        return False
    if NOT_A_BUILDING.search(nm) or SOMEONE_ELSES.search(nm):
        return False
    if not nm:
        return t.get('information') == 'visitor_centre'
    return bool(VC_NAME.search(nm))


def score(cand, park):
    """Which of a park's visitor centres is the one to put the dot on.

    The park's own name is a bonus, never a requirement. Most visitor centres
    are named after somewhere inside the park rather than the park -- Steel,
    Apgar, Logan Pass, Shark Valley -- and requiring the park's name threw all
    of those away and fell back to the centroid.
    """
    t = cand['tags']
    nm = norm(t.get('name', ''))
    s = 0
    if t.get('information') == 'visitor_centre':
        s += 30
    if t.get('tourism') == 'information':
        s += 10
    if 'National Park Service' in t.get('operator', ''):
        s += 20
    # Carrying the park's name counts for a lot: it is what picks the Grand
    # Canyon's own visitor centre over Pipe Spring National Monument's, which
    # sits inside the Grand Canyon's bounding box and is also run by the Park
    # Service, so neither the box nor the operator separates them. The one
    # thing that reliably borrows a park's name without being the park is a
    # gateway town, and GATEWAY_TOWN below takes those out first.
    words = park_words(park['tags']['name'])
    if words and all(w in nm for w in words):
        s += 25
    elif words and any(w in nm for w in words):
        s += 10
    if re.search(r'\b(main|headquarters)\b', nm):
        s += 8
    # closer to the middle of the park beats further away, scaled to the park:
    # 25 km off centre is a lot in Pinnacles and nothing in Wrangell-St Elias
    pla, plo = centre_of(park)
    s -= haversine(pla, plo, *centre_of(cand)) / max(8.0, reach(park) / 4)
    return s


def stands_up(cand, park):
    """Is a far-off candidate backed by anything other than being in the box?"""
    # Scaled to the park, or Katmai's Brooks Camp and Wrangell's Kennecott --
    # both genuinely inside, both a long way from the middle of an enormous
    # park -- get thrown out with Haines.
    d = haversine(*centre_of(park), *centre_of(cand))
    if d <= max(50, reach(park) * 0.55):
        return True
    t = cand['tags']
    nm = norm(t.get('name', ''))
    if 'National Park Service' in t.get('operator', ''):
        return True
    return any(w in nm for w in park_words(park['tags']['name']))


def reach(park):
    """Half the park's bounding box diagonal, in km -- its rough size."""
    b = park['bounds']
    return haversine(b['minlat'], b['minlon'], b['maxlat'], b['maxlon']) / 2


def load_cities(proj):
    """US cities with a state, for naming the state a park's dot sits in.

    More trustworthy near a border than regions.json, which is simplified for
    drawing: its Mississippi runs west of the Gateway Arch, so the Arch comes
    out in Illinois. The nearest real city gets St. Louis, Missouri.
    """
    out = []
    with io.open(proj + r'\data\cities.txt', encoding='utf-8') as f:
        for line in f:
            p = line.rstrip('\n').split('\t')
            if len(p) < 6 or p[3] != 'US' or not p[1]:
                continue
            try:
                out.append((p[1], float(p[4]), float(p[5])))
            except ValueError:
                pass
    return out


def nearest_city_state(lat, lon, cities, cap_km):
    best, best_d = '', float('inf')
    for name, cla, clo in cities:
        if abs(cla - lat) > 4 or abs(clo - lon) > 5:
            continue                       # cheap reject before the real maths
        d = haversine(lat, lon, cla, clo)
        if d < best_d:
            best_d, best = d, name
    return best if best_d <= cap_km else ''


def state_for(lat, lon, states, cities):
    """Which state a park's dot is in.

    The polygons decide. They are right everywhere the park is remote, which
    is most of them -- Old Faithful is in Wyoming however much closer Idaho
    Falls happens to be, and Furnace Creek is in California however close
    Pahrump is.

    They are wrong in one place: a simplified border. regions.json runs the
    Mississippi west of the Gateway Arch and puts the Arch in Illinois. So a
    city within 25 km overrules them -- that close, the city's own state is
    better evidence than a drawing-resolution outline, and no park that is
    genuinely remote has one.
    """
    near = nearest_city_state(lat, lon, cities, 25)
    return near or state_of(lat, lon, states)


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
    cities = load_cities(PROJ)

    items, fell_back = [], []
    for park in sorted(parks, key=lambda e: e['tags']['name']):
        name = park['tags']['name']
        b = park['bounds']
        pla, plo = centre_of(park)
        # A visitor centre often sits at the park entrance, which can be
        # outside the boundary, so the box is padded. The allowance grows with
        # the park: Grand Canyon's is 66 km from the middle of the park, which
        # a flat 60 km limit threw out.
        far = max(NEAR_KM, reach(park) * 1.3)
        ok = [c for c in cands
              if haversine(pla, plo, *centre_of(c)) <= far and looks_like_vc(c)
              and not is_gateway_town(c, park)]
        # Inside the boundary wins outright. Only if a park has nothing inside
        # it do we look just outside, where an entrance centre may sit -- that
        # padding is what let Haines' visitor centre stand in for Glacier Bay's.
        near = [c for c in ok if in_bounds(*centre_of(c), b)]
        if not near:
            near = [c for c in ok if in_bounds(*centre_of(c), b, pad=0.08)]
        # A big park's bounding box swallows whole towns and neighbours, and
        # their visitor centres are not the park's: an air force base inside
        # Saguaro's box, the Yurok Tribe's inside Redwood's, Pipe Spring
        # National Monument inside the Grand Canyon's.
        #
        # Two signals narrow it, strongest first. Carrying the park's whole
        # name is the stronger: nothing else does that once gateway towns are
        # out. Who runs it comes second, and only second -- running it the
        # other way round loses the Grand Canyon's own visitor centre, which
        # has no operator tag, to Pipe Spring's, which has.
        named = [c for c in near
                 if all(w in norm(c['tags'].get('name', ''))
                        for w in park_words(park['tags']['name']) or ['\0'])]
        nps = [c for c in near if 'National Park Service' in c['tags'].get('operator', '')]
        near = named or nps or near
        best = max(near, key=lambda c: score(c, park)) if near else None
        # A bounding box is not the park. Glacier Bay's box reaches across
        # Lynn Canal and takes in Haines, 94 km away, whose visitor centre is
        # the town's. Something far from the middle, run by nobody we can
        # check, and not named after the park is not evidence enough -- the
        # park's own centre is a more honest dot than a confident wrong one.
        if best is not None and not stands_up(best, park):
            best = None
        if best is not None:
            lat, lon = centre_of(best)
            src = best['tags'].get('name', 'visitor centre')
        else:
            lat, lon = pla, plo
            src = None
            fell_back.append(name)
        items.append({
            'id': slug_of(name),
            'name': name.replace(' National Park', ''),
            'state': state_for(lat, lon, states, cities),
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
