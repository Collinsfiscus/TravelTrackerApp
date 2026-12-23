# ATLAS — a city-by-city travel log

A single-page app for logging where you've been, built to be hosted free on
GitHub Pages and added to your phone's home screen. You type a city, it drops a
pin on a 3D globe, colours in the country — or the individual US state — and
draws the leg you travelled by plane, car, train, boat or other.

Everything is stored on your phone. Nothing is uploaded anywhere.

---

## Putting it online

1. Make a new repository on GitHub — call it whatever you like, e.g. `atlas`.
2. Upload everything in this folder to it (including the dot-file `.nojekyll`,
   which stops GitHub mangling the data folder).
3. In the repo go to **Settings → Pages**, set **Source** to
   *Deploy from a branch*, branch `main`, folder `/ (root)`, and Save.
4. A minute later it's live at `https://<your-username>.github.io/atlas/`.

### Add it to your phone

- **iPhone:** open the URL in Safari → Share → *Add to Home Screen*.
- **Android:** open it in Chrome → menu → *Install app* / *Add to Home screen*.

It installs as **ATLAS**.

It then launches full-screen with no browser chrome and works with no signal —
the whole city database is cached on the device the first time you open it.

---

## Logging a trip

A **trip** is just a list of cities in the order you visited them. The leg
between two cities takes its transport mode from the city you arrived at, so
logging is two taps per city:

1. **+ Add city** → type a few letters → tap the city.
2. Tap how you got there → **Add**.

*Add & log another city* keeps the search open so you can type a whole
itinerary in one go. The mode you last picked is pre-selected, so a rail trip
is tap-tap-tap.

### Dates decide the order

Give a city a date and it sits wherever that date puts it. Log Kyoto on 1 Jan
and Osaka on 10 Jan, then add Nara on 5 Jan afterwards, and Nara drops into the
middle on its own — the legs re-draw Kyoto → Nara → Osaka without you touching
anything.

Cities with no date keep the position you put them in, and get the reorder
arrows. Dated cities show a 📅 instead, because their date is what moves them.
Dates are optional throughout; leave them off and the trip simply stays in the
order you entered it.

### On the globe

- The world starts blank slate-grey. Countries fill in with the trip's colour
  once you've logged a city there; the more cities in a country, the stronger
  the fill.
- **The US fills in state by state, not as one block.** Log a city in Texas and
  Texas lights up on its own. Every city in the bundled list carries its state
  code, so this happens automatically.
- Pick **All trips** in the top-left chip to overlay every trip at once, or a
  single trip to highlight it and dim the rest.
- Adjustable from Settings: line thickness, how far countries lift off the
  globe, dot size, terrain relief, labels and grid.
- Legs are colour-coded by transport and drawn statically — nothing animates.
  Flights arc high, trains and cars hug the ground, boats sit in between, and
  each leg ends in an arrowhead so you can see which way you went.
- **One dot per place.** A city you passed through twice, or that appears on
  two different trips, is still a single pin.
- **Car legs follow real roads.** A drive from Denver to Chicago traces I-76 and
  I-80 rather than cutting straight across Nebraska — see below.
- Tap a pin to edit that stop, tap a filled country or state to see how many
  cities you've logged there, tap the ⛶ button to frame the current trip.

---

## The dashboard

The **Dash** tab is the read-only view of everything you've logged:

- **Headline counts** — countries, US states, cities, trips, with what share of
  the world's 252 countries and all 51 states (50 + DC) that works out to.
- **Time on the road** — days away in the past 12 months and all time, your
  longest trip, and how many trips fell in the last year. This needs dates, so
  any trip without them is excluded and the page tells you how many.
- **Distance** — total kilometres and miles, laps of the equator, and a
  breakdown by transport type.
- **All 51 states** — a grid that lights up as you go, with a count of how many
  are left.
- **Records** — longest single leg, the two cities furthest apart, your
  furthest north and south, how many degrees of longitude (roughly, time zones)
  you've spanned, your most-used transport, and your average leg.
- **For scale** — the fun ones: how far towards the Moon you've travelled, how
  many times that is New York to LA, and the total time away in years.
- **Spending** — totals per trip, plus cost per trip, per city, per day and per
  1,000 km. Per-day only appears once trips have dates on them.

---

## Settings

The gear in the top bar. Everything here is a display choice — none of it
touches your logged data.

| | |
|---|---|
| **Units** | Kilometres or miles. Distances are stored in km and converted on the way out, so switching back and forth is lossless. |
| **Currency** | What costs are shown in. |
| **Travel line thickness** | 40–250%. Thin lines read better on a crowded map, thick ones on a phone. |
| **Visited country height** | How far a filled country lifts off the globe, from flush (*Flat*) to about three times the default. Turn it down if the fills jump out at you. |
| **City dot size** | 50–220%. |
| **Terrain relief** | Shaded mountains and ocean trenches across the whole globe. |
| **City names** | The label beside each dot on the trip you are viewing. |
| **Grid lines** | Latitude and longitude. |
| **Trails and peaks** | The long-distance trails and peak lists — see above. |
| **Follow real roads** | Road routing for car legs — see below. |

