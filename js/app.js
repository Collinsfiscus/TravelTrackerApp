// ---------------------------------------------------------------------------
// Atlas — bootstrap, sheet plumbing and all the click handling.
// ---------------------------------------------------------------------------
import * as S from './store.js';
import { state } from './store.js';
import * as G from './geo.js';
import * as Gl from './globe.js';
import * as Routes from './routes.js';
import * as Trails from './trails.js';
import * as V from './views.js';
import { h } from './views.js';

const $ = (s) => document.querySelector(s);
const body = document.body;

// ------------------------------------------------------------------ sheet --
let viewActions = {};     // handlers registered by the current view
let pending = {};         // scratch data for the current view
let choices = [];         // current city search results
let choiceTrip = null;
let backFn = null;
let currentRender = null; // lets us redraw the open view after a data change

const sheetEl = $('#sheet'), bodyEl = $('#sheet-body'), titleEl = $('#sheet-title'), backEl = $('#sheet-back');

function openSheet(title, html, opts = {}) {
  viewActions = {};
  titleEl.textContent = title;
  bodyEl.innerHTML = html;
  bodyEl.scrollTop = 0;
  backFn = opts.back || null;
  backEl.hidden = !backFn;
  body.classList.add('sheet-open');
}

function closeSheet() {
  body.classList.remove('sheet-open');
  viewActions = {}; pending = {}; backFn = null; currentRender = null;
  backEl.hidden = true;
  setTab('globe');
}

const sheetApi = {
  open: (t, html, o) => openSheet(t, html, o),
  close: closeSheet,
  setPending: (o) => { pending = Object.assign({}, pending, o); },
  setChoices: (list, tripId) => { choices = list; choiceTrip = tripId; },
  onAct: (name, fn) => { viewActions[name] = fn; },
  toast
};
V.wire(sheetApi);

// show a view and remember how to redraw it
function show(fn, ...args) {
  currentRender = () => fn(...args);
  fn(...args);
}
function redraw() { if (body.classList.contains('sheet-open') && currentRender) currentRender(); }

/** Redraw the sheet but keep the scroll position -- ticking off the 40th
 *  section of Virginia should not fling you back to Georgia. */
function redrawInPlace() {
  const y = bodyEl ? bodyEl.scrollTop : 0;
  redraw();
  if (bodyEl) bodyEl.scrollTop = y;
}

// ------------------------------------------------------------------ toast --
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ------------------------------------------------------------- confirm ----
// Our own dialog rather than window.confirm, which looks like a browser
// warning once the app is installed to the home screen.
const askEl = $('#ask'), askMsg = $('#ask-msg'), askYes = $('#ask-yes'), askNo = $('#ask-no');
let askResolve = null;

function ask(message, yesLabel = 'Delete') {
  const info = yesLabel === 'OK';          // an alert, not a yes/no question
  askMsg.innerHTML = message;
  askYes.textContent = yesLabel;
  askYes.className = info ? 'btn' : 'btn danger';
  askNo.parentElement.hidden = info;
  askEl.classList.add('show');
  return new Promise(res => { askResolve = res; });
}
function settle(v) {
  askEl.classList.remove('show');
  const r = askResolve; askResolve = null;
  if (r) r(v);
}
askYes.addEventListener('click', () => settle(true));
askNo.addEventListener('click', () => settle(false));
askEl.addEventListener('click', e => { if (e.target === askEl) settle(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && askResolve) settle(false); });

// ------------------------------------------------------------------- tabs --
function setTab(view) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === view));
}

document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  const v = btn.dataset.view;
  setTab(v);
  if (v === 'globe') return closeSheet();
  if (v === 'trips') show(V.tripsList);
  if (v === 'costs') show(V.costsHome);
  if (v === 'trails') show(V.trailsHome);
  if (v === 'stats') show(V.stats);
  if (v === 'data')  show(V.dataHome);
}));

$('#sheet-close').addEventListener('click', closeSheet);
$('#scrim').addEventListener('click', closeSheet);
$('#sheet-back').addEventListener('click', () => backFn && backFn());
// On "All trips" there is no trip to add a city to, and the first thing you
// want from that view is a new trip. So the button follows the chip.
$('#fab').addEventListener('click', () => show(S.activeTrip() ? V.addCity : V.newTrip));
$('#trip-chip').addEventListener('click', () => { setTab('trips'); show(V.tripPicker); });
$('#btn-settings').addEventListener('click', () => { setTab('data'); show(V.settingsHome); });

$('#btn-spin').addEventListener('click', (e) => {
  const on = Gl.setSpin(!Gl.isSpinning());
  e.currentTarget.classList.toggle('on', on);
});

