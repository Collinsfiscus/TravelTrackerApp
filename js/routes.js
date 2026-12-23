// ---------------------------------------------------------------------------
// Real driving routes for car legs.
//
// Straight lines across a map are fine for a flight, but a drive from Denver to
// Chicago didn't go over Nebraska in a straight line — it followed I-80. This
// asks a public OSRM routing server for the actual road geometry, simplifies
// it, and caches it on the device so each leg is only ever fetched once.
//
// It is the second and last network call the app makes, it only ever sends two
// coordinate pairs, and it can be switched off in the Data tab.
// ---------------------------------------------------------------------------

const CACHE_KEY = 'atlas.routes';
const ENDPOINT = 'https://router.project-osrm.org/route/v1/driving/';
const MAX_POINTS = 160;         // plenty of shape, small enough to store
const GAP_MS = 1200;            // be polite to a free public server
const MAX_KM = 6000;            // beyond this it isn't a drive worth routing

let cache = {};
let queue = [];
let running = false;
let notify = () => {};

export function initRoutes(onResolved) {
  notify = onResolved || (() => {});
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; }
  catch { cache = {}; }
}

export const legKey = (leg) =>
  `${leg.from.lat.toFixed(3)},${leg.from.lon.toFixed(3)}>${leg.to.lat.toFixed(3)},${leg.to.lon.toFixed(3)}`;

/**
 * The cached road route for a leg, or null.
 * Returns { pts: [[lon,lat],…], km } — `pts` is null when routing failed, so
 * we remember the failure and don't hammer the server on every repaint.
 */
export function routeFor(leg) {
  const hit = cache[legKey(leg)];
  return hit && hit.pts ? hit : null;
}

export const isPending = (leg) => !(legKey(leg) in cache);

/** Ask for any car legs we don't have yet. Safe to call on every render. */
export function ensureRoutes(legs) {
  legs.forEach(leg => {
    if (leg.mode !== 'car') return;
    if (leg.km > MAX_KM) return;
    const key = legKey(leg);
    if (key in cache) return;
    if (queue.some(q => q.key === key)) return;
    queue.push({ key, leg });
  });
  if (queue.length) drain();
}

async function drain() {
  if (running) return;
  running = true;
  while (queue.length) {
    const { key, leg } = queue.shift();
    try {
      const pts = await fetchRoute(leg);
      cache[key] = pts;
    } catch (e) {
      // Remember only hard failures. A dropped connection shouldn't be cached
      // as "this leg has no road route" forever.
      if (e.permanent) cache[key] = { pts: null };
    }
    persist();
    notify();
    if (queue.length) await new Promise(r => setTimeout(r, GAP_MS));
  }
  running = false;
}

async function fetchRoute(leg) {
  const url = `${ENDPOINT}${leg.from.lon},${leg.from.lat};${leg.to.lon},${leg.to.lat}` +
              `?overview=full&geometries=geojson&alternatives=false&steps=false`;
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (e) {
    throw Object.assign(new Error('offline'), { permanent: false });
  }
  if (res.status === 429 || res.status >= 500) {
    throw Object.assign(new Error('busy'), { permanent: false });
  }
  if (!res.ok) throw Object.assign(new Error('http ' + res.status), { permanent: true });

  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes || !data.routes.length) {
    throw Object.assign(new Error(data.code || 'no route'), { permanent: true });
  }
  const r = data.routes[0];
  const coords = simplify(r.geometry.coordinates, MAX_POINTS)
    .map(([lon, lat]) => [+lon.toFixed(4), +lat.toFixed(4)]);
  return { pts: coords, km: Math.round(r.distance / 100) / 10 };
}

function persist() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); }
  catch { /* storage full — routes still work for this session */ }
}

/** Douglas-Peucker, loosened until the line fits inside `limit` points. */
function simplify(pts, limit) {
  if (pts.length <= limit) return pts;
  let tol = 0.001, out = pts;
  for (let i = 0; i < 12 && out.length > limit; i++) {
    out = dp(pts, tol);
    tol *= 1.8;
  }
  return out.length > limit ? decimate(out, limit) : out;
}

function dp(points, tol) {
  if (points.length < 3) return points;
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    const [ax, ay] = points[a], [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay, den = Math.hypot(dx, dy);
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const d = den === 0 ? Math.hypot(px - ax, py - ay)
                          : Math.abs(dy * px - dx * py + bx * ay - by * ax) / den;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = true; stack.push([a, bi], [bi, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

function decimate(pts, limit) {
  const step = pts.length / limit;
  const out = [];
  for (let i = 0; i < limit - 1; i++) out.push(pts[Math.floor(i * step)]);
  out.push(pts[pts.length - 1]);
  return out;
}

export function clearRoutes() {
  cache = {};
  queue = [];
  try { localStorage.removeItem(CACHE_KEY); } catch {}
  notify();
}

export const routeCount = () => Object.values(cache).filter(v => v && v.pts).length;
