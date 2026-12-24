"""Build the US state high points tick list from Wikidata.

Wikidata, not OSM, because it records "highest point" (P610) as a property of
each state. OSM has the summits but nothing that says which of them is a
state's highest, so from OSM alone the list would have to be typed in by hand
-- which is how the NH48 elevations got in, and they are the one part of this
data nobody can check against a source.

Run:
    python -I tools/wikidata/highpoints.py <out.json> <sparql-results.json>

The query that produces the input is in tools/README.md.
"""
import io
import json
import re
import sys

# A few metres apart in the sources: Cheaha Mountain is recorded at 733, 735
# and 735.5. Take the largest, which is the most recent survey in every case
# here, rather than averaging figures that were each measured properly.
PICK = max

M_TO_FT = 3.28084


def slug_of(state):
    """ushp-new-hampshire. Keyed on the state, which is the one thing about a
    state high point that cannot change -- there is exactly one per state. A
    positional id (ushp-01) would move somebody's ticks to a different summit
    the first time a re-survey reorders the list."""
    return 'ushp-' + re.sub(r'[^a-z0-9]+', '-', state.lower()).strip('-')


def read(path):
    rows = json.load(io.open(path, encoding='utf-8'))['results']['bindings']
    by = {}
    for r in rows:
        state = r['stateLabel']['value']
        m = re.match(r'Point\((-?[\d.]+) (-?[\d.]+)\)', r['coord']['value'])
        if not m:
            continue
        e = r.get('elevM', {}).get('value')
        cur = by.setdefault(state, {
            'name': r['peakLabel']['value'],
            'lon': float(m.group(1)), 'lat': float(m.group(2)), 'elevs': []})
        if e:
            cur['elevs'].append(float(e))
    return by


def main(out_path, src):
    by = read(src)
    if len(by) != 50:
        print('warning: %d states, expected 50' % len(by))

    items = []
    for state, v in by.items():
        if not v['elevs']:
            print('no elevation: %s (%s)' % (state, v['name']))
            continue
        metres = PICK(v['elevs'])
        items.append({
            'id': slug_of(state),
            'name': v['name'],
            'state': state,
            'ft': int(round(metres * M_TO_FT)),
            'lat': round(v['lat'], 5),
            'lon': round(v['lon'], 5),
        })

    # Tallest first, same as the NH48 list. The order is for reading only --
    # the ids carry the state, so re-sorting never moves anyone's ticks.
    items.sort(key=lambda x: -x['ft'])

    ids = [i['id'] for i in items]
    assert len(set(ids)) == len(ids), 'duplicate ids'

    # Carried in the data so the screen does not have to know which list it
    # is showing. Worth saying plainly: Wikidata holds these in metres, so
    # converting back to feet lands a foot or two under the surveyed figure --
    # Denali comes out 20,308 against the official 20,310.
    doc = {'slug': 'ushp', 'name': 'US State High Points',
           'short': 'High points', 'color': '#58a6ff', 'items': items,
           'note': 'One summit per state. Heights and positions come from '
                   'Wikidata, which records them in metres, so a foot or two '
                   'can differ from the surveyed figure.'}
    json.dump(doc, io.open(out_path, 'w', encoding='utf-8'),
              separators=(',', ':'), ensure_ascii=False)
    print('wrote %s with %d high points' % (out_path, len(items)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
