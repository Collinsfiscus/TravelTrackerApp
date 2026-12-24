// ---------------------------------------------------------------------------
// Atlas — data model, localStorage persistence and CSV import/export.
// Canonical on-device format is a single CSV with a `type` column so the whole
// log round-trips through one file you can keep in iCloud/Drive or edit by hand.
// ---------------------------------------------------------------------------
import * as Routes from './routes.js';

const KEY = 'atlas.v1';

// altBase keeps even a short hop clear of the raised country fill;
// altScale is how much the arc climbs with distance.
export const MODES = {
  plane: { label: 'Flight', color: '#58a6ff', altBase: 0.030, altScale: 0.50, dash: [0.55, 0.22] },
  car:   { label: 'Car',    color: '#f0883e', altBase: 0.020, altScale: 0.06, dash: [0.09, 0.07] },
  train: { label: 'Train',  color: '#3fb950', altBase: 0.022, altScale: 0.05, dash: [0.045, 0.035] },
  boat:  { label: 'Boat',   color: '#a371f7', altBase: 0.026, altScale: 0.12, dash: [0.20, 0.13] },
  other: { label: 'Other',  color: '#8b949e', altBase: 0.028, altScale: 0.18, dash: [0.40, 0.25] }
};
export const MODE_KEYS = Object.keys(MODES);

export const COST_CATEGORIES = ['Airfare', 'Lodging', 'Food & drink', 'Local transport', 'Activities', 'Gear', 'Other'];

// Everything adjustable from the Settings screen, with its default.
export const DEFAULTS = {
  currency: 'USD',
  units: 'km',          // 'km' | 'mi'
  roadRoutes: true,     // follow real roads for car legs
  lineWidth: 1,         // legacy single multiplier; only seeds lineWidths below
  // Three dials per way of travelling, every mode with the same three. All of
  // them are multiples of the look defined in MODES, so 1 is "as designed".
  lineWidths: { plane: 1, car: 1, train: 1, boat: 1, other: 1 },  // 0.4 – 2.5
  lineDash:   { plane: 1, car: 1, train: 1, boat: 1, other: 1 },  // 0 = solid
  arrowSizes: { plane: 1, car: 1, train: 1, boat: 1, other: 1 },  // 0 = none
  trailWidth: 1,        // same, for long-distance trails
  regionHeight: 0.012,  // how far visited countries/states lift off the globe
  pinSize: 1,           // multiplier on city dots
  terrain: false,       // shaded relief on the globe
  labels: true,         // city names on the active trip
  grid: true,           // graticule lines
  trails: false,        // long-distance trails and peak lists on the globe
  // Travel lines while the chip is on All trips. Every trip at once is the
  // one view that gets genuinely crowded, and sometimes you only want to see
  // where you have been rather than how you got there. A single trip always
  // draws its lines -- hiding them there would leave nothing to look at.
  allPaths: true
};

/**
 * The per-mode display dials. Every way of travelling carries the same three,
 * so the Settings screen can lay them out identically and anything reading
 * them can treat them alike.
 */
export const MODE_MAPS = ['lineWidths', 'lineDash', 'arrowSizes'];

export const TRIP_COLORS = ['#4fd1c5', '#f0883e', '#58a6ff', '#f2545b', '#a371f7', '#3fb950', '#ffd166', '#ff8fab', '#7dd3fc', '#c0caf5'];

// --------------------------------------------------------------- state ----
export const state = {
  trips: [],          // {id,name,color,currency,notes}
  stops: [],          // {id,tripId,seq,city,region,adm1,cc,lat,lon,date,mode,notes}
  costs: [],          // {id,tripId,category,amount}
  wishes: [],         // places you mean to go: {id,name,region,adm1,cc,lat,lon}
  activeTripId: null, // null = show everything
  // A year to look at instead of a trip. Mutually exclusive with
  // activeTripId: the chip holds one selection, not two.
  activeYear: null,   // '2024', or null for no year filter
  // When the store was last written out as CSV, and how much was in it then.
  // This is the only copy of the user's log that leaves the device, and
  // nothing reminds them to make one -- see exportState().
  lastExport: null,   // { at: ISO date, n: item count at the time }
  hiked: [],          // ids of trail sections walked, e.g. 'at-014'
  summits: [],        // ids of peaks bagged, e.g. 'nh48-01'
  parks: [],          // ids of national parks visited, e.g. 'np-zion'
  settings: freshSettings()
};

/** A settings object nobody shares with DEFAULTS — lineWidths is nested, and a
 *  shallow spread would hand out the same object for every caller to mutate. */
