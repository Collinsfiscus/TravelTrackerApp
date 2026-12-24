// ---------------------------------------------------------------------------
// The 3D globe.
//
// Performance note: globe.gl builds a separate mesh per polygon ring, and world
// shapes contain thousands of tiny islands — drawing the whole world as
// polygons cost ~4,700 draw calls a frame. So the blank grey world (land,
// country borders, US state borders) is baked into one texture, and polygons
// are used only for the places you have actually been. That is a couple of
// dozen meshes instead of a couple of thousand.
// ---------------------------------------------------------------------------
import { state, MODES, tripStops, tripLegs, visitedRegions, activeTrip, uniquePlaces,
         visibleTrips, visibleStops,
         isHiked, isSummited, isParkVisited, modeWidth, modeDash, modeArrow } from './store.js';
import * as Routes from './routes.js';
import * as Trails from './trails.js';

const OCEAN = '#0e141f';
// What an unwalked trail and an unclimbed peak are drawn in -- the same dead
// grey the baked texture gives a country nobody has been to.
const UNDONE = '#8b949e';

let globe = null;
let regions = [];              // every country / US state shape
let byKey = new Map();         // "FR" | "US-TX"  ->  feature
let hooks = {};
let spinning = false;
let lastPolySig = null;        // so we only rebuild polygons when they change

