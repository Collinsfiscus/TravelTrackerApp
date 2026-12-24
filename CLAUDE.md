# ATLAS

A city-by-city travel log that draws trips on a 3D globe. Static site, no build
step, hosted on GitHub Pages, used mainly from an iPhone home screen.

- Live: https://collinsfiscus.github.io/TravelTrackerApp/
- Repo: https://github.com/Collinsfiscus/TravelTrackerApp (public, `main`)
- Local: `C:\Users\colli\Desktop\Travel App`

## Hard constraints

Do not break these without asking.

- **No build step, no npm, no bundler.** Node is not installed on this machine.
  Everything is hand-written ES modules loaded straight from `index.html`.
  Python 3.11 is available and is what the data scripts use.
- **No framework.** No React, no Vue, no jQuery. The one dependency is
  `vendor/globe.gl.min.js`, vendored rather than pulled from a CDN so the app
  works offline.
- **GitHub Pages serves the repo root.** `.nojekyll` must stay, or Pages hides
  `data/` and the app breaks with no obvious error.
- **Keep it quick to log a trip.** This exists because Polarsteps takes too long
  to enter things. Adding a city should stay two or three taps. Weigh any new
  feature against that.
- **Phone first.** Design at 375×812. The sheet, tab bar and safe areas all
  assume a notched iPhone.

## Pushing

There are no GitHub credentials in this environment and `gh` is not installed,
so **you cannot push**. Commit, then give the user the command:

```powershell
git -C "C:\Users\colli\Desktop\Travel App" push -u origin main
```

Pages redeploys on push; the build takes a minute or two and shows up as the
`pages-build-deployment` workflow in the repo's Actions tab.

## The user's real data

The user keeps real trips in `localStorage['atlas.v1']` in whichever browser
they use, **including the dev server tab you are testing in**. They have been
known to add a trip while work is in progress.

Before any test that writes to storage, back it up and restore it afterwards:

```js
sessionStorage.setItem('atlas.realData', localStorage.getItem('atlas.v1'));
// ... test ...
localStorage.setItem('atlas.v1', sessionStorage.getItem('atlas.realData'));
```

Verify the restore, then clear the backup key. Clear test check-offs surgically
rather than resetting the whole store.

## Layout

```
index.html              shell: top bar, globe canvas, bottom sheet, 6 tabs
css/app.css             dark theme, safe-area aware
js/app.js               bootstrap, sheet plumbing, the ACTIONS map, tab router
js/store.js             data model, localStorage, CSV, distance, dates, settings
js/geo.js               city search, country names, flags, state lookup, Nominatim
js/globe.js             everything drawn on the globe
js/views.js             every screen rendered into the bottom sheet
js/routes.js            OSRM driving routes + on-device cache
js/trails.js            lazy trail/peak loader + progress maths
sw.js                   offline support
tools/                  data build scripts (not served; see tools/README.md)
data/cities.txt         1.4 MB TSV: name, region, adm1, cc, lat, lon
data/regions.json       244 countries/territories + 51 US states, simplified
data/country-names.json ISO code -> display name
data/trails.json        trail geometry in sections, the peak list, the parks
assets/world.png        flat base texture
assets/world-relief.jpg same, hillshade baked in (terrain setting)
vendor/globe.gl.min.js  three.js globe renderer
```

`js/views.js` is the biggest file (~830 lines) and holds one function per
screen. Each returns an HTML string; nothing uses a template library.

## How the UI is wired

Every interactive element carries `data-act="name"` plus whatever `data-*` it
needs. `js/app.js` has a single delegated listener and an `ACTIONS` map from
name to handler. **Add a new screen by adding a view function and an ACTIONS
entry — do not attach listeners in view code**, they get wiped on every redraw.

**The store's change hook redraws in place.** `S.subscribe` runs
`paint(); redrawInPlace()`, and that is the only place that can hold the scroll
position: the hook fires *inside* the store call, before the handler that made
the change gets to run, so a handler doing its own `redrawInPlace()` afterwards
only ever captures the zero the hook just set. Ticking off the fortieth peak on
a list used to throw you back to the top for exactly that reason.