function freshSettings() {
  const out = { ...DEFAULTS };
  MODE_MAPS.forEach(k => { out[k] = { ...DEFAULTS[k] }; });
  return out;
}

const uid = (p) => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

let onChange = () => {};
export const subscribe = (fn) => { onChange = fn; };

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      trips: state.trips, stops: state.stops, costs: state.costs,
      activeTripId: state.activeTripId, activeYear: state.activeYear, hiked: state.hiked,
      summits: state.summits, parks: state.parks, wishes: state.wishes, settings: state.settings,
      lastExport: state.lastExport
    }));
  } catch (e) { console.warn('save failed', e); }
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    state.trips = d.trips || [];
    state.stops = d.stops || [];
    state.costs = d.costs || [];
    state.activeTripId = d.activeTripId ?? null;
    state.activeYear = d.activeYear ?? null;
    state.hiked = Array.isArray(d.hiked) ? d.hiked : [];
    state.summits = Array.isArray(d.summits) ? d.summits : [];
    state.parks = Array.isArray(d.parks) ? d.parks : [];
    state.wishes = Array.isArray(d.wishes) ? d.wishes : [];
    state.lastExport = d.lastExport || null;
    state.settings = Object.assign(freshSettings(), d.settings || {});
    // Line thickness used to be one number for every mode. Carry that value
    // across as the starting point for all five, so nobody's globe changes
    // weight the first time they open the new build.
    const seed = typeof state.settings.lineWidth === 'number' ? state.settings.lineWidth : 1;
    MODE_MAPS.forEach(k => {
      // lineWidths falls back to the one old number; the rest to their default
      const base = k === 'lineWidths'
        ? Object.fromEntries(MODE_KEYS.map(m => [m, seed]))
        : { ...DEFAULTS[k] };
      const was = (d.settings || {})[k];
      state.settings[k] = Object.assign(base, was && typeof was === 'object' ? was : {});
    });
    // drop a stale active id
    if (state.activeTripId && !state.trips.some(t => t.id === state.activeTripId)) state.activeTripId = null;
    return true;
  } catch (e) { console.warn('load failed', e); return false; }
}

function touch() { save(); onChange(); }

// --------------------------------------------------------------- trips ----
export function addTrip({ name, color, currency, notes } = {}) {
  const used = new Set(state.trips.map(t => t.color));
  const trip = {
    id: uid('t_'),
    name: (name || '').trim() || 'Untitled trip',
    color: color || TRIP_COLORS.find(c => !used.has(c)) || TRIP_COLORS[state.trips.length % TRIP_COLORS.length],
    currency: currency || state.settings.currency,
    notes: notes || ''
  };
  state.trips.push(trip);
  state.activeTripId = trip.id;
  touch();
  return trip;
}

export function updateTrip(id, patch) {
  const t = state.trips.find(x => x.id === id);
  if (t) { Object.assign(t, patch); touch(); }
  return t;
}

export function deleteTrip(id) {
  state.trips = state.trips.filter(t => t.id !== id);
  state.stops = state.stops.filter(s => s.tripId !== id);
  state.costs = state.costs.filter(c => c.tripId !== id);
  if (state.activeTripId === id) state.activeTripId = state.trips.length ? state.trips[0].id : null;
  touch();
}

export const getTrip = (id) => state.trips.find(t => t.id === id) || null;
export const activeTrip = () => getTrip(state.activeTripId);

/**
 * Every trip, most recent first, by the date it started.
 *
 * This is the order every list of trips uses. A trip with no dates on it at
 * all has nothing to sort by, so those sit at the bottom in the order they
 * were created rather than being scattered through the dated ones.
 */
export function tripsByDate() {
  return state.trips
    .map((t, i) => ({ t, i, start: (tripSpan(t.id) || {}).start || '' }))
    .sort((a, b) => {
      if (a.start && b.start) return a.start < b.start ? 1 : a.start > b.start ? -1 : a.i - b.i;
      if (a.start) return -1;
      if (b.start) return 1;
      return a.i - b.i;
    })
    .map(x => x.t);
}

// --------------------------------------------------------------- stops ----
/**
 * A trip's cities in travel order.
 *
 * Dates win. Give a city a date and it sits where that date puts it, so adding
 * Nara on 5 Jan to a Kyoto (1 Jan) -> Osaka (10 Jan) trip drops it in the
 * middle without any reordering by hand. Cities with no date keep their manual
 * position: they inherit the date of the last dated city before them, so they
 * stay attached to that part of the trip.
 */