export function initGlobe(el, geojson, h = {}) {
  hooks = h;
  regions = geojson.features;
  byKey = new Map(regions.map(f => [regionKey(f.properties), f]));

  globe = Globe({ animateIn: true, rendererConfig: { antialias: true, powerPreference: 'high-performance' } })(el)
    .backgroundColor('rgba(0,0,0,0)')
    .globeImageUrl('assets/world.png')
    .showAtmosphere(true)
    .atmosphereColor('#3a6ea5')
    .atmosphereAltitude(0.17)
    .showGraticules(true)  // toggled from settings

    // --- visited countries and states ------------------------------------
    .polygonsData([])
    .polygonAltitude(() => regionH())
    .polygonCapColor(d => d.__cap)
    .polygonSideColor(d => d.__side)
    .polygonStrokeColor(d => d.__line)
    .polygonsTransitionDuration(350)
    .onPolygonClick(d => hooks.onRegion && hooks.onRegion(d.properties))

    // --- city pins -------------------------------------------------------
    .pointsData([])
    .pointLat('lat').pointLng('lng')
    .pointColor('color')
    .pointAltitude(d => d.alt)
    .pointRadius(d => d.radius)
    .pointsMerge(false)
    .pointsTransitionDuration(300)
    .onPointClick(d => {
      if (d.wishRef) { if (hooks.onWish) hooks.onWish(d.wishRef); }
      else if (d.peakRef) { if (hooks.onPeak) hooks.onPeak(d.peakRef, d.listRef); }
      else if (hooks.onStop) hooks.onStop(d.stopId);
    })

    // --- travel legs -----------------------------------------------------
    .arcsData([])
    .arcColor('colors')
    // arcAltitude is the APEX of the arc, not a shelf to lay it on. Both ends
    // default to the surface, so an arc given a high altitude leaps up and
    // comes back down -- fine for a flight, a near-vertical spike on a 70 km
    // arrow barb. alt0 sets both ends; a barb sets it equal to its apex and so
    // lies flat, and a leg sets it just clear of the raised country fill so it
    // does not disappear into the ground at the city it arrives at.
    .arcAltitude(d => d.alt)
    .arcStartAltitude(d => d.alt0 || 0)
    .arcEndAltitude(d => d.alt0 || 0)
    .arcStroke(d => d.stroke)
    .arcDashLength(d => d.dash[0])
    .arcDashGap(d => d.dash[1])
    .arcDashAnimateTime(0)
    .arcsTransitionDuration(0)
    .onArcClick(d => hooks.onLeg && hooks.onLeg(d.legRef))

    // --- real road routes for car legs -----------------------------------
    .pathsData([])
    .pathPoints('pts')
    .pathPointLat(p => p[1])
    .pathPointLng(p => p[0])
    .pathColor('color')
    .pathStroke(d => d.stroke)
    // Roads carry a dash too, so the car setting means something on the line
    // you actually see. Trails and anything else pass no dash and stay solid.
    .pathDashLength(d => (d.dash ? d.dash[0] : 1))
    .pathDashGap(d => (d.dash ? d.dash[1] : 0))
    .pathDashAnimateTime(0)
    // Altitude rides on the point itself as a third number, [lon, lat, alt].
    // globe.gl only offers one altitude accessor for the whole layer, and the
    // casing, the core, a road and a trail all need to sit at their own height
    // or they fight for depth — see LAYER below.
    .pathPointAlt(p => p[2])
    .pathTransitionDuration(0)
    .onPathClick(d => {
      if (d.secRef) { if (hooks.onSection) hooks.onSection(d.secRef, d.trailRef); }
      else if (hooks.onLeg) hooks.onLeg(d.legRef);
    })

    // --- labels ----------------------------------------------------------
    .labelsData([])
    .labelLat('lat').labelLng('lng')
    .labelText('text')
    .labelSize(0.42)
    .labelDotRadius(0)
    .labelColor('color')
    .labelResolution(2)
    .labelAltitude(0.03)   // re-set from settings on every render

    // --- arrival pulse ---------------------------------------------------
    .ringsData([])
    .ringLat('lat').ringLng('lng')
    .ringColor(d => (t => `rgba(${d.rgb},${1 - t})`))
    .ringMaxRadius(3.2)
    .ringPropagationSpeed(1.6)
    .ringRepeatPeriod(1100);

  const mat = globe.globeMaterial();
  mat.color.set('#ffffff');     // let the texture supply the colour
  mat.shininess = 0;

  // The texture is already flat-shaded, so light it evenly instead of letting
  // a directional light plunge half the planet into darkness.
  try {
    globe.lights().forEach(l => { l.intensity = l.isAmbientLight ? 2.6 : 0.25; });
  } catch (e) { /* older globe.gl — default lights are fine */ }

  // A phone at devicePixelRatio 3 would render 9x the pixels for no visible
  // gain. Cap it.
  globe.onZoom(pov => {
    const b = bandFor(pov.altitude);
    if (b !== altBand) {
      altBand = b;
      render();
    }
  });

  const r = globe.renderer();
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

  const c = globe.controls();
  c.autoRotateSpeed = 0.32;
  c.enableDamping = true;
  c.dampingFactor = 0.12;
  c.minDistance = 130;
  c.maxDistance = 650;
  c.rotateSpeed = 0.75;

  globe.pointOfView({ lat: 22, lng: 6, altitude: 2.45 }, 0);
  window.__globe = globe;       // handy for poking at the scene from the console
  resize();
  window.addEventListener('resize', resize);
  return globe;
}

/** Lift of the visited-country fill, from settings. */
const regionH = () => {
  const v = state.settings.regionHeight;
  return typeof v === 'number' ? v : 0.012;
};

/*
 * Terrain relief is a second, pre-shaded base texture rather than a bump map.
 * A bump map only shows up under a directional light, and any light strong
 * enough to rake the relief also carves a day/night terminator across the
 * globe. Baking a hillshade in means the lighting stays flat and even, the
 * relief reads from every angle, and it costs no extra draw calls.
 */
let lastTerrain = null, lastGrid = null;

/*
 * A path's stroke is a width in world units, so a tube that reads nicely over
 * one state is a sub-pixel thread when you pull back to the whole east coast.
 * Trails run thousands of miles, so their stroke tracks the camera instead --
 * quantised into a few bands, because changing it rebuilds every tube.
 */
let altBand = 1.2;
const bandFor = (alt) =>
  alt < 0.12 ? 0.12 : alt < 0.25 ? 0.25 : alt < 0.5 ? 0.5 :
  alt < 1.0 ? 1.0 : alt < 2.0 ? 2.0 : 3.2;