So a handler that only changes stored data on the screen you are already on
does nothing else — no `paint()`, no `show()`. Calling `show()` there re-renders
from the top and undoes it. `show()` is for moving to a *different* screen,
where starting at the top is right. Anything that changes what is drawn without
touching the store (`Routes.clearRoutes()`) has no listener and must call
`paint()` and `redrawInPlace()` itself.

## Data model

One `state` object in `js/store.js`, persisted to `localStorage['atlas.v1']`:

- `trips` — id, name, color, currency, notes
- `stops` — id, tripId, seq, city, region, regionCode, countryCode, lat, lon,
  date, mode, notes
- `costs` — per trip, by category
- `settings` — see below
- `hiked` — trail section ids
- `summits` — peak ids
- `parks` — national park ids
- `wishes` — places you mean to go: `{id, name, region, adm1, cc, lat, lon}`
- `lastExport` — `{at, n}`: when the CSV was last written and how much was in
  it. See the backup nag below.

Derived, never stored: `tripStops()` sorts by date then seq, `tripLegs()` pairs
consecutive stops, `uniquePlaces()` dedupes by rounded lat/lon so a city visited
on three trips is one dot, `visitedRegions()` maps stops to region codes.

**"Same place" is `samePlace()`, never a name.** Name and country alone make
the dozen US Springfields one city — which lit the VISITED tag on all of them
once you had been to one, and undercounted cities on the dashboard. Distance
alone is no better: Bristol TN and Bristol VA are **0.14 km** apart and are two
different cities, as are Texarkana TX and TX's neighbour at 2.1 km. So the test
is name + country, then `adm1` if both sides have it, else within
`SAME_PLACE_KM` (25 km). Both halves are needed, because the online lookup
fills `adm1` for the US only, so a place added through Nominatim anywhere else
has none and has to fall back to position — and the two sources never disagree
about a city's coordinates by anything close to 25 km.

`visitedPlaces(stops)` wraps it up: `.has(city)` for the tag, `.size` for a
count of distinct places. `visitedCountries/States/Regions` each hand it their
own stops, so `.cities.size` means places, not names. Only `.size` is ever read
off `cities`, which is why it is no longer a Set.

**Dates drive order.** Adding a stop with an earlier date re-paths the trip
automatically. Undated stops keep their insertion order and sort last.

Add city seeds its date box from `tripSpan(id).end`, the trip's latest dated
stop — a date input opens on whatever it holds, and on *today* when it holds
nothing, which is the wrong month entirely for a trip being written up
afterwards. Same day rather than the next: several cities in one day is the
common case, and the itinerary's arrows exist to order them. A trip with no
dated stops stays empty, so a trip you never date stays undated.

`tripOrder()` is `tripStops()` with each stop paired to the date key it sorted
under. Two stops sharing a key are tied on date and nothing but their manual
position separates them — which is exactly when `moveStop()` can do anything,
and what `canMoveStop()` tells the itinerary's up/down arrows. Moving a stop
past a *different* date would be undone on the next read, so it is refused and
the arrow is drawn disabled rather than looking broken.

Every list of trips goes through `tripsByDate()` — newest first, by start date,
with wholly undated trips at the bottom in creation order.

### CSV

One file, 19 columns, `type` in the first column discriminating the row:
`trip`, `stop`, `cost`, `section`, `summit`, `park`, `wish`. Section, summit
and park rows carry the id in the `stop_id` column; a `wish` borrows the
stop's place columns and is matched on import by `samePlace`, not by id, so
importing the same file twice does not give you the same place to visit
twice. This is the canonical export and round-trips the
entire store, including trail progress. Import supports merge and replace.

Keep CSV as one file. The user asked for a single local file they control.

### Settings

`DEFAULTS` in `js/store.js`:

```js
currency: 'USD', units: 'km', roadRoutes: true,
lineWidth: 1,        // legacy; only seeds lineWidths on an old save
lineWidths: { plane: 1, car: 1, train: 1, boat: 1, other: 1 },  // 0.4 – 2.5
lineDash:   { plane: 1, car: 1, train: 1, boat: 1, other: 1 },  // 0 = solid
arrowSizes: { plane: 1, car: 1, train: 1, boat: 1, other: 1 },  // 0 = no arrow
trailWidth: 1,       // same, for long-distance trails
regionHeight: 0.012, // 0 – 0.04, how far visited regions lift off the globe
pinSize: 1, terrain: false, labels: true, grid: true, trails: false,
allPaths: true       // travel lines while the chip is on All trips
```