export function tripStops(tripId) {
  return tripOrder(tripId).map(x => x.s);
}

/**
 * The same order, but each city paired with the date key it sorted under.
 *
 * Two cities with the same key are tied — nothing but their manual position
 * separates them — which is exactly when the up/down arrows can do something.
 */
export function tripOrder(tripId) {
  const list = state.stops.filter(s => s.tripId === tripId).sort((a, b) => a.seq - b.seq);
  if (!list.some(s => s.date)) return list.map((s, i) => ({ s, key: '', i }));

  let carry = '';
  const keyed = list.map((s, i) => {
    if (s.date) carry = s.date;
    return { s, key: s.date || carry, i };
  });
  keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) || a.i - b.i);
  return keyed;
}

/** True once any city on the trip has a date, i.e. dates drive the order. */
export const tripIsDated = (tripId) =>
  state.stops.some(s => s.tripId === tripId && s.date);

/** One entry per distinct place on a trip, in order — what the globe pins. */
/*
 * Is this the same place as somewhere already logged?
 *
 * Name and country are not enough on their own. There are a dozen
 * Springfields in the US, and tagging every one of them VISITED because you
 * have been to one is simply wrong.
 *
 * Nor is distance enough. Bristol TN and Bristol VA are 0.14 km apart and are
 * two different cities; so are Texarkana TX and Texarkana AR, at 2.1 km. Any
 * proximity rule loose enough to be useful merges those. What separates them
 * is adm1, the state or province.
 *
 * But adm1 is not always there: the online lookup only fills it for the US
 * (see usStateCode in geo.js), while cities.txt carries it for much of the
 * world. So a place added online in France has no adm1 and the one in the
 * built-in data does, and comparing them directly would never match.
 *
 * Hence both rules. Same name and country, then: if we know the region for
 * both, it has to agree; if we do not, they have to be close enough on the
 * ground to be the same place. 25 km is far wider than cities.txt and
 * Nominatim ever disagree about where a city is, and -- state-line twins
 * aside, which adm1 has already settled -- far narrower than the gap between
 * two cities that merely share a name.
 */
export const SAME_PLACE_KM = 25;

const placeName = (x) => (x.city ?? x.name ?? '').trim().toLowerCase();
const placeKey = (x) => placeName(x) + '|' + (x.cc || '');

export function samePlace(a, b) {
  if (placeKey(a) !== placeKey(b)) return false;
  if (a.adm1 && b.adm1) return a.adm1 === b.adm1;
  return haversine(a.lat, a.lon, b.lat, b.lon) <= SAME_PLACE_KM;
}

/**
 * Everywhere you have been, for "have I been here?" and for counting places.
 * Bucketed by name and country first, so the test above runs against a
 * handful of candidates rather than every stop.
 */
export function visitedPlaces(stops = state.stops) {
  const buckets = new Map();
  stops.forEach(s => {
    const k = placeKey(s);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(s);
  });
  let count = 0;
  buckets.forEach(list => {
    const seen = [];
    list.forEach(s => { if (!seen.some(r => samePlace(r, s))) seen.push(s); });
    count += seen.length;
  });
  return {
    size: count,
    has: (x) => (buckets.get(placeKey(x)) || []).some(s => samePlace(s, x))
  };
}

export function uniquePlaces(stops) {
  const seen = new Map();
  stops.forEach(s => {
    const key = s.lat.toFixed(3) + ',' + s.lon.toFixed(3);
    const e = seen.get(key);
    if (e) { e.visits++; e.stops.push(s); }
    else seen.set(key, { lat: s.lat, lon: s.lon, city: s.city, stopId: s.id, visits: 1, stops: [s] });
  });
  return [...seen.values()];
}

export function addStop(tripId, city, { mode = 'plane', date = '', notes = '' } = {}) {
  const seq = tripStops(tripId).reduce((m, s) => Math.max(m, s.seq), -1) + 1;
  const stop = {
    id: uid('s_'), tripId, seq,
    city: city.name, region: city.region || '', adm1: city.adm1 || '', cc: city.cc,
    lat: city.lat, lon: city.lon,
    date, mode, notes
  };
  state.stops.push(stop);
  clearWish(stop);
  touch();
  return stop;
}

export function updateStop(id, patch) {
  const s = state.stops.find(x => x.id === id);
  if (s) { Object.assign(s, patch); touch(); }
  return s;
}

export function deleteStop(id) {
  const s = state.stops.find(x => x.id === id);
  state.stops = state.stops.filter(x => x.id !== id);
  if (s) reseq(s.tripId);
  touch();
}