const trailScale = () => Math.max(0.6, Math.min(10, altBand * 7));
// Road routes get the same treatment, a little heavier: a drive across three
// states is just as invisible at a fixed width as a trail is.
const roadScale = () => Math.max(0.6, Math.min(9, altBand * 7));

/*
 * How tall each kind of line floats above the visited-country fill.
 *
 * Everything the globe draws on the ground used to share one altitude, and
 * coplanar geometry does not pick a winner: the dark casing punched through
 * its own coloured core in patches, which is what turned a drive into a row
 * of outlined dots. Each layer now gets its own shelf, in drawing order, and
 * the gaps are wide enough that no two of them ever meet.
 *
 * Change one of these and check the ones above and below it still clear.
 */
const LAYER = {
  // A city dot is first, and lowest, for a reason. pointAltitude is the dot's
  // own HEIGHT, not an offset -- globe.gl extrudes the cylinder from the
  // surface up to it -- so a dot put on a high shelf to win the depth test
  // becomes a pillar standing clear of the country fill it is supposed to sit
  // on. It gets just enough to clear the fill and nothing more, and the lines
  // go above it, which is where they were before any of this.
  pin:        0.0040,
  trailFaint: 0.0045,   // a trail you have not walked
  trailCase:  0.0052,   // dark casing under a walked section; core sits a
                        //   coreGap() above it, not on a fixed shelf
  roadCase:   0.0080,
  leg:        0.0150,   // where a straight leg's two ENDS sit; its apex is
                        //   the mode's own altBase, which is much higher
  barb:       0.0012    // added on top of whatever the leg sits at
};

/*
 * How far the coloured core floats over its own dark casing.
 *
 * This cannot be a constant. Depth precision falls away with distance, and a
 * gap that separates the two cleanly from a few hundred miles up is below
 * what the depth buffer can resolve once the whole planet is on screen — at
 * which point the casing starts punching through again and the line beads.
 * So the gap grows with the camera.
 */
const coreGap = () => 0.0007 * (1 + altBand);

/*
 * Pulled back far enough and the casing is a pixel of outline on a line three
 * pixels wide: it adds nothing, and it is the thing most likely to fight. So
 * past this band it is simply not drawn, which also halves the tubes on the
 * busiest view.
 */
const casingVisible = () => altBand <= 1.0;

/*
 * Two lines on top of each other still fight, even on the same shelf — two
 * drives down the same interstate, or the same flight logged on two trips.
 * Each leg is nudged onto its own sub-shelf by its position in the draw, and
 * the trip you are looking at starts above every trip you are not, so the
 * active line is always the one on top rather than whichever won the toss.
 */
// Keep the stagger tight: every slot is headroom the whole ladder has to
// carry, and the ladder has to stay low enough that a city dot still reads as
// sitting on the ground. SLOT_H is a little over one coreGap() at close range,
// which is the least that separates two tubes reliably.
const SLOTS = 4, SLOT_H = 0.0006;
const slot = (n, dim) => (dim ? 0 : SLOTS * SLOT_H) + (n % SLOTS) * SLOT_H;

/*
 * A fat line over a dense polyline bulges at every vertex: the round join at
 * each point is as wide as the line, so a hundred points three miles apart
 * under a line twenty miles wide reads as a string of beads. Dropping points
 * that are closer together than the line is wide costs no visible shape and
 * leaves a clean stroke.
 *
 * Only a fraction of the width, though. Thin to about the line width and the
 * round joins stop overlapping, which beads the line all over again -- the
 * very thing this is here to stop.
 *
 * The stroke is a screen-space width, so its footprint on the ground grows
 * with the camera; strokeDeg converts, calibrated by eye at altitude 0.9.
 */
const strokeDeg = (stroke) => stroke * 0.057 * (1 + altBand);

/*
 * A dash pattern is a pair of fractions of the line's own length, so the same
 * numbers give the same number of dashes on a short hop and a long haul. Each
 * mode's pattern in MODES is the look at 100%; the setting stretches it, and
 * zero means draw it solid.
 *
 * A road is different. It is drawn as the real shape of the drive, not as one
 * sweep between two cities, so its dash is sized on the ground instead: the
 * same share of the line would hatch a hundred-mile hop and stripe a
 * thousand-mile one, and the two would not look like the same kind of travel.
 */
