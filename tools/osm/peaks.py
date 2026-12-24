"""Pick the official AMC Four Thousand Footers out of the OSM peak dump.

OSM lists every named bump over 4,000 ft; the AMC list requires 200 ft of
prominence, so subpeaks like Ball Crag and Mount Clay are excluded. Matching by
name against the canonical list is the only reliable filter -- elevation alone
cannot tell a listed peak from a shoulder of one.
"""
import json, unicodedata

OFFICIAL = [
 "Mount Washington","Mount Adams","Mount Jefferson","Mount Monroe","Mount Madison",
 "Mount Lafayette","Mount Lincoln","South Twin Mountain","Carter Dome","Mount Moosilauke",
 "Mount Eisenhower","North Twin Mountain","Mount Carrigain","Mount Bond","Middle Carter Mountain",
 "West Bond","Mount Garfield","Mount Liberty","South Carter Mountain","Wildcat Mountain",
 "Mount Hancock","South Kinsman Mountain","Mount Field","Mount Osceola","Mount Flume",
 "South Hancock","Mount Pierce","North Kinsman Mountain","Mount Willey","Bondcliff",
 "Zealand Mountain","North Tripyramid","Mount Cabot","Mount Osceola East Peak","Middle Tripyramid",
 "Cannon Mountain","Wildcat D","Mount Hale","Mount Jackson","Mount Tom",
 "Mount Moriah","Mount Passaconaway","Owl's Head","Galehead Mountain","Mount Whiteface",
 "Mount Waumbek","Mount Isolation","Mount Tecumseh",
]
ALIAS = {"Mount Zealand":"Zealand Mountain","East Osceola":"Mount Osceola East Peak",
         "Wildcat Mountain, D Peak":"Wildcat D","Owls Head":"Owl's Head",
         "North Carter Mountain":None}

def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii','ignore').decode()
    return s.lower().replace('.','').replace(',','').replace("'",'').strip()

d = json.load(open('nh_peaks.json', encoding='utf-8'))
by = {}
for e in d.get('elements', []):
    t = e.get('tags', {})
    nm = t.get('name')
    if not nm: continue
    try: ele = float(str(t.get('ele','')).split()[0])
    except Exception: continue
    nm = ALIAS.get(nm, nm)
    if not nm: continue
    key = norm(nm)
    if key not in by or ele > by[key][0]:
        by[key] = (ele, nm, round(e['lat'], 5), round(e['lon'], 5))

out, missing = [], []
for name in OFFICIAL:
    hit = by.get(norm(name))
    if not hit:
        missing.append(name); continue
    ele, _, lat, lon = hit
    out.append({'name': name, 'ft': round(ele * 3.28084), 'lat': lat, 'lon': lon})

out.sort(key=lambda p: -p['ft'])
print(f'matched {len(out)} of 48')
if missing: print('MISSING:', missing)
for p in out: print('  %5d ft  %-28s %9.5f %10.5f' % (p['ft'], p['name'], p['lat'], p['lon']))
json.dump(out, open('nh48.json','w'), separators=(',',':'))