/**
 * Nudge a city one place up or down the itinerary.
 *
 * Dates still win, so this can only swap a city with a neighbour that sorts
 * under the same date — two cities on one day, or any two on an undated trip.
 * Moving past a different date would be undone the moment the list is read
 * again, which looks like a broken button, so it is refused here and the
 * arrow is drawn disabled. Returns true when something actually moved.
 */
export function moveStop(id, dir) {
  const s = state.stops.find(x => x.id === id);
  if (!s) return false;
  const order = tripOrder(s.tripId);
  const i = order.findIndex(x => x.s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length || order[j].key !== order[i].key) return false;
  // Renumber along the displayed order, which for a dated trip is already the
  // date order: seq then means the same thing it did, minus the swap.
  const list = order.map(x => x.s);
  list.splice(j, 0, list.splice(i, 1)[0]);
  list.forEach((st, n) => { st.seq = n; });
  touch();
  return true;
}

/** Whether moveStop(id, dir) would do anything — drives the arrow's state. */
export function canMoveStop(order, i, dir) {
  const j = i + dir;
  return j >= 0 && j < order.length && order[j].key === order[i].key;
}

function reseq(tripId) {
  tripStops(tripId).forEach((s, i) => { s.seq = i; });
}

// --------------------------------------------------------------- costs ----
export function tripCosts(tripId) { return state.costs.filter(c => c.tripId === tripId); }

export function setCosts(tripId, lines) {
  state.costs = state.costs.filter(c => c.tripId !== tripId);
  lines.forEach(l => {
    const amount = Number(l.amount);
    if (!l.category || !isFinite(amount) || amount === 0) return;
    state.costs.push({ id: uid('c_'), tripId, category: l.category, amount });
  });
  touch();
}

export const tripTotal = (tripId) => tripCosts(tripId).reduce((n, c) => n + c.amount, 0);

// ----------------------------------------------------------------- legs ----
// A leg is the journey *into* a stop, so its mode lives on the arriving stop.
export function tripLegs(tripId) {
  const list = tripStops(tripId);
  const legs = [];
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], b = list[i];
    if (a.lat === b.lat && a.lon === b.lon) continue;
    const leg = { tripId, from: a, to: b, mode: b.mode || 'other',
                  directKm: haversine(a.lat, a.lon, b.lat, b.lon) };
    // A drive that followed real roads is longer than the straight line, so
    // use the road distance once we know it.
    const road = state.settings.roadRoutes !== false && leg.mode === 'car' ? Routes.routeFor(leg) : null;
    leg.km = road ? road.km : leg.directKm;
    leg.onRoad = !!road;
    legs.push(leg);
  }
  return legs;
}