// Travel lines on or off, and only while the chip is on All trips -- see
// refreshChip, which is what shows and hides this button.
$('#btn-paths').addEventListener('click', () => {
  S.setSetting('allPaths', S.state.settings.allPaths === false);
});

$('#btn-focus').addEventListener('click', () => {
  const t = S.activeTrip();
  const stops = t ? S.tripStops(t.id) : state.stops;
  if (!stops.length) return toast('Nothing to show yet — add a city first.');
  Gl.fitTo(stops);
});

// ------------------------------------------------------------ chip + paint --
function refreshChip() {
  const t = S.activeTrip();
  const y = state.activeYear;
  $('#trip-chip-name').textContent = t ? t.name : (y || 'All trips');
  $('#trip-chip-dot').style.background = t ? t.color : 'var(--accent)';
  $('#trip-chip-dot').style.boxShadow = `0 0 0 3px ${(t ? t.color : '#4fd1c5')}2e`;
  $('#fab-label').textContent = t ? 'Add city' : 'Add trip';
  $('#fab').setAttribute('aria-label', t ? 'Add a city' : 'Add a trip');
  // The lines button belongs to All trips. One trip on its own is never the
  // crowded case, and turning its lines off would leave bare dots.
  const paths = $('#btn-paths'), on = state.settings.allPaths !== false;
  paths.hidden = !!t;
  paths.classList.toggle('on', on);
  paths.setAttribute('aria-pressed', String(on));
  paths.title = on ? 'Hide travel lines' : 'Show travel lines';
}

function refreshLegend() {
  const used = new Set(state.trips.flatMap(t => S.tripLegs(t.id)).map(l => l.mode));
  $('#legend').innerHTML = [...used].map(m =>
    `<div class="row"><i style="background:${S.MODES[m].color}"></i>${S.MODES[m].label}</div>`).join('');
}

/** A dot on the Data tab when the backup is behind.
 *
 *  The Data screen says it properly, but nobody opens Data to find out they
 *  should have opened Data. This is the part that actually reaches you. It
 *  rides on paint(), so adding a city lights it and exporting clears it. */
function refreshNag() {
  const tab = $('#tabbar .tab[data-view="data"]');
  if (!tab) return;
  const stale = S.exportState().stale;
  const dot = tab.querySelector('.nag');
  if (stale && !dot) {
    const el = document.createElement('span');
    el.className = 'nag';
    el.setAttribute('aria-hidden', 'true');
    tab.appendChild(el);
    tab.title = 'Backup is out of date';
  } else if (!stale && dot) {
    dot.remove();
    tab.removeAttribute('title');
  }
}

function paint(opts) {
  Gl.render(opts);
  refreshChip();
  refreshLegend();
  refreshNag();
}

// A data change redraws the open screen *in place*. Ticking off the fortieth
// peak on a list, or the fortieth section of Virginia, must not throw you back
// to the top -- and this is the only place that can hold the position, because
// the hook runs inside the store call, before the handler that made it gets
// to do anything. Moving to a different screen goes through show(), which
// starts at the top as it should.
S.subscribe(() => { paint(); redrawInPlace(); });