const ROAD_DASH_KM = 26;        // dash on the ground at 100%
const SOLID = [1, 0];

function dashFor(base, mult) {
  if (!(mult > 0)) return SOLID;
  const len = Math.min(1, base[0] * mult);
  return [len, base[1] * mult];
}

function roadDashFor(km, mult) {
  if (!(mult > 0)) return SOLID;
  const len = Math.min(0.4, ROAD_DASH_KM * mult / Math.max(km, 1));
  return [len, len * 0.62];
}
const MIN_GAP = 0.22;   // drop a point within this fraction of a line width

function thinPts(pts, minDeg, alt) {
  const at = (p) => [p[0], p[1], alt];
  if (pts.length < 3 || minDeg <= 0) return pts.map(at);
  const out = [at(pts[0])];
  let last = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const dx = (pts[i][0] - last[0]) * Math.cos(pts[i][1] * Math.PI / 180);
    const dy = pts[i][1] - last[1];
    if (Math.hypot(dx, dy) >= minDeg) { out.push(at(pts[i])); last = pts[i]; }
  }
  out.push(at(pts[pts.length - 1]));
  return out;
}

/** Push the look-and-feel settings into the renderer. */
export function applyDisplay() {
  if (!globe) return;
  const st = state.settings;
  const terrain = !!st.terrain;
  if (terrain !== lastTerrain) {
    lastTerrain = terrain;
    globe.globeImageUrl(terrain ? 'assets/world-relief.jpg' : 'assets/world.png');
  }
  const grid = st.grid !== false;
  if (grid !== lastGrid) { lastGrid = grid; globe.showGraticules(grid); }

  // Path altitudes are baked into the points by render(), which re-runs on
  // every settings change, so there is nothing to push here but the fill.
  globe.polygonAltitude(() => regionH());
}

export const regionKey = (p) => p.adm1 ? p.iso + '-' + p.adm1 : p.iso;

/** Every US state/DC we have a shape for, alphabetical — the dashboard grid. */
export const usStates = () => regions
  .filter(f => f.properties.iso === 'US' && f.properties.adm1)
  .map(f => ({ code: f.properties.adm1, name: f.properties.name }))
  .sort((a, b) => a.code.localeCompare(b.code));
export const regionName = (key) => {
  const f = byKey.get(key);
  return f ? f.properties.name : key;
};

/** The point a given fraction of the way along a [lon,lat] polyline. */
function pointAlong(pts, frac) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = (pts[i][0] - pts[i - 1][0]) * Math.cos(pts[i][1] * D2R);
    const d = Math.hypot(dx, pts[i][1] - pts[i - 1][1]);
    seg.push(d); total += d;
  }
  let want = total * frac, acc = 0;
  for (let i = 0; i < seg.length; i++) {
    if (acc + seg[i] >= want) {
      const t = seg[i] ? (want - acc) / seg[i] : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
              pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
    }
    acc += seg[i];
  }
  return pts[pts.length - 1];
}

function resize() {
  if (!globe) return;
  globe.width(window.innerWidth).height(window.innerHeight);
}

// ------------------------------------------------- arrowhead geometry -----
const R2D = 180 / Math.PI, D2R = Math.PI / 180, EARTH_KM = 6371;
// An arc's stroke is a tube radius in globe units, where the globe is 100
// across its radius -- so one unit of stroke is this many kilometres of ground.
const ARC_KM = EARTH_KM / 100;

/** Compass bearing you'd set off on, going from a to b. */
function bearing(aLat, aLon, bLat, bLon) {
  const p1 = aLat * D2R, p2 = bLat * D2R, dl = (bLon - aLon) * D2R;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) * R2D + 360) % 360;
}

/** Where you end up setting off from (lat,lon) on `brng` for `km`. */
function project(lat, lon, brng, km) {
  const d = km / EARTH_KM, p1 = lat * D2R, l1 = lon * D2R, b = brng * D2R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1),
                             Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 * R2D, ((l2 * R2D + 540) % 360) - 180];
}