`allPaths` is the top bar's lines button (`#btn-paths`), and it is an All-trips
control only — `refreshChip` hides the button when a trip is picked out, and
`render` ignores the setting there, because a single trip with its lines off is
a few bare dots. Every trip at once is the crowded view, and sometimes you want
where you have been without how you got there. The legs still go into
`allLegs`, so the legend and anything counting legs is unaffected: this hides
them, it does not forget them.

**Every way of travelling carries the same three dials**, listed in
`MODE_MAPS` and read through `modeSetting(map, mode)` — or its three named
wrappers `modeWidth`, `modeDash`, `modeArrow`. Never read `settings.lineWidth`,
which exists only so an old save carries its single value across to all five on
first load. All three maps are nested, so anything that copies settings must
clone them (`freshSettings()` walks `MODE_MAPS`), or every caller mutates
`DEFAULTS`. Settings renders them from one `MODE_DIALS` table, so adding a
fourth dial is a row there plus an entry in `MODE_MAPS`.

`lineDash` is a multiple of the mode's own pattern in `MODES`, and `0` draws
solid. It is a dash *length*, so a bigger number means longer dashes and fewer
of them — the slider says "Dash length" rather than density for that reason.
`arrowSizes` scales the direction arrow and `0` draws none; the leg still has
the last word, since an arrow past about half the journey stops reading as a
mark on the line.

`toUnits(km)` and `unitLabel()` handle km/mi. **All user-facing distance must
go through them** — grep for `haversine` before adding a distance display.

Two uses of `haversine` are correct by design and should stay: the pre-save
estimate in `confirmCity` (the leg does not exist yet) and "furthest two apart"
on the dashboard (a great-circle measure, not a travelled distance). Everything
else uses `leg.km`, which is the road distance when routing is on.

## Globe rendering — hard-won lessons

These cost a lot of debugging. Read before touching `js/globe.js`.

- **Path stroke is a width in world units, not pixels.** A line tuned for one
  state is sub-pixel across a continent and simply vanishes. Both trails and
  road routes scale their stroke with camera altitude via `trailScale()` /
  `roadScale()`, quantised into bands by `bandFor()` because changing a stroke
  rebuilds the tube geometry. Do not replace this with a fixed width.
- **Opaque meshes draw before transparent ones.** A dark casing drawn under a
  coloured core will cover it if both are opaque. The casings are fully opaque
  and `lighten()` defaults to alpha `0.98`, which puts the core reliably on top.
  Do not "tidy" that 0.98 to 1.
- **Every line layer gets its own altitude — see `LAYER`.** Coplanar geometry
  does not pick a winner. When the casing and the core shared one altitude the
  casing punched through in patches and a drive read as a row of outlined dots.
  globe.gl offers only one path-altitude accessor for the whole layer, so the
  altitude rides on the point itself: path points are `[lon, lat, alt]` and
  `pathPointAlt` is `p => p[2]`.
- **The casing/core gap has to grow with the camera (`coreGap()`).** Depth
  precision falls off with distance; a gap that separates them cleanly from a
  few hundred miles up is below what the depth buffer resolves once the whole
  planet is on screen, and the beading comes straight back. Past band 1.0 the
  casing is not drawn at all (`casingVisible()`) — at that size it is a pixel
  of outline that only causes trouble.
- **Overlapping lines are staggered by `slot()`.** Two drives down the same
  interstate, or one flight logged on two trips, still fight on a shared shelf.
  The active trip's lines start above every other trip's, so the one you are
  looking at always wins rather than whichever the depth test happened to pick.
- **Thin a fat line's points, but only a little (`MIN_GAP`, 0.22).** A tube
  wider than the spacing between its points bulges at every join. Thinning to
  around a full line width is worse than not thinning: the joins stop
  overlapping and the line beads again.
