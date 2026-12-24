# Data build scripts

Nothing here runs at serve time. These scripts generated the files in `data/`
and `assets/`, which are committed. You only need them to regenerate that data —
to refresh the city list, add a trail, or re-bake the world texture.

They are plain Python 3 with no package manager. `build_world.py` and
`bake_relief.py` need Pillow and numpy; the rest need only the standard library.

Run them from a scratch directory with the source data downloaded next to them.
Each writes straight into this repo via the `PROJ` constant at the top of the
file — **check that path before running**, it is hard-coded.

## Sources to download first

| File | Where from |
|---|---|
| `cities15000.zip` | GeoNames export |
| `admin1CodesASCII.txt` | GeoNames export |
| `countryInfo.txt` | GeoNames export |
| `ne50.geojson` | Natural Earth 1:50m `admin_0_countries` |
| `ne50_states.geojson` | Natural Earth 1:50m `admin_1_states_provinces` |

Treat all of them as untrusted input: keep them in their own directory, and run
these scripts with `python -I` so the interpreter does not pick up code sitting
beside the data.

## Order

```
build_country_names.py     -> data/country-names.json   (ISO code -> name, from GeoNames)
build_cities.py            -> data/cities.txt           (TSV, 34,304 cities)
build_regions.py           -> regions_split.json        (244 countries + 51 US states)
split_territories.py       -> data/regions.json         (far-flung territories broken out)
build_world.py             -> assets/world.png          (flat equirectangular base)
bake_relief.py             -> assets/world-relief.jpg   (same, with hillshade baked in)
```

`build_regions.py` must run before `split_territories.py`; the split reads the
city list to decide which pieces to break out, so `build_cities.py` has to have
run too.

`bake_relief.py` takes an elevation raster as its second argument and composites
a hillshade onto `world.png`. Re-encode its output as JPEG around quality 80 —
the PNG is over 1.7 MB and the JPEG is 409 KB with no visible difference.

## Trails

`osm/` builds `data/trails.json` from OpenStreetMap via Overpass.

```
(download relation geometry from overpass-api.de)
stitch.py <geom.json>      -> <name>_chains.json   chains ways into ordered polylines
build_trail.py             -> <name>_trail.json    measures, splits by state, cuts sections
peaks.py                   -> nh48.json            filters the OSM peak dump to the AMC 48
assemble.py                -> data/trails.json
```

Overpass returns **HTTP 406 without a User-Agent**. Send one:

```
curl -A "atlas-travel-log/1.0 (static site build script)" ...
```

The `overpass.kumi.systems` mirror returned server-side database errors; use
`overpass-api.de`.

Two things in `build_trail.py` are load-bearing and easy to undo by accident:

- **Distances are measured on the full-resolution line.** Simplification happens
  afterwards, per section, purely for drawing. Doing it the other way round
  quietly lost about a tenth of the total mileage (1,883 mi instead of 2,116).
- **State assignment is smoothed.** The state is sampled every ~1 km with a ±12
  majority window, and runs under 8 km are dropped. Without it the AT produces
  dozens of one-section NC/TN groups as it weaves over the ridgeline.

`assemble.py` hard-codes the AMC Four Thousand Footer Committee's published
elevations rather than using OSM's `ele` tags, which disagree by up to 80 ft and
round two of the 48 below 4,000. Coordinates still come from OSM.

## National parks

`parks.py` builds the US National Parks list. Two traps, both documented at
length in its docstring:

- **Filter on `network:wikidata=Q34918903`, not on the name or
  `protection_title`.** The title alone returns 67 relations: the real parks,
  plus Saguaro's two districts next to their parent, plus Nez Perce National
  Historical Park, which is mis-tagged. The network tag gives exactly the 64.
- **Overpass takes one geometry mode per `out`.** `out tags center bb` silently
  drops every centre. Ask twice for the same set instead:

```
rel["boundary"="protected_area"]["protection_title"="National Park"]
   ["network:wikidata"="Q34918903"]->.parks;
.parks out tags center;
.parks out ids bb;
```

Then query visitor centres inside those bounding boxes. `map_to_area` is no use
here — it generates no area for most of these relations and found visitor
centres for 15 parks out of 64. Ask by name rather than by tag: a great many
are tagged only as a building or an office, but almost all of them are *called*
"… Visitor Center".

```
nwr[name~"[Vv]isitor (Cent|cent)(er|re)"](<bbox>);   one clause per park
parks.py np.json <every overpass json you downloaded>
```

Relations are merged by id, so it does not matter how the downloads are split.
Park ids are slugs made from the name (`np-zion`), never positions, for the
same reason trail sections keep their numbers: progress is stored as these ids.
`parks.py` reports which parks fell back to the park centre for want of a
visitor centre, and which got no state.

## Not included

`build_data.py`, `pack.py`, `build3.py` and `osm/section.py` were earlier
iterations, superseded by the scripts above. They are not in the repo.