/**
 * Two short barbs at the destination, forming a V that points the way you
 * travelled. Drawn as ordinary arcs, so there is nothing to animate.
 */
function arrowBarbs(fromLat, fromLon, toLat, toLon, colour, stroke, alt, span, size = 1) {
  if (!(size > 0)) return [];                            // arrows off for this mode
  const back = bearing(toLat, toLon, fromLat, fromLon);   // points back down the leg
  // `span` is how long the journey is, for sizing. It is normally just the
  // distance between the two points given, but a road's chevron is drawn
  // between two points a short way apart on the route, so the caller passes
  // the length of the whole drive instead.
  const gap = span || 2 * Math.asin(Math.min(1, Math.sqrt(
    Math.sin((toLat - fromLat) * D2R / 2) ** 2 +
    Math.cos(fromLat * D2R) * Math.cos(toLat * D2R) * Math.sin((toLon - fromLon) * D2R / 2) ** 2))) * EARTH_KM;
  // A barb is a direction marker, not a feature of the journey. The old one
  // ran to 500 km, which at any zoom that fits a trip on screen is a wedge
  // bigger than most countries; this is about a third of that.
  //
  // The floor is not a flat number of kilometres but a multiple of how thick
  // the line is. An arc's stroke is a radius in globe units, so it covers
  // stroke * 63.7 km of ground: a barb shorter than about three times that
  // disappears into its own round end cap and the V reads as a blob.
  //
  // And a leg can be too short to carry one at all. Kyoto to Osaka is 40 km,
  // narrower than the line drawing it is thick, so any barb that fitted would
  // be a smudge over the city dot. Those legs get no arrow; where they are
  // going is not in doubt.
  const thick = stroke * ARC_KM;
  if (gap < thick * 3.2) return [];
  // The size dial scales what the leg would otherwise get, then the leg has
  // the last word: an arrow longer than about half the journey stops reading
  // as a mark on the line and starts reading as the line.
  const want = Math.max(thick * 2.8, Math.min(170, gap * 0.045)) * size;
  const len = Math.min(gap * 0.45, want);
  return [back - 30, back + 30].map(b => {
    const [la, lo] = project(toLat, toLon, b, len);
    // apex and both ends on the same shelf, so the barb lies flat
    return { startLat: la, startLng: lo, endLat: toLat, endLng: toLon,
             colors: [colour, colour], alt, alt0: alt, stroke: stroke * 0.72,
             dash: SOLID, isBarb: true };
  });
}