- **Dashes are a share of the line's own length, except on roads.** The same
  pair of fractions gives the same number of dashes on a short hop and a long
  haul, which is right for an arc drawn as one sweep between two cities. A road
  is the real shape of the drive, so `roadDashFor()` sizes its dash on the
  ground (`ROAD_DASH_KM`) instead — a share would hatch a short leg and stripe
  a long one. The casing takes the core's pattern so every dash keeps its
  outline. Trails and anything else pass no `dash` and stay solid.
- **`arcAltitude` is the arc's APEX, not a shelf.** Both ends default to the
  surface, so an arc handed a high altitude leaps up and comes back down —
  right for a flight, a near-vertical spike on a 70 km arrow barb. `alt0` on
  the datum feeds `arcStartAltitude` / `arcEndAltitude`: a barb sets it equal
  to its apex and lies flat, a leg sets it just clear of the raised fill so it
  does not vanish into the ground at the city it arrives at. The apex must
  still clear the ends, hence the `Math.max`.
- **Arrow barbs are sized against the line, not the map.** An arc's stroke is a
  radius in globe units, so it covers `stroke * ARC_KM` of ground; a barb
  shorter than about three of those is a smudge. A leg too short to hold one
  (Kyoto to Osaka) gets no barb at all.
- **A road's chevron goes partway along the route, not at its end.** At the end
  it lands under the destination's dot, which is bigger than it is. It is taken
  over a tenth of the route (`pointAlong`, 0.48 → 0.58) so the heading is the
  road's rather than one jittery pair of points, sized from `leg.km` passed in
  as `span`, and drawn in the mode's full colour — the lightened core it sits
  on is too close to the barb's usual shade to show up.
- **Paths must sit above the region fill.** Visited regions extrude to
  `regionHeight`; everything in `LAYER` is an offset above that. Change one,
  check the ones above and below it still clear.
- **`pointAltitude` is the city dot's own HEIGHT, not an offset.** globe.gl
  extrudes the cylinder from the surface up to it, so a dot put on a high shelf
  to win the depth test becomes a pillar standing clear of the country fill it
  is meant to sit on — which is exactly what happened when `LAYER.pin` went to
  0.017 to clear the roads. The dot gets the least that clears the fill
  (0.0040) and is the *lowest* rung; the lines go over it, as they always did.
  The whole ladder has to stay low for the same reason, so `SLOT_H` is kept to
  a little over one close-range `coreGap()` rather than anything roomier.
- **There is no bump map.** Several attempts at runtime relief all produced a
  harsh day/night terminator, because globe.gl re-parents its own lights and the
  fix never held. Terrain is a **baked hillshade** swapped in via
  `globeImageUrl`. Do not reintroduce a directional light.
- **Only visited regions become polygons.** Drawing all 295 was most of a
  4,769-draw-call frame at 9 fps. With the baked texture and visited-only
  polygons it runs at 60 fps / ~400 draw calls, and ~620 with trails on.
- **Arcs use explicit `arcAltitude`, not `arcAltitudeAutoScale`** — auto-scaling
  sank short legs beneath the region fill.
- Only walked trail sections get a casing, which halves the tubes on screen.
- **Unwalked trails and unclimbed peaks are grey, not coloured.** Colour means
  "been there" everywhere else on the globe. `UNDONE` is the one shade for both.

When changing anything visual, measure. `window.__globe.renderer().info.render`
gives draw calls and triangles; count frames over ~2.5 s for fps.

## Routing

Car legs follow real roads via the public OSRM demo server, cached on device.
Falls back to the great-circle line when offline or when OSRM fails, and
`leg.onRoad` records which happened. The `roadRoutes` setting turns it off.

Online city lookup falls back to Nominatim when a place is not in `cities.txt`.

Both are public demo endpoints with no SLA. Do not move heavy or automated
traffic onto them.

## Trails

`data/trails.json` is ~340 KB (96 KB gzipped) and is **not** loaded at boot —
`js/trails.js` fetches it the first time the layer is switched on and shares one
in-flight promise. Keep it lazy.