export function haversine(la1, lo1, la2, lo2) {
  const R = 6371, r = Math.PI / 180;
  const dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// --------------------------------------------------------- visited info ----
/*
 * All three of these used to count cities with `new Set(name)`, which makes
 * the two Springfields one city. They collect the stops instead and hand them
 * to visitedPlaces(), so a count of cities means distinct places. Only .size
 * is ever read off `cities`, which is why swapping the Set out is safe.
 */
const placeTally = (m) => {
  m.forEach(e => { e.cities = visitedPlaces(e.stops); delete e.stops; });
  return m;
};

export function visitedCountries(stops = state.stops) {
  const m = new Map(); // cc -> {cities, visits:n, trips:Set}
  stops.forEach(s => {
    if (!s.cc) return;
    let e = m.get(s.cc);
    if (!e) m.set(s.cc, e = { stops: [], visits: 0, trips: new Set() });
    e.stops.push(s);
    e.visits++;
    e.trips.add(s.tripId);
  });
  return placeTally(m);
}

/** US states only, keyed by postal code: "TX" -> {cities,visits,trips} */
export function visitedStates(stops = state.stops) {
  const m = new Map();
  stops.forEach(s => {
    if (s.cc !== 'US' || !s.adm1) return;
    let e = m.get(s.adm1);
    if (!e) m.set(s.adm1, e = { stops: [], visits: 0, trips: new Set() });
    e.stops.push(s);
    e.visits++;
    e.trips.add(s.tripId);
  });
  return placeTally(m);
}

/**
 * What the globe fills in: countries, except the US which is filled state by
 * state. Keys are "FR" or "US-TX".
 */
export function visitedRegions(stops = state.stops) {
  const m = new Map();
  stops.forEach(s => {
    if (!s.cc) return;
    const key = s.cc === 'US' && s.adm1 ? 'US-' + s.adm1 : s.cc;
    let e = m.get(key);
    if (!e) m.set(key, e = { stops: [], visits: 0, trips: new Set() });
    e.stops.push(s);
    e.visits++;
    e.trips.add(s.tripId);
  });
  return placeTally(m);
}

// ------------------------------------------------------------- dates ------
const DAY = 86400000;
const asDate = (iso) => new Date(iso + 'T00:00:00');
export const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** First and last dated stop of a trip, or null when nothing is dated. */
export function tripSpan(tripId) {
  const dates = tripStops(tripId).map(s => s.date).filter(Boolean).sort();
  if (!dates.length) return null;
  return { start: dates[0], end: dates[dates.length - 1] };
}

/** Days away on a trip, counting both end days. Undated trips count as 0. */
export function tripDays(tripId) {
  const sp = tripSpan(tripId);
  if (!sp) return 0;
  return Math.round((asDate(sp.end) - asDate(sp.start)) / DAY) + 1;
}

/** How much of a trip falls inside [from, to], in days. */
export function tripDaysWithin(tripId, from, to) {
  const sp = tripSpan(tripId);
  if (!sp) return 0;
  const a = Math.max(asDate(sp.start).getTime(), asDate(from).getTime());
  const b = Math.min(asDate(sp.end).getTime(), asDate(to).getTime());
  return b < a ? 0 : Math.round((b - a) / DAY) + 1;
}

/** Trips with at least one date on them. */
export const datedTrips = () => state.trips.filter(t => tripSpan(t.id));

/** Places you mean to go.
 *
 *  Matched with samePlace, the same test the VISITED tag uses, so wanting to
 *  go to Springfield Illinois does not mark the other eleven Springfields.
 */
export const isWished = (c) => state.wishes.some(w => samePlace(w, c));

export function addWish(city) {
  if (isWished(city)) return null;
  const w = { id: uid('w_'), name: city.name || city.city, region: city.region || '',
              adm1: city.adm1 || '', cc: city.cc, lat: city.lat, lon: city.lon };
  state.wishes.push(w);
  // save() and NOT touch(), deliberately. The only button that calls this
  // sits on the confirm-a-city screen, next to a date box the user may have
  // just typed into, and touch() would re-render that screen from `carried`
  // and throw the date away. The handler repaints the globe itself.
  save();
  return w;
}

export function removeWish(id) {
  state.wishes = state.wishes.filter(w => w.id !== id);
  touch();
}

/** Going somewhere takes it off the list.
 *
 *  Called from addStop, so it does not matter which route added the city --
 *  a wish left sitting under a place you have now been would be a list that
 *  quietly stops meaning anything. The handler says so with a toast, because
 *  something vanishing unannounced is worse than not clearing it at all.
 */
function clearWish(place) {
  const hit = state.wishes.find(w => samePlace(w, place));
  if (hit) state.wishes = state.wishes.filter(w => w !== hit);
  return hit ? hit.name : null;
}

export const yearOf = (d) => (d || '').slice(0, 4);

/** Years that have anything in them, newest first, for the chip's picker. */
export function tripYears() {
  const m = new Map();
  state.stops.forEach(s => {
    const y = yearOf(s.date);
    if (!y) return;
    let e = m.get(y);
    if (!e) m.set(y, e = { year: y, trips: new Set(), stops: 0 });
    e.trips.add(s.tripId);
    e.stops++;
  });
  return [...m.values()].sort((a, b) => (a.year < b.year ? 1 : -1));
}

/** Trips that touched a year -- whole, not clipped.
 *
 *  A trip from 28 December to 4 January belongs to both years and you want to
 *  see all of it in either, because it is one trip and half a trip on the
 *  globe is a puzzle. Measures of TIME are a different question and do get
 *  clipped: "nights away in 2024" should mean nights that fell in 2024, which
 *  is what nightsByCountry's from/to are for. Which trips, versus how long --
 *  the two want different answers and each gets the right one.
 */
export function tripsInYear(year) {
  const ids = new Set(state.stops.filter(s => yearOf(s.date) === year).map(s => s.tripId));
  return state.trips.filter(t => ids.has(t.id));
}

/** The one place that answers "what is being looked at". A trip beats a year
 *  because picking a trip clears the year, and vice versa -- the chip holds
 *  one selection. */
export function visibleTrips() {
  const act = activeTrip();
  if (act) return [act];
  if (state.activeYear) return tripsInYear(state.activeYear);
  return state.trips;
}

export function visibleStops() {
  if (!state.activeTripId && !state.activeYear) return state.stops;
  const ids = new Set(visibleTrips().map(t => t.id));
  return state.stops.filter(s => ids.has(s.tripId));
}

/** The year's bounds, for the things that clip. */
export const yearRange = (y) => (y ? { from: y + '-01-01', to: y + '-12-31' } : {});

/** Picking either one clears the other. */
export function setView({ tripId = null, year = null }) {
  state.activeTripId = tripId || null;
  state.activeYear = tripId ? null : (year || null);
  save();
}

/** Nights spent in each country, keyed by country code.
 *
 *  A stop records where you arrived, not how long you stayed, so the stay is
 *  the gap to the next dated stop on that trip -- those nights belong to the
 *  country you were already in. The last stop of a trip ends it and so counts
 *  nothing: there is no following date to measure against, and inventing one
 *  would mean guessing when the user got home.
 *
 *  Two cities on one day give that day's first city nothing, which is right.
 *  Undated stops are skipped rather than guessed at.
 *
 *  from/to clip each gap rather than dropping it, so a trip running across New
 *  Year is split between the two years instead of landing wholly in one.
 */
export function nightsByCountry({ from = '', to = '', trips = null } = {}) {
  const lo = from ? asDate(from).getTime() : -Infinity;
  const hi = to ? asDate(to).getTime() : Infinity;
  const out = new Map();
  (trips || state.trips).forEach(t => {
    const dated = tripStops(t.id).filter(s => s.date);
    for (let i = 0; i < dated.length - 1; i++) {
      const a = Math.max(asDate(dated[i].date).getTime(), lo);
      const b = Math.min(asDate(dated[i + 1].date).getTime(), hi);
      const n = Math.round((b - a) / DAY);
      if (n > 0) out.set(dated[i].cc, (out.get(dated[i].cc) || 0) + n);
    }
  });
  return out;
}

// -------------------------------------------------------- trails & peaks ----
// Progress is kept as a plain list of ids. The trail geometry lives in
// data/trails.json and is never copied into a save, so a route correction
// upstream does not invalidate what you have already walked.

export const isHiked = (id) => state.hiked.includes(id);
export const isSummited = (id) => state.summits.includes(id);
export const isParkVisited = (id) => state.parks.includes(id);

const flip = (list, id) => {
  const i = list.indexOf(id);
  if (i < 0) list.push(id); else list.splice(i, 1);
  return i < 0;
};

export function toggleSection(id) { const on = flip(state.hiked, id); touch(); return on; }
export function toggleSummit(id)  { const on = flip(state.summits, id); touch(); return on; }
export function togglePark(id)    { const on = flip(state.parks, id); touch(); return on; }

/** Mark or clear a whole run of sections at once, e.g. every section in a state. */
export function setSections(ids, on) {
  const have = new Set(state.hiked);
  ids.forEach(id => { if (on) have.add(id); else have.delete(id); });
  state.hiked = [...have];
  touch();
}

export function setSummits(ids, on) {
  const have = new Set(state.summits);
  ids.forEach(id => { if (on) have.add(id); else have.delete(id); });
  state.summits = [...have];
  touch();
}

export function setParks(ids, on) {
  const have = new Set(state.parks);
  ids.forEach(id => { if (on) have.add(id); else have.delete(id); });
  state.parks = [...have];
  touch();
}

// ------------------------------------------------------------------ CSV ----
const CSV_COLS = ['type', 'trip_id', 'trip_name', 'trip_color', 'trip_currency', 'trip_notes',
  'stop_id', 'seq', 'city', 'region', 'region_code', 'country_code', 'lat', 'lon', 'date', 'mode', 'stop_notes',
  'cost_category', 'cost_amount'];

const esc = (v) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function toCSV() {
  const rows = [CSV_COLS.join(',')];
  const blank = () => Object.fromEntries(CSV_COLS.map(c => [c, '']));
  state.trips.forEach(t => {
    const r = blank();
    Object.assign(r, { type: 'trip', trip_id: t.id, trip_name: t.name, trip_color: t.color, trip_currency: t.currency, trip_notes: t.notes });
    rows.push(CSV_COLS.map(c => esc(r[c])).join(','));
    tripStops(t.id).forEach(s => {
      const x = blank();
      Object.assign(x, { type: 'stop', trip_id: t.id, stop_id: s.id, seq: s.seq, city: s.city, region: s.region,
        region_code: s.adm1 || '', country_code: s.cc, lat: s.lat, lon: s.lon, date: s.date, mode: s.mode, stop_notes: s.notes });
      rows.push(CSV_COLS.map(c => esc(x[c])).join(','));
    });
    tripCosts(t.id).forEach(c => {
      const x = blank();
      Object.assign(x, { type: 'cost', trip_id: t.id, cost_category: c.category, cost_amount: c.amount });
      rows.push(CSV_COLS.map(k => esc(x[k])).join(','));
    });
  });
  // Trail sections, summits and parks hang off no trip, so they go at the end.
  state.hiked.forEach(id => {
    const x = blank();
    Object.assign(x, { type: 'section', stop_id: id });
    rows.push(CSV_COLS.map(c => esc(x[c])).join(','));
  });
  state.summits.forEach(id => {
    const x = blank();
    Object.assign(x, { type: 'summit', stop_id: id });
    rows.push(CSV_COLS.map(c => esc(x[c])).join(','));
  });
  state.parks.forEach(id => {
    const x = blank();
    Object.assign(x, { type: 'park', stop_id: id });
    rows.push(CSV_COLS.map(c => esc(x[c])).join(','));
  });
  // A wish is a place with no trip and no date, so it borrows the stop's
  // place columns rather than earning any of its own.
  state.wishes.forEach(w => {
    const x = blank();
    Object.assign(x, { type: 'wish', stop_id: w.id, city: w.name, region: w.region,
      region_code: w.adm1 || '', country_code: w.cc, lat: w.lat, lon: w.lon });
    rows.push(CSV_COLS.map(c => esc(x[c])).join(','));
  });
  return rows.join('\r\n');
}

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ''));
}