Sliders preview live as you drag, so you can see the globe change behind the
sheet. **Reset the globe to defaults** puts the look back without touching your
units or currency.

Terrain relief is a second pre-shaded base texture rather than a bump map. A
bump map only shows up under a directional light, and any light strong enough
to rake the relief also carves a day/night terminator across the globe. Baking
the hillshade in keeps the lighting flat and even, makes the relief read from
every angle, and costs no extra draw calls.

## Trails and peaks

A separate layer, off until you switch it on (Settings, or the Trails tab).
It holds the three Triple Crown trails and one peak list:

| | | |
|---|---|---|
| Appalachian Trail | 2,116 mi | 87 sections across 13 states |
| Pacific Crest Trail | 2,623 mi | 88 sections across 3 states |
| Continental Divide Trail | 3,002 mi | 102 sections across 5 states |
| White Mountain 4,000-footers | 48 peaks | the AMC list |

**Section hiking.** Every trail is cut into pieces of roughly 25–30 miles,
grouped by the state they run through and labelled by their mile marker along
the trail — *Virginia, mile 460–485*. Tap one in the list to mark it walked, or
tap it straight on the globe. Walked sections light up in the trail's colour
and the rest stay faint, so the map fills in as you go. Each state has an
**All** button for a stretch you did in one go. Progress — miles, sections,
percentage — shows on the trail's page and on the dashboard under *On foot*.

A trail that crosses back and forth over a state line, as the AT does along
the North Carolina/Tennessee border, gets a group each time it crosses. That is
deliberate: it matches how the trail actually runs.

Peaks work the same way: tap one in the list or on the globe to bag it.

**Where the data comes from.** Trail routes are OpenStreetMap, stitched into a
single line and simplified for drawing. The mileages are therefore close to but
not identical with the official figures — the AT comes out at 2,116 miles
against the ATC's 2,197, and per-state figures land within a few miles
(Virginia 552 against the official 550). Section boundaries are ours, not any
guidebook's. Peak coordinates are OpenStreetMap; peak elevations are the AMC
Four Thousand Footer Committee's published figures, because OSM's `ele` tags
disagree with them by up to 80 feet and round two of the 48 below 4,000.

**Weight.** About 340 KB, 96 KB over the wire, fetched once the first time you
turn the layer on and cached after that. Your progress is stored as a list of
section ids, never as geometry, so the route data can be corrected upstream
without disturbing what you have walked. It round-trips through the CSV as
`section` and `summit` rows.

Trail and road stroke both track the zoom. A path's width is in world units,
so a line that reads nicely over one state is a sub-pixel thread across the
whole east coast — a three-state drive disappears just as a trail does. The
width is recalculated in bands as you zoom rather than every frame, since
changing it rebuilds the geometry. **Travel line thickness** in Settings scales
on top of that.

## Countries and their territories

A country's outline normally comes as one shape, so France arrives with
Réunion, Mayotte, Guadeloupe, Martinique and French Guiana attached. Logging
Paris would light up a patch of the Indian Ocean and two Caribbean islands.

Rather than guess by distance — which would also chop up Greece — the build
asks the bundled city list: for each disconnected piece of a country, which
country code do the cities on it actually carry? Where the data already treats
a territory as its own place, we follow it. Where it does not, the piece stays
put. So:

- **Split off:** French Guiana, Guadeloupe, Martinique, Mayotte, Réunion,
  Svalbard, Bonaire, Christmas Island.
- **Left alone:** every Greek island, Corsica, the Balearics, the Canaries,
  Madeira, the Azores, the Scottish isles — all of which share their parent's
  country code.

Each split-off territory then counts as its own entry in the dashboard, which
is how most travel trackers treat them.

Two inhabited places still have no shape to fill: Gibraltar and the Cocos
Islands. You can log a city in either; it just will not colour anything in.

## Driving routes