// ------------------------------------------------------------- the actions --
const ACTIONS = {
  // ---- trips
  'pick-trip': (b) => {
    S.setView({ tripId: b.dataset.id });     // also clears any year
    paint();
    const t = S.activeTrip();
    if (t) { const st = S.tripStops(t.id); if (st.length) Gl.fitTo(st); show(V.tripDetail, t.id); }
    else { Gl.flyTo(22, 6, 2.45); closeSheet(); }
  },
  'pick-trip-inline': () => show(V.tripPicker),
  'open-wishlist': () => show(V.wishlist),
  'add-wish': (b) => {
    const city = pending.city;
    if (!city) return;
    const w = S.addWish(city);
    toast(w ? `${city.name} saved for later` : `${city.name} is already on your wishlist`);
    // addWish does not notify (it would re-render this screen and clear the
    // date box), so the globe and this button are updated by hand.
    b.textContent = 'Already on your wishlist';
    paint();
  },
  'drop-wish': (b) => S.removeWish(b.dataset.id),
  'pick-year': (b) => {
    S.setView({ year: b.dataset.year });
    paint();
    const st = S.visibleStops();
    if (st.length) Gl.fitTo(st); else Gl.flyTo(22, 6, 2.45);
    closeSheet();
  },
  'new-trip': () => show(V.newTrip),
  'open-trip': (b) => show(V.tripDetail, b.dataset.id),
  'edit-trip': (b) => show(V.editTrip, b.dataset.id),
  'focus-trip': (b) => { state.activeTripId = b.dataset.id; S.save(); paint(); Gl.fitTo(S.tripStops(b.dataset.id)); closeSheet(); },

  'set-color': (b) => {
    document.querySelectorAll('#trip-colors .sw').forEach(x => x.setAttribute('aria-pressed', x === b));
    pending.color = b.dataset.color;
  },

  'create-trip': (b) => {
    const name = $('#trip-name').value;
    const t = S.addTrip({ name, color: pending.color, notes: $('#trip-notes').value });
    toast(`“${t.name}” created`);
    if (b.dataset.then === 'add-city') show(V.addCity, t.id);
    else show(V.tripDetail, t.id);
  },

  'save-trip': (b) => {
    S.updateTrip(b.dataset.id, { name: $('#trip-name').value.trim() || 'Untitled trip', color: pending.color, notes: $('#trip-notes').value });
    toast('Saved');
    show(V.tripDetail, b.dataset.id);
  },

  'delete-trip': async (b) => {
    const t = S.getTrip(b.dataset.id);
    const n = S.tripStops(t.id).length;
    if (!await ask(`Delete <b>${h(t.name)}</b> and its ${n} ${n === 1 ? 'city' : 'cities'}? This cannot be undone.`, 'Delete trip')) return;
    S.deleteTrip(b.dataset.id);
    toast('Trip deleted');
    show(V.tripsList);
  },

  // ---- cities
  'add-city-to': (b) => show(V.addCity, b.dataset.id),

  'choose-city': (b) => {
    const c = choices[+b.dataset.i];
    if (!c) return;
    if (c.online) G.rememberPlace(c);
    show(V.confirmCity, c, choiceTrip);
  },

  'set-mode': (b) => {
    document.querySelectorAll('#mode-pick .mode').forEach(x => x.setAttribute('aria-pressed', x === b));
    pending.mode = b.dataset.mode;
  },

  'save-stop': () => saveStop(false),
  'save-stop-more': () => saveStop(true),

  'edit-stop': (b) => show(V.editStop, b.dataset.id),

  'save-stop-edit': (b) => {
    S.updateStop(b.dataset.id, {
      mode: pending.mode || 'other',
      date: $('#stop-date').value,
      notes: $('#stop-notes').value
    });
    const s = state.stops.find(x => x.id === b.dataset.id);
    toast('Saved');
    show(V.tripDetail, s.tripId);
  },

  'focus-stop': (b) => {
    const s = state.stops.find(x => x.id === b.dataset.id);
    Gl.flyTo(s.lat, s.lon, 0.85);
    closeSheet();
  },

  'delete-stop': async (b) => {
    const s = state.stops.find(x => x.id === b.dataset.id);
    if (!await ask(`Remove <b>${h(s.city)}</b> from this trip?`, 'Remove')) return;
    const tripId = s.tripId;
    S.deleteStop(b.dataset.id);
    toast('Removed');
    show(V.tripDetail, tripId);
  },

  'move-stop': (b) => S.moveStop(b.dataset.id, +b.dataset.dir),

  // ---- costs
  'open-costs': (b) => show(V.costEditor, b.dataset.id),
  'save-costs': (b) => {
    const lines = [...document.querySelectorAll('.cost-line')].map(l => ({
      category: l.querySelector('.c-cat').value.trim(),
      amount: l.querySelector('.c-amt').value
    }));
    S.setCosts(b.dataset.id, lines);
    toast('Costs saved');
    show(V.tripDetail, b.dataset.id);
  },

  // ---- data
  'export-csv': () => {
    if (!state.trips.length) return toast('Nothing to export yet.');
    const csv = S.toCSV();
    const name = `atlas-travel-${V.today()}.csv`;
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    S.markExported();          // stops the Data tab nagging until this moves on
    toast('Exported ' + name);
  },

  'import-csv': () => $('#file-input').click(),

  'do-import': async (b) => {
    try {
      const r = S.importCSV(pending.csv, b.dataset.mode);
      toast(`Imported ${r.trips} trips, ${r.stops} cities`);
      paint();
      if (state.stops.length) Gl.fitTo(state.stops);
      show(V.tripsList);
    } catch (e) {
      await ask('Import failed: ' + h(e.message), 'OK');
      show(V.dataHome);
    }
  },

  'open-settings': () => show(V.settingsHome),
  'open-trails': () => show(V.trailsHome),
  'open-trail': (b) => show(() => V.trailDetail(b.dataset.slug)),
  'open-peaks': (b) => show(() => V.peaksDetail(b.dataset.slug)),
  'open-parks': (b) => show(() => V.parksDetail(b.dataset.slug)),

  // Everything below only changes stored data on the screen you are already
  // on. The store's change hook repaints the globe and redraws the sheet
  // where you left it, so none of these calls show() -- that would start the
  // list at the top again, which is the whole thing we are avoiding.
  'show-trails': () => {
    S.setSetting('trails', true);
    Trails.ensureTrails(() => paint());
    toast('Trails shown on the globe');
  },

  'toggle-section': (b) => S.toggleSection(b.dataset.id),
  'toggle-summit':  (b) => S.toggleSummit(b.dataset.id),
  'toggle-park':    (b) => S.togglePark(b.dataset.id),

  'bulk-sections': (b) =>
    S.setSections(b.dataset.ids.split(' ').filter(Boolean), b.dataset.on === '1'),

  'bulk-summits': (b) =>
    S.setSummits(b.dataset.ids.split(' ').filter(Boolean), b.dataset.on === '1'),
  'bulk-parks': (b) =>
    S.setParks(b.dataset.ids.split(' ').filter(Boolean), b.dataset.on === '1'),

  'set-toggle': (b) => {
    const key = b.dataset.key;
    const now = state.settings[key] === false ? true : !state.settings[key];
    S.setSetting(key, now);
    if (key === 'roadRoutes') toast(now ? 'Car legs will follow roads' : 'Car legs draw straight');
    if (key === 'trails' && now) Trails.ensureTrails(() => paint());
  },

  'set-units': (b) => {
    S.setSetting('units', b.dataset.v);
    toast(b.dataset.v === 'mi' ? 'Showing miles' : 'Showing kilometres');
  },

  'reset-display': () => {
    S.resetDisplay();
    toast('Globe reset to defaults');
  },

  // Clearing the route cache is not a change to the store, so nothing is
  // listening -- this one has to repaint and redraw for itself.
  'clear-routes': () => {
    Routes.clearRoutes();
    toast('Cached routes cleared');
    paint();
    redrawInPlace();
  },

  'clear-all': async () => {
    if (!await ask('Erase <b>every trip, city and cost</b> on this device? Export a CSV first if you want a copy.', 'Erase everything')) return;
    S.clearAll();
    toast('Everything erased');
    show(V.dataHome);
  }
};