/** @param {'replace'|'merge'} mode */
export function importCSV(text, mode = 'replace') {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('That file looks empty.');
  const head = rows[0].map(h => h.trim().toLowerCase());
  if (!head.includes('type')) throw new Error('Not an Atlas CSV — missing a "type" column.');
  const col = (r, n) => { const i = head.indexOf(n); return i < 0 ? '' : (r[i] ?? '').trim(); };

  const trips = [], stops = [], costs = [], hiked = [], summits = [], parks = [], wishes = [];
  const idMap = new Map();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const type = col(r, 'type').toLowerCase();
    const oldTrip = col(r, 'trip_id');
    if (type === 'trip') {
      const id = mode === 'merge' ? uid('t_') : (oldTrip || uid('t_'));
      idMap.set(oldTrip, id);
      trips.push({
        id,
        name: col(r, 'trip_name') || 'Untitled trip',
        color: col(r, 'trip_color') || TRIP_COLORS[trips.length % TRIP_COLORS.length],
        currency: col(r, 'trip_currency') || 'USD',
        notes: col(r, 'trip_notes')
      });
    } else if (type === 'stop') {
      const lat = parseFloat(col(r, 'lat')), lon = parseFloat(col(r, 'lon'));
      if (!isFinite(lat) || !isFinite(lon)) continue;
      stops.push({
        id: mode === 'merge' ? uid('s_') : (col(r, 'stop_id') || uid('s_')),
        tripId: idMap.get(oldTrip) || oldTrip,
        seq: parseInt(col(r, 'seq'), 10) || 0,
        city: col(r, 'city') || 'Unknown',
        region: col(r, 'region'),
        adm1: col(r, 'region_code').toUpperCase(),
        cc: col(r, 'country_code').toUpperCase(),
        lat, lon,
        date: col(r, 'date'),
        mode: MODE_KEYS.includes(col(r, 'mode')) ? col(r, 'mode') : 'other',
        notes: col(r, 'stop_notes')
      });
    } else if (type === 'section') {
      const id = col(r, 'stop_id'); if (id) hiked.push(id);
    } else if (type === 'summit') {
      const id = col(r, 'stop_id'); if (id) summits.push(id);
    } else if (type === 'park') {
      const id = col(r, 'stop_id'); if (id) parks.push(id);
    } else if (type === 'wish') {
      const lat = parseFloat(col(r, 'lat')), lon = parseFloat(col(r, 'lon'));
      if (!isFinite(lat) || !isFinite(lon)) continue;
      wishes.push({ id: col(r, 'stop_id') || uid('w_'), name: col(r, 'city') || 'Unknown',
                    region: col(r, 'region'), adm1: col(r, 'region_code').toUpperCase(),
                    cc: col(r, 'country_code').toUpperCase(), lat, lon });
    } else if (type === 'cost') {
      const amount = parseFloat(col(r, 'cost_amount'));
      if (!isFinite(amount)) continue;
      costs.push({ id: uid('c_'), tripId: idMap.get(oldTrip) || oldTrip, category: col(r, 'cost_category') || 'Other', amount });
    }
  }

  // keep only rows whose trip actually exists
  const valid = new Set((mode === 'merge' ? trips : trips).map(t => t.id));
  const keptStops = stops.filter(s => valid.has(s.tripId));
  const keptCosts = costs.filter(c => valid.has(c.tripId));

  if (mode === 'merge') {
    state.trips.push(...trips);
    state.stops.push(...keptStops);
    state.costs.push(...keptCosts);
    state.hiked = [...new Set([...state.hiked, ...hiked])];
    state.summits = [...new Set([...state.summits, ...summits])];
    state.parks = [...new Set([...state.parks, ...parks])];
    // samePlace, not the id, or importing the same file twice gives you the
    // same place to visit twice over.
    wishes.forEach(w => { if (!isWished(w)) state.wishes.push(w); });
  } else {
    state.trips = trips; state.stops = keptStops; state.costs = keptCosts;
    state.hiked = [...new Set(hiked)]; state.summits = [...new Set(summits)];
    state.parks = [...new Set(parks)];
    state.wishes = wishes;
  }
  state.trips.forEach(t => reseq(t.id));
  if (!state.trips.some(t => t.id === state.activeTripId)) state.activeTripId = state.trips[0]?.id ?? null;
  touch();
  return { trips: trips.length, stops: keptStops.length, costs: keptCosts.length };
}