Progress is stored as section ids, never geometry, so routes can be corrected
upstream without losing what the user has walked. Section ids are therefore
stable identifiers: **do not renumber sections** when regenerating a trail, or
you silently move someone's progress to different stretches of trail.

## Peak lists and park lists

They are the same thing — a named set of places you have or have not been to —
and they share one screen (`tickDetail`, driven by the `TICK` table in
`views.js`), one progress function (`Trails.tickProgress`), one row on the
Trails home and one dot-drawing pass on the globe. Only the words and the
subtitle differ. **A third kind of list is a row in `TICK` plus an entry in
`MODE`-style plumbing (store list, toggle, bulk setter, CSV row), not a new
screen.** Two near-copies of that screen would drift apart within a month.

The national parks are one dot each, at the park's main visitor centre rather
than its centroid — the middle of Dry Tortugas is open sea, and the middle of
the Grand Canyon is the bottom of it. `tools/osm/parks.py` picks the dot, keeps
the name it chose in the item's `at` field so a wrong one is visible rather
than silent, and reports which parks fell back to the centre. **7 of 64 did**:
Bryce Canyon, Capitol Reef, Chiricahua, Gates of the Arctic, Glacier Bay, Kobuk
Valley and American Samoa have no usable visitor centre in OSM within their
bounds. Their dot is the middle of the park.

Picking the right visitor centre is most of that script, and every rule in it
was put there by a specific wrong answer — they are listed at the call sites.
A park's bounding box is not the park: it swallows gateway towns, neighbouring
NPS units and whole other settlements, and without the real boundary polygons
(far too big to download for the Alaskan parks) the name, the operator and the
distance are all there is to go on.

