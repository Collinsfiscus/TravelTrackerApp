import json, gzip, os

# Elevations from the AMC Four Thousand Footer Committee's published list.
# OSM's `ele` tags disagree with it by up to ~80 ft on some summits, and two
# of the 48 round below 4,000 ft there, which would look plainly wrong on a
# list of four-thousand-footers. Coordinates still come from OSM.
AMC_FT = {
 "Mount Washington":6288,"Mount Adams":5774,"Mount Jefferson":5712,"Mount Monroe":5384,
 "Mount Madison":5367,"Mount Lafayette":5260,"Mount Lincoln":5089,"South Twin Mountain":4902,
 "Carter Dome":4832,"Mount Moosilauke":4802,"Mount Eisenhower":4780,"North Twin Mountain":4761,
 "Mount Carrigain":4700,"Mount Bond":4698,"Middle Carter Mountain":4610,"West Bond":4540,
 "Mount Garfield":4500,"Mount Liberty":4459,"South Carter Mountain":4430,"Wildcat Mountain":4422,
 "Mount Hancock":4420,"South Kinsman Mountain":4358,"Mount Field":4340,"Mount Osceola":4340,
 "Mount Flume":4328,"South Hancock":4319,"Mount Pierce":4310,"North Kinsman Mountain":4293,
 "Mount Willey":4285,"Bondcliff":4265,"Zealand Mountain":4260,"North Tripyramid":4180,
 "Mount Cabot":4170,"Mount Osceola East Peak":4156,"Middle Tripyramid":4140,"Cannon Mountain":4100,
 "Mount Hale":4054,"Mount Jackson":4052,"Mount Tom":4051,"Wildcat D":4050,"Mount Moriah":4049,
 "Mount Passaconaway":4043,"Owl's Head":4025,"Galehead Mountain":4024,"Mount Whiteface":4020,
 "Mount Waumbek":4006,"Mount Isolation":4003,"Mount Tecumseh":4003,
}

trails = [json.load(open(f, encoding='utf-8')) for f in ('at_trail.json','pct_trail.json','cdt_trail.json')]
peaks_raw = json.load(open('nh48.json', encoding='utf-8'))
items = []
for i, p in enumerate(sorted(peaks_raw, key=lambda q: -AMC_FT[q['name']]), 1):
    items.append({'id': f'nh48-{i:02d}', 'name': p['name'], 'ft': AMC_FT[p['name']],
                  'lat': p['lat'], 'lon': p['lon']})

# parks.py writes np.json. It is optional: a build without it just leaves the
# parks list out, and the app hides the section rather than showing an empty one.
parks = []
if os.path.exists('np.json'):
    parks = [json.load(open('np.json', encoding='utf-8'))]

doc = {'trails': trails,
       'peaks': [{'slug': 'nh48', 'name': 'White Mountain 4,000-footers',
                  'short': 'NH 48', 'color': '#a371f7', 'items': items}],
       'parks': parks}
out = 'C:/Users/colli/Desktop/Travel App/data/trails.json'
json.dump(doc, open(out, 'w', encoding='utf-8'), separators=(',', ':'))
raw = os.path.getsize(out)
gz = len(gzip.compress(open(out, 'rb').read(), 9))
print(f'trails.json  {raw/1024:.0f} KB raw, {gz/1024:.0f} KB gzipped')
for t in trails:
    print(f"  {t['name']:26s} {t['total_mi']:7.1f} mi  {len(t['sections']):3d} sections")
print(f"  {'White Mountain 4,000-footers':26s} {len(items):10d} peaks")
for pk in parks:
    print(f"  {pk['name']:26s} {len(pk['items']):10d} parks")