/** Change one display setting and persist it. */
/** Everything that would be lost, counted. Not a checksum -- a count is
 *  enough to notice that the log has moved on since the last backup, which
 *  is the only question being asked, and it costs nothing to compute on
 *  every render of the Data screen. */
const itemCount = () =>
  state.trips.length + state.stops.length + state.costs.length +
  state.hiked.length + state.summits.length + state.parks.length;

export function markExported() {
  state.lastExport = { at: isoDay(new Date()), n: itemCount() };   // local day, as everywhere else
  touch();                                   // touch() is save() + notify
}

/** How the backup stands: never made, out of date, or current.
 *
 *  localStorage is the only copy. Clearing website data takes the lot, and so
 *  can iOS when it reclaims storage, so a log kept for years can go without
 *  warning and without anything having gone wrong. The CSV export is the
 *  whole mitigation and it is entirely manual, which is the gap this fills.
 */
export function exportState() {
  const n = itemCount();
  if (!n) return { empty: true, stale: false };
  const le = state.lastExport;
  if (!le) return { never: true, stale: true, n };
  const days = Math.max(0, Math.round(
    (Date.parse(isoDay(new Date())) - Date.parse(le.at)) / 86400000));
  const changed = n - le.n;
  // Out of date if the log has moved on at all, or if a season has passed
  // without a backup even though nothing changed.
  return { at: le.at, days, changed, n, stale: changed !== 0 || days >= 90 };
}