Caveats already disclosed to the user, no need to re-raise: OSM-derived mileages
run slightly under the official figures (AT 2,116 mi vs the ATC's 2,197);
section boundaries are ours, not any guidebook's; a trail that weaves over a
state line gets a group per crossing, which is deliberate.

## The chip, and what is "in view"

The chip holds **one** selection: a trip, a year, or neither. `setView()` is
the only thing that sets either, so the mutual exclusion lives in one place.
`visibleTrips()` / `visibleStops()` answer "what is being looked at", and the
globe and the dashboard both go through them — if one of them reported
everything while the other showed a year, the filter would look broken.

A year picks the trips that **touched** it and draws them **whole**. A trip
from 28 December to 4 January belongs to both years and half a trip on the
globe is a puzzle. Measures of *time* are a different question and do get
clipped: `nightsByCountry`'s `from`/`to` exist for exactly that, so "nights
away in 2024" means nights that fell in 2024. Which trips, versus how long.

The Trips tab is deliberately **not** filtered. It is where trips are edited,
and hiding one because of what the chip says would be a trap.

`visitedCountries/States/Regions` take the stops they should count, defaulting
to all of them. Anything new on the dashboard must use the filtered `trips` /
`stops` that `analyse()` builds, not `state.trips` — TRIPS and the spending
comparison were both read straight off `state` and both reported the wrong
number the first time the year filter was switched on.

## Nights, and the wishlist

`nightsByCountry` credits the gap between consecutive dated stops to the
country you were **already** in, so Tokyo → Kyoto → Seoul gives Japan every
night including the four before the flight out. The last stop of a trip counts
nothing: there is no following date, and inventing one means guessing when the
user got home. That is visible rather than hidden — a country you only ever
ended a trip in shows under "Most explored" and not under "Nights away".

Wishlist places are matched with `samePlace()`, the same test as the VISITED
tag, and `addStop` clears a matching wish by itself. The toast says so;
something vanishing unannounced would be worse than not clearing it.

**`addWish` calls `save()`, not `touch()`** — and this is the one place that
breaks the usual rule. Its only button sits on the confirm-a-city screen next
to the date box, and `touch()` would re-render that screen from `carried` and
throw away a date the user had just typed. The handler repaints the globe and
updates the button itself. `removeWish` *does* call `touch()`, because its
screen wants the redraw.

On the globe a wish is a **shape**, not a colour: a faint halo around a bright
pale core. Colour could not carry it — teal and blue are trip colours, and the
peak and park lists have taken purple and green — and every colour out there
already means "been". It is drawn outside the trails block, because a wish is
not a tick list and should not vanish with the trails layer.

The dashboard's **On foot** block shows every list — the three trails, both
peak lists and the parks, six rows — once you have started *anything*. It used
to hide untouched ones, which meant a list could not tell you it existed. With
nothing ticked anywhere the block does not render at all, so a new dashboard
is a record rather than a list of chores.

That block also **fetches `trails.json` itself** when there is progress to
draw, because it is lazy and was otherwise present or absent depending on
whether you had visited the Trails tab first. With nothing ticked it does not
fetch: the block would render empty either way and 100 KB to decide that is
not worth it. `ensureTrails` shares one promise, so this never doubles the
layer's own load, and the redraw checks the Dashboard is still on screen
before replacing it.

## Tapping the globe changes nothing

Every globe hook **reports**; none of them writes. A peak or park dot used to
toggle it done and a trail section used to mark those miles walked, on the one
screen you are always dragging — so brushing past something while turning the
world could log somewhere you had never been. Worse, the point layer hands
peaks and parks through the same `peakRef`, so a park dot went through
`toggleSummit` and bagged a *peak* carrying the park's id: a tick on a list
the user was not even looking at.

`onPeakTap` therefore takes the **list** as well as the item and asks
`Trails.parkLists()` which kind it is — the item cannot say, now that a high
point carries both a height and a state.

A city dot opens the **trip**, not the stop's edit form. Looking is the point.
Ticking things off belongs on the list screens, where what you are ticking has
a name and a checkbox in front of you. Keep it that way: anything new drawn on
the globe gets a read-only tap.

## The backup nag

`localStorage` is the only copy of the user's log. Clearing website data takes
it, and so can iOS reclaiming storage. `exportState()` reports whether a
backup exists, how old it is, and how much has been logged since; the Data
screen says it and `refreshNag()` puts a dot on the Data tab, because nobody
opens the Data screen to find out they should have opened the Data screen. The
dot rides on `paint()`, so adding a city lights it and exporting clears it.

Stale means the log moved on at all, or 90 days passed with no backup. The
stored record is a date and an item count, not a checksum — a count is enough
to notice movement. It stays **out** of the CSV on purpose: a log imported
onto a new phone has no backup of its own yet and should say so.

## Service worker

`sw.js`, cache `atlas-v10`. **Network-first for the app shell, cache-first for
`/data/`, `/vendor/` and `/assets/`.** It was cache-first throughout and served
stale JS and CSS for an entire debugging session. Bump `CACHE` when shipping
changes to cached assets.

The in-app browser pane refuses to register service workers on remote origins,
so offline behaviour can only be verified on localhost or a real phone. Say so
rather than claiming it works.

## Testing

`.claude/launch.json` (gitignored) runs `python -m http.server 8765`. Use the
browser pane at 375×812. `read_page` and `get_page_text` are better than
screenshots for checking text; screenshots are for layout and the globe.

`window.__globe` is exposed for inspection. Importing a module in the console
(`await import('./js/store.js')`) gives direct access to the store.

A recurring console error reading `app.js:88 addEventListener of null` marked
"(from an earlier page load)" is stale and harmless.

## Conventions

- British-ish plain prose in UI copy. No exclamation marks, no emoji in the
  interface beyond country flags.
- Comments explain *why*, especially where something looks wrong but is
  deliberate. Several of the lessons above live as comments at their call site.
- Commit messages: a short subject, then prose explaining the reasoning and any
  trap a future reader would otherwise fall into.
- Attribution: `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.
- Git identity here is the user's `users.noreply` address, deliberately, to keep
  their real email out of a public repo's history. Do not change it.

## Known gaps

- Gibraltar and the Cocos Islands have a city in `cities.txt` but no shape in
  `regions.json`, so visiting them lights nothing.
- Crimea is split out as `UA`, which follows the city data but is a political
  judgement the user did not ask for. Flagged, left as is.
- NH 4,000-footer elevations come from the AMC's published list as written from
  knowledge, not a fetched source. Worth verifying if it ever matters.
- The AT's few miles in West Virginia do not appear as their own state group.