Straight lines are fine for a flight, but a drive didn't happen in a straight
line. With **Follow real roads** on (Data tab, on by default), each car leg is
looked up once on a public [OSRM](https://project-osrm.org/) routing server and
drawn along the actual roads. The leg's distance then switches from
straight-line to real road distance, which is what the dashboard counts.

What this means in practice:

- **It makes a network call.** Only the two end coordinates of a car leg are
  sent — no trip names, no dates, no costs, nothing about you.
- **Once per leg, ever.** Results are cached on the device, so the same drive is
  never looked up twice and works offline afterwards.
- **It degrades quietly.** No signal, or a leg with no drivable route, falls
  back to the straight line.
- **Driving only.** There is no free worldwide rail or ferry routing, so trains,
  boats and flights always draw direct.
- Turn it off, or clear the cached routes, in the Data tab. It's the second and
  last network call the app makes.

The server is the free public OSRM demo instance. It's fine for personal use but
it isn't guaranteed — if it's ever rate-limited or retired, routing stops and
everything falls back to straight lines.

## Your data

Everything lives in the browser's local storage on that one device. The
**Data** tab exports it as a single CSV — that file is the backup, the way to
move to a new phone, and the way to bulk-edit in a spreadsheet.

One row per record, with a `type` column saying what it is:

| type   | columns used                                                                 |
|--------|------------------------------------------------------------------------------|
| `trip` | `trip_id`, `trip_name`, `trip_color`, `trip_currency`, `trip_notes`          |
| `stop` | `trip_id`, `seq`, `city`, `region`, `region_code`, `country_code`, `lat`, `lon`, `date`, `mode`, `stop_notes` |
| `cost` | `trip_id`, `cost_category`, `cost_amount`                                    |

`mode` is one of `plane`, `car`, `train`, `boat`, `other`. `seq` orders the
cities within a trip. `country_code` is ISO 3166-1 alpha-2 (`JP`, `FR`) and is
what colours the map. `region_code` is the US state postal code (`TX`, `CA`) —
it's what lights up an individual state, and it's blank outside the US.

Dates are `YYYY-MM-DD`. They're optional, but the dashboard's "days on the
road" and "cost per day" figures can only count trips that have them.

Importing offers **add to what I have** or **replace everything**, so you can
keep separate CSVs per year and merge them, or hand-write a CSV of old trips
and pull it in.

> **Back up before you erase.** *Erase everything* in the Data tab cannot be
> undone, and clearing your browser's site data for the page has the same
> effect.

---

## Costs

Each trip has a flat list of category totals — airfare, lodging, food, local
transport, activities, gear, other — plus any category you type yourself. It
deliberately isn't a per-receipt expense tracker: the point is to end up with
comparable per-trip and per-city numbers for judging whether the next trip is
affordable. The **Stats** tab ranks trips by spend and shows the averages.

Currency is a single global setting in the Data tab. There's no conversion —
pick one currency and enter everything in it.

---

## How it's built

No build step, no framework, no npm. Open `index.html` on a local web server
and that's the whole development loop:

```powershell
python -m http.server 8765
```

(It must be served over `http://` — opening the file directly blocks the data
files.)

| path                     | what it is                                                     |
|--------------------------|----------------------------------------------------------------|
| `index.html`             | the shell: globe canvas, top bar, tab bar, bottom sheet        |
| `css/app.css`            | all styling, dark theme, safe-area aware                       |
| `js/store.js`            | data model, localStorage, CSV read/write, distance maths       |
| `js/geo.js`              | city search index, country names, flags, online fallback       |
| `js/globe.js`            | everything drawn on the globe                                  |
| `js/views.js`            | each screen in the bottom sheet                                |
| `js/routes.js`           | road routing for car legs, with the on-device cache            |
| `js/trails.js`           | the trail layer: lazy load, progress maths                     |
| `data/trails.json`       | trail geometry cut into sections, and the peak list            |
| `assets/world.png`       | the baked flat base globe                                      |
| `assets/world-relief.jpg`| the same globe with a hillshade baked in, for Terrain relief   |
| `js/app.js`              | bootstrap, sheet plumbing, click handling                      |
| `sw.js`                  | offline caching                                                |
| `data/cities.txt`        | 34,304 cities over 15,000 people (GeoNames), with state codes  |
| `data/regions.json`      | fill shapes: countries, with the US split into its 51 states   |
| `data/country-names.json`| ISO code → country name, all 252 codes                         |
| `assets/world.png`       | the baked blank world — land, borders, state lines             |
| `vendor/globe.gl.min.js` | the globe renderer (three.js based)                            |

### Why the world is a texture

globe.gl builds a separate mesh per polygon ring, and real-world country
shapes contain thousands of tiny islands. Drawing the whole world as polygons
cost **4,769 draw calls a frame — about 9 fps**. So the blank grey world (land,
country borders and US state lines) is pre-rendered into one 4096×2048 texture,
and polygons are used *only* for places you've actually been. That is a couple
of dozen meshes instead of a couple of thousand: **~400 draw calls, a steady 60
fps**. The renderer's pixel ratio is also capped at 1.75, since a phone at
devicePixelRatio 3 would otherwise render nine times the pixels for no visible
gain.

If you change the shapes or want different colours, the texture is generated
from Natural Earth data — regenerate it rather than editing the PNG by hand.

City search is offline against the bundled list. For somewhere smaller than
15,000 people, *Search online* queries OpenStreetMap's Nominatim and remembers
the result on the device so it's offline next time. That is the only network
call the app ever makes.

### Updating it later

Push your changes and reload — the service worker fetches HTML, CSS and JS from
the network first, so new code lands on the next open. The big data files are
cached permanently; if you ever change one, bump `CACHE` in `sw.js`.

---

## Credits & licence

City data from [GeoNames](https://www.geonames.org/) (CC BY 4.0). Country
outlines from [Natural Earth](https://www.naturalearthdata.com/) (public
domain). Globe rendering by [globe.gl](https://github.com/vasturiano/globe.gl)
(MIT). Online city lookup by
[Nominatim](https://nominatim.openstreetmap.org/) / OpenStreetMap contributors
(ODbL).