// ------------------------------------------------------------------ paint --
const hex2rgb = (h) => {
  const v = h.replace('#', '');
  const n = parseInt(v.length === 3 ? v.split('').map(x => x + x).join('') : v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (hex, a) => { const [r, g, b] = hex2rgb(hex); return `rgba(${r},${g},${b},${a})`; };
/** Mix a colour towards white, so a line stays readable on top of a filled country. */
// Note the default alpha of 0.98, not 1. Three.js draws opaque meshes before
// transparent ones, so a hair of transparency on the coloured core guarantees
// it lands on top of its own opaque casing instead of fighting it for depth.
const lighten = (hex, k, a = 0.98) => {
  const [r, g, b] = hex2rgb(hex);
  const m = (c) => Math.round(c + (255 - c) * k);
  return `rgba(${m(r)},${m(g)},${m(b)},${a})`;
};

export function render({ pulseAt = null } = {}) {
  if (!globe) return;
  applyDisplay();

  const st = state.settings;
  const PS = typeof st.pinSize === 'number' ? st.pinSize : 1;      // dot size
  const TW = typeof st.trailWidth === 'number' ? st.trailWidth : 1;
  const baseAlt = regionH();
  const act = activeTrip();
  // A year filter narrows what the globe is about, so the regions it fills in
  // narrow with it -- otherwise 2024 would light up every country ever
  // visited and the filter would look broken.
  const shown = visibleTrips();
  const visited = visitedRegions(visibleStops());   // key -> {cities:Set, trips:Set}

  // which colour does each visited region get?
  const colourOf = new Map();
  shown.forEach(t => {
    tripStops(t.id).forEach(s => {
      const key = s.cc === 'US' && s.adm1 ? 'US-' + s.adm1 : s.cc;
      if (!key) return;
      if (act && act.id === t.id) colourOf.set(key, t.color);
      else if (!colourOf.has(key)) colourOf.set(key, t.color);
    });
  });

  const maxCities = Math.max(1, ...[...visited.values()].map(v => v.cities.size));
  const polys = [];
  const sig = [];

  visited.forEach((info, key) => {
    const f = byKey.get(key);
    if (!f) return;                       // no shape for it (tiny island states)
    const colour = colourOf.get(key) || '#4fd1c5';
    const onActive = act ? info.trips.has(act.id) : true;
    const depth = 0.26 + 0.32 * (info.cities.size / maxCities);
    f.__cap  = rgba(colour, onActive ? depth : 0.17);
    f.__side = rgba(colour, onActive ? 0.22 : 0.08);
    f.__line = rgba(colour, onActive ? 0.85 : 0.4);
    polys.push(f);
    sig.push(key + f.__cap);
  });

  // only hand globe.gl new polygons when something actually changed
  const nextSig = sig.sort().join('|');
  if (nextSig !== lastPolySig) {
    lastPolySig = nextSig;
    globe.polygonsData(polys);
  }

  // --- pins, legs, labels ------------------------------------------------
  const arcs = [], labels = [], paths = [];
  const trips = shown;

  // One dot per place, not one per visit: a city you passed through twice, or
  // that appears on two trips, is still one spot on the globe.
  const places = new Map();
  trips.forEach(t => {
    const dim = act && act.id !== t.id;
    uniquePlaces(tripStops(t.id)).forEach(pl => {
      const key = pl.lat.toFixed(3) + ',' + pl.lon.toFixed(3);
      const e = places.get(key);
      if (e) {
        e.visits += pl.visits;
        if (!dim && e.dim) { e.dim = false; e.color = t.color; e.stopId = pl.stopId; }
      } else {
        places.set(key, { lat: pl.lat, lon: pl.lon, city: pl.city, stopId: pl.stopId,
                          visits: pl.visits, color: t.color, dim });
      }
    });
  });

  const pts = [...places.values()].map(p => ({
    lat: p.lat, lng: p.lon,
    color: p.dim ? rgba(p.color, 0.3) : p.color,
    alt: baseAlt + LAYER.pin,
    radius: Math.min(0.4, 0.22 + 0.05 * (p.visits - 1)) * PS,
    stopId: p.stopId
  }));

  const showLabels = st.labels !== false;

  if (act && showLabels) {
    [...places.values()].forEach(p => {
      if (!p.dim) labels.push({ lat: p.lat, lng: p.lon, text: p.city, color: rgba(p.color, 0.92) });
    });
  }

  // --- legs --------------------------------------------------------------
  const allLegs = [];
  let n = 0;                 // running count, so each leg lands on its own shelf
  // Lines off is an All-trips thing only: with one trip picked out they are
  // the point of the screen. allLegs still fills, so the legend and anything
  // else counting legs is unchanged -- this hides them, it does not forget
  // them.
  const drawPaths = act || state.settings.allPaths !== false;
  trips.forEach(t => {
    const dim = act && act.id !== t.id;
    tripLegs(t.id).forEach(leg => {
      allLegs.push(leg);
      if (!drawPaths) return;
      const m = MODES[leg.mode] || MODES.other;
      const W = modeWidth(leg.mode);                   // this mode's thickness
      const dash = dashFor(m.dash, modeDash(leg.mode));
      const stroke = (dim ? 0.22 : 0.4) * W;
      const tip = dim ? rgba(m.color, 0.3) : lighten(m.color, 0.35);
      const lift = slot(n++, dim);
      const road = state.settings.roadRoutes !== false && leg.mode === 'car' ? Routes.routeFor(leg) : null;

      if (road) {
        // follow the actual roads instead of cutting across country
        // dark casing under a bright core, so the road reads over a filled state
        const RS = roadScale() * W;
        const caseW = (dim ? 0.38 : 0.62) * RS;
        const coreW = (dim ? 0.20 : 0.38) * RS;
        const min = strokeDeg(caseW) * MIN_GAP;
        const caseAlt = baseAlt + LAYER.roadCase + lift;
        const coreAlt = caseAlt + coreGap();
        // The casing takes the same pattern as the core, so the two stay in
        // step and every dash keeps its outline.
        const rd = roadDashFor(road.km || leg.km, modeDash(leg.mode));
        if (casingVisible()) {
          paths.push({ pts: thinPts(road.pts, min, caseAlt),
                       color: dim ? 'rgba(8,11,17,0.4)' : 'rgb(8,11,17)',
                       stroke: caseW, dash: rd, legRef: leg });
        }
        paths.push({ pts: thinPts(road.pts, min, coreAlt),
                     color: dim ? rgba(m.color, 0.5) : lighten(m.color, 0.3),
                     stroke: coreW, dash: rd, legRef: leg });
        // A road's chevron goes partway along the drive, not at the end of it.
        // At the end it lands on the city dot, which is bigger than it is, and
        // the arrow simply disappears -- and a direction mark along the route
        // is how a road is signed on a map anyway. Taken over a tenth of the
        // route so the heading is the road's, not one jittery pair of points,
        // and drawn in the mode's full colour because the lightened core it
        // sits on is too close to the barb's usual shade to show up.
        const a = pointAlong(road.pts, 0.48), c = pointAlong(road.pts, 0.58);
        arcs.push(...arrowBarbs(a[1], a[0], c[1], c[0],
                                dim ? rgba(m.color, 0.45) : m.color,
                                stroke, coreAlt + LAYER.barb, leg.km, modeArrow(leg.mode)));
      } else {
        const frac = Math.min(1, leg.km / 20015);        // 1 = halfway round the world
        const endAlt = baseAlt + LAYER.leg + lift;
        arcs.push({
          startLat: leg.from.lat, startLng: leg.from.lon,
          endLat: leg.to.lat, endLng: leg.to.lon,
          colors: [rgba(m.color, dim ? 0.12 : 0.45), tip],
          // the apex must clear the ends, or the arc bows into the globe
          alt: Math.max(m.altBase, endAlt) + m.altScale * frac,
          alt0: endAlt,
          stroke, dash, legRef: leg
        });
        arcs.push(...arrowBarbs(leg.from.lat, leg.from.lon, leg.to.lat, leg.to.lon, tip, stroke,
                                endAlt + LAYER.barb, 0, modeArrow(leg.mode)));
      }
    });
  });

  // Trails and peak lists ride on the same layers as the trips.
  // A section you have not walked, or a summit you have not stood on, is drawn
  // in the same dead grey an unvisited country gets. Colour means "been there"
  // everywhere else on this globe, and a trail should not be the exception —
  // the route is still there to aim at, it just isn't yours yet.
  if (st.trails) {
    Trails.trails().forEach(t => {
      t.sections.forEach(sec => {
        const done = isHiked(sec.id);
        // A trail is thousands of miles long but only a few feet wide, so the
        // stroke is set for legibility at continental zoom, not to scale.
        const TS = trailScale() * TW;
        // Only a walked section gets a casing. The rest are faint by design and
        // do not need to pop, and it halves the number of tubes on screen.
        if (done) {
          const caseW = 0.6 * TS;
          const caseAlt = baseAlt + LAYER.trailCase;
          if (casingVisible()) {
            paths.push({ pts: thinPts(sec.pts, strokeDeg(caseW) * MIN_GAP, caseAlt),
                         color: 'rgb(8,11,17)', stroke: caseW, secRef: sec, trailRef: t });
          }
          paths.push({ pts: thinPts(sec.pts, strokeDeg(0.4 * TS) * MIN_GAP, caseAlt + coreGap()),
                       color: lighten(t.color, 0.35), stroke: 0.4 * TS, secRef: sec, trailRef: t });
        } else {
          paths.push({ pts: thinPts(sec.pts, strokeDeg(0.25 * TS) * MIN_GAP, baseAlt + LAYER.trailFaint),
                       color: rgba(UNDONE, 0.34), stroke: 0.25 * TS, secRef: sec, trailRef: t });
        }
      });
    });
    // Peaks and parks are both a dot per item, grey until you have been.
    const tickDots = (lists, isDone) => lists.forEach(pl => {
      pl.items.forEach(it => {
        const done = isDone(it.id);
        pts.push({ lat: it.lat, lng: it.lon,
                   color: done ? lighten(pl.color, 0.25) : rgba(UNDONE, 0.5),
                   alt: baseAlt + LAYER.pin,
                   radius: (done ? 0.13 : 0.09) * PS, peakRef: it, listRef: pl });
      });
    });
    tickDots(Trails.peakLists(), isSummited);
    tickDots(Trails.parkLists(), isParkVisited);
  }

  // Wishlist: somewhere you mean to go, drawn as a faint halo around a pale
  // core. Colour alone could not carry this -- teal and blue are both trip
  // colours and the peak and park lists have taken purple and green -- so the
  // marker is a SHAPE no other dot on the globe has. Pale rather than
  // coloured, because every colour out here already means "been".
  //
  // Outside the trails block on purpose: a wish is not a tick list and should
  // not disappear with the trails layer.
  state.wishes.forEach(w => {
    pts.push({ lat: w.lat, lng: w.lon, color: 'rgba(230,237,243,0.30)',
               alt: baseAlt + LAYER.pin, radius: 0.34 * PS, wishRef: w });
    pts.push({ lat: w.lat, lng: w.lon, color: 'rgba(255,255,255,0.95)',
               alt: baseAlt + LAYER.pin, radius: 0.10 * PS, wishRef: w });
  });

  globe.labelAltitude(baseAlt + 0.021);
  globe.pointsData(pts).arcsData(arcs).labelsData(labels).pathsData(paths);

  if (state.settings.roadRoutes !== false) Routes.ensureRoutes(allLegs);

  if (pulseAt) {
    const t = activeTrip();
    globe.ringsData([{ lat: pulseAt.lat, lng: pulseAt.lon, rgb: hex2rgb(t ? t.color : '#4fd1c5').join(',') }]);
    setTimeout(() => globe && globe.ringsData([]), 3400);
  }
}

// ----------------------------------------------------------------- camera --
export function flyTo(lat, lon, altitude = 1.5, ms = 900) {
  globe && globe.pointOfView({ lat, lng: lon, altitude }, ms);
}

export function fitTo(stops, ms = 1000) {
  if (!globe || !stops.length) return;
  if (stops.length === 1) return flyTo(stops[0].lat, stops[0].lon, 1.1, ms);

  // average direction on the sphere, so trips crossing the date line behave
  let x = 0, y = 0, z = 0;
  const r = Math.PI / 180;
  stops.forEach(s => {
    const la = s.lat * r, lo = s.lon * r;
    x += Math.cos(la) * Math.cos(lo); y += Math.cos(la) * Math.sin(lo); z += Math.sin(la);
  });
  x /= stops.length; y /= stops.length; z /= stops.length;
  const lon = Math.atan2(y, x) / r;
  const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / r;

  let maxDeg = 0;
  stops.forEach(s => {
    const d = 2 * Math.asin(Math.min(1, Math.sqrt(
      Math.sin((s.lat - lat) * r / 2) ** 2 +
      Math.cos(lat * r) * Math.cos(s.lat * r) * Math.sin((s.lon - lon) * r / 2) ** 2))) / r;
    if (d > maxDeg) maxDeg = d;
  });
  const altitude = Math.max(0.42, Math.min(3.0, maxDeg / 26));
  globe.pointOfView({ lat, lng: lon, altitude }, ms);
}

export function setSpin(on) {
  spinning = on;
  if (globe) globe.controls().autoRotate = on;
  return spinning;
}
export const isSpinning = () => spinning;