export function setSetting(key, value) {
  state.settings[key] = value;
  touch();
}

export function modeSetting(map, mode) {
  const v = (state.settings[map] || {})[mode];
  return typeof v === 'number' ? v : (DEFAULTS[map][mode] ?? 1);
}

export function setModeSetting(map, mode, v) {
  if (!state.settings[map]) state.settings[map] = { ...DEFAULTS[map] };
  state.settings[map][mode] = v;
  touch();
}

export const modeWidth = (mode) => modeSetting('lineWidths', mode);
/** How often this mode's dash repeats. 0 is a solid line. */
export const modeDash  = (mode) => modeSetting('lineDash', mode);
/** How big this mode's direction arrow is. 0 draws none. */
export const modeArrow = (mode) => modeSetting('arrowSizes', mode);

/** Reset only the look-and-feel settings, leaving currency and units alone. */
export function resetDisplay() {
  ['lineWidth', 'trailWidth', 'regionHeight', 'pinSize', 'terrain', 'labels', 'grid']
    .forEach(k => { state.settings[k] = DEFAULTS[k]; });
  MODE_MAPS.forEach(k => { state.settings[k] = { ...DEFAULTS[k] }; });
  touch();
}

// ----------------------------------------------------------------- units ---
const MI_PER_KM = 0.621371;

/** A distance in the user's chosen unit: { n, unit }. */
export function toUnits(km) {
  return state.settings.units === 'mi'
    ? { n: km * MI_PER_KM, unit: 'mi' }
    : { n: km, unit: 'km' };
}
export const unitLabel = () => (state.settings.units === 'mi' ? 'mi' : 'km');

export function clearAll() {
  state.trips = []; state.stops = []; state.costs = []; state.activeTripId = null;
  touch();
}