function saveStop(another) {
  const { city, tripId } = pending;
  if (!city) return;
  const mode = pending.mode || V.getLastMode();
  V.setLastMode(mode);
  // addStop takes it off the wishlist by itself, so ask before, not after
  const wished = S.isWished(city);
  S.addStop(tripId, city, { mode, date: $('#stop-date')?.value || '' });
  toast(wished ? `${city.name} added \u2014 off the wishlist` : `${city.name} added`);
  paint({ pulseAt: { lat: city.lat, lon: city.lon } });
  Gl.flyTo(city.lat, city.lon, 1.0);
  if (another) show(V.addCity, tripId);
  else { currentRender = null; closeSheet(); }
}

// one delegated listener for the whole sheet
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  const fn = viewActions[act] || ACTIONS[act];
  if (!fn) return;
  e.preventDefault();
  fn(b, e);
});

// Enter in the trip-name field creates the trip
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'trip-name') {
    const btn = document.querySelector('[data-act="create-trip"], [data-act="save-trip"]');
    if (btn) { e.preventDefault(); btn.click(); }
  }
});

// ---- file picker
$('#file-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const text = await f.text();
  e.target.value = '';
  show(V.importChoice, text);
});

// --------------------------------------------------------- sheet dragging --
(() => {
  const grab = $('#sheet-grab');
  let y0 = 0, dy = 0, dragging = false;
  const start = (y) => { y0 = y; dy = 0; dragging = true; sheetEl.classList.add('dragging'); };
  const move = (y) => {
    if (!dragging) return;
    dy = Math.max(0, y - y0);
    sheetEl.style.transform = `translateY(${dy}px)`;
  };
  const end = () => {
    if (!dragging) return;
    dragging = false;
    sheetEl.classList.remove('dragging');
    sheetEl.style.transform = '';
    if (dy > 90) closeSheet();
  };
  grab.addEventListener('touchstart', e => start(e.touches[0].clientY), { passive: true });
  grab.addEventListener('touchmove', e => move(e.touches[0].clientY), { passive: true });
  grab.addEventListener('touchend', end);
  grab.addEventListener('mousedown', e => {
    start(e.clientY);
    const mm = ev => move(ev.clientY);
    const mu = () => { end(); window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
  });
})();

// -------------------------------------------------------------- the globe --
function onRegionTap(props) {
  const key = props.adm1 ? props.iso + '-' + props.adm1 : props.iso;
  const info = S.visitedRegions().get(key);
  if (!info) return;
  const n = info.cities.size;
  toast(`${props.name} · ${n} ${n === 1 ? 'city' : 'cities'}`);
}

// Tapping the globe never changes anything.
//
// It used to. A peak or a park dot toggled it done, and a trail section
// marked those miles walked, which meant brushing the globe while turning it
// could log somewhere you had never been -- and the globe is the one screen
// you are always dragging. Worse, the point layer hands peaks and parks over
// through the same `peakRef`, so a park dot went through toggleSummit and
// quietly bagged a PEAK with the park's id: a tick on a list the user was not
// even looking at.
//
// So these report and go no further. Ticking something off is deliberate, and
// it belongs on the list screens, where the thing you are ticking has a name
// and a checkbox in front of you.

function onStopTap(stopId) {
  const s = state.stops.find(x => x.id === stopId);
  if (!s) return;
  // the trip, not the stop's edit form: looking is the point here
  setTab('trips');
  show(V.tripDetail, s.tripId);
}

function onSectionTap(sec, trail) {
  const where = trail ? trail.name.replace(/ Trail$/, '') + ' \u00b7 ' : '';
  toast(`${where}mile ${sec.from}\u2013${sec.to} \u00b7 ${S.isHiked(sec.id) ? 'walked' : 'not walked'}`);
}

/** Peaks and parks arrive here through the same hook, so the list says which
 *  it is -- the item cannot, now that a high point carries both a height and
 *  a state. */
function onPeakTap(item, list) {
  const isPark = list && Trails.parkLists().some(l => l.slug === list.slug);
  if (isPark) {
    const where = item.state ? ' \u00b7 ' + item.state : '';
    return toast(`${item.name}${where} \u00b7 ${S.isParkVisited(item.id) ? 'visited' : 'not yet'}`);
  }
  const how = item.ft ? ' \u00b7 ' + item.ft.toLocaleString() + ' ft' : '';
  toast(`${item.name}${how} \u00b7 ${S.isSummited(item.id) ? 'climbed' : 'not yet'}`);
}

function onWishTap(w) {
  toast(`${w.name} \u00b7 on your wishlist`);
}

function onLegTap(leg) {
  toast(`${leg.from.city} → ${leg.to.city} · ${S.MODES[leg.mode].label} · ${V.dist(leg.km)}${leg.onRoad ? ' by road' : ''}`);
}

// US cities logged before state codes existed have no state on them, so they
// would never light a state up. Fill them in once, quietly.
function backfillStates() {
  let fixed = 0;
  state.stops.forEach(s => {
    if (s.cc !== 'US' || s.adm1) return;
    const code = G.lookupState(s.city, s.region);
    if (code) { s.adm1 = code; fixed++; }
  });
  if (fixed) S.save();
  return fixed;
}

// ------------------------------------------------------------------- boot --
(async function boot() {
  const msg = $('#boot-msg');
  try {
    msg.textContent = 'Loading the world…';
    const [geojson] = await Promise.all([
      fetch('data/regions.json').then(r => {
        if (!r.ok) throw new Error('regions.json ' + r.status);
        return r.json();
      }),
      G.loadGeo()
    ]);

    msg.textContent = 'Building the globe…';
    Gl.initGlobe($('#globe'), geojson, {
      onRegion: onRegionTap, onStop: onStopTap, onLeg: onLegTap,
      onSection: onSectionTap, onPeak: onPeakTap, onWish: onWishTap
    });

    S.load();
    backfillStates();
    // road routes arrive asynchronously; repaint as each one lands
    Routes.initRoutes(() => paint());
  if (state.settings.trails) Trails.ensureTrails(() => paint());
    paint();
    if (state.stops.length) {
      const t = S.activeTrip();
      Gl.fitTo(t ? S.tripStops(t.id) : state.stops, 0);
    }

    $('#boot').classList.add('gone');
    setTimeout(() => $('#boot').remove(), 500);

    if (!state.trips.length) {
      setTimeout(() => { setTab('trips'); show(V.tripsList); }, 700);
    }
  } catch (err) {
    console.error(err);
    msg.innerHTML = `<b style="color:#f2545b">Couldn’t start</b><br><span style="font-size:12px">${h(err.message)}</span>
      <br><br><span style="font-size:12px;opacity:.7">Serve this folder over http:// — opening index.html from the file system blocks the data files.</span>`;
    document.querySelector('.spinner')?.remove();
  }
})();

// service worker: makes it work offline once installed
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
