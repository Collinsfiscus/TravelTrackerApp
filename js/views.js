// ---------------------------------------------------------------------------
// Every screen that appears in the bottom sheet.
// ---------------------------------------------------------------------------
import * as S from './store.js';
import { MODES, MODE_KEYS, COST_CATEGORIES, TRIP_COLORS, state } from './store.js';
import * as G from './geo.js';
import * as Globe from './globe.js';
import * as Routes from './routes.js';
import * as Trails from './trails.js';

export const h = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MODE_ICON = {
  plane: '<svg viewBox="0 0 24 24"><path d="M21 15l-9-4V5a1.5 1.5 0 0 0-3 0v6l-9 4v2l9-2.5V19l-2.5 1.5V22l4-1 4 1v-1.5L12 19v-4.5L21 17z"/></svg>',
  car:   '<svg viewBox="0 0 24 24"><path d="M5 17h14M4 17v-4l2-5h12l2 5v4M4 17v2h3v-2M17 17v2h3v-2"/><circle cx="8" cy="13.5" r="1"/><circle cx="16" cy="13.5" r="1"/></svg>',
  train: '<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 10h12M9 20l-2 2M15 20l2 2M8 16.5h.01M16 16.5h.01"/></svg>',
  boat:  '<svg viewBox="0 0 24 24"><path d="M3 18s1.5 2 4.5 2 4.5-2 4.5-2 1.5 2 4.5 2 4.5-2 4.5-2M5 15l1-5h12l1 5M12 10V4M12 4l5 2"/></svg>',
  other: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/></svg>'
};
export const modeIcon = (m) => MODE_ICON[m] || MODE_ICON.other;

// All distances are held in km and converted on the way out, so switching
// units never touches the stored data.
const fmtNum = (n) => n >= 1000 ? Math.round(n).toLocaleString() : n.toFixed(0);
/** Bare number in the chosen unit, for when the unit is written separately. */
const fmtKm = (km) => fmtNum(S.toUnits(km).n);
/** Number plus unit, e.g. "1,284 mi". */
const dist = (km) => { const u = S.toUnits(km); return fmtNum(u.n) + ' ' + u.unit; };
const unit = () => S.unitLabel();
const money = (n) => (state.settings.currency === 'USD' ? '$' : state.settings.currency + ' ') +
  Math.round(n).toLocaleString();
const fmtDate = (d) => {
  if (!d) return '';
  const dt = new Date(d + 'T00:00:00');
  return isNaN(dt) ? d : dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
const today = () => new Date().toISOString().slice(0, 10);

// sheet plumbing is injected by app.js
let sheet = {};
export function wire(api) { sheet = api; }

let lastMode = localStorage.getItem('atlas.lastMode') || 'plane';

// =========================================================== trip picker ==
export function tripPicker() {
  const rows = S.tripsByDate().map(t => {
    const n = S.tripStops(t.id).length;
    return `<button class="row-card ${state.activeTripId === t.id ? 'active' : ''}" data-act="pick-trip" data-id="${t.id}">
      <span class="lead" style="background:${t.color}22;color:${t.color}">●</span>
      <span class="mid"><span class="t">${h(t.name)}</span>
        <span class="s">${n} ${n === 1 ? 'city' : 'cities'}${n ? ' · ' + dist(S.tripLegs(t.id).reduce((a, l) => a + l.km, 0)) : ''}</span></span>
      <span class="end">›</span></button>`;
  }).join('');

  // A year is a selection like a trip is, so it lives in the same list. It
  // picks the trips that touched the year and draws them whole -- see
  // tripsInYear for why half a trip is not wanted here.
  const years = S.tripYears().map(y => {
    const n = y.trips.size;
    return `<button class="row-card ${state.activeYear === y.year ? 'active' : ''}" data-act="pick-year" data-year="${y.year}">
      <span class="lead">${y.year.slice(2)}</span>
      <span class="mid"><span class="t">${y.year}</span>
        <span class="s">${n} ${n === 1 ? 'trip' : 'trips'} · ${y.stops} ${y.stops === 1 ? 'city' : 'cities'}</span></span>
      <span class="end">›</span></button>`;
  }).join('');

  sheet.open('Trips', `
    <button class="row-card ${state.activeTripId === null && !state.activeYear ? 'active' : ''}" data-act="pick-trip" data-id="">
      <span class="lead">🌍</span>
      <span class="mid"><span class="t">All trips</span><span class="s">Everything on one globe</span></span>
      <span class="end">›</span></button>
    ${rows ? '<div class="sect-label">Your trips</div>' + rows : ''}
    ${years ? '<div class="sect-label">By year</div>' + years : ''}
    ${state.wishes.length ? `<div class="sect-label">Still to go</div>
      <button class="row-card" data-act="open-wishlist">
        <span class="lead">\u2606</span>
        <span class="mid"><span class="t">Wishlist</span>
          <span class="s">${state.wishes.length} ${state.wishes.length === 1 ? 'place' : 'places'}</span></span>
        <span class="end">\u203a</span></button>` : ''}
    <div class="btn-row"><button class="btn" data-act="new-trip"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>New trip</button></div>
  `);
}

export function wishlist() {
  const rows = state.wishes.map(w => `
    <div class="row-card">
      <span class="lead">${G.flag(w.cc)}</span>
      <span class="mid"><span class="t">${h(w.name)}</span>
        <span class="s">${h([w.region, G.countryName(w.cc)].filter(Boolean).join(' \u00b7 '))}</span></span>
      <button class="icon-btn ghost" data-act="drop-wish" data-id="${w.id}" aria-label="Remove ${h(w.name)}">
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>`).join('');

  sheet.open('Wishlist', rows ? `
    <div class="tiny muted" style="margin-bottom:14px">Places you mean to go. They show on the globe as a pale marker, and come off this list by themselves once you log a trip there.</div>
    ${rows}
  ` : `<div class="empty"><b>Nothing on the list</b>Search for a city and choose "Want to go" to put it here.</div>`);
}

// ============================================================== add city ==
export function addCity(preTripId) {
  const trip = preTripId ? S.getTrip(preTripId) : (S.activeTrip() || state.trips[0]);
  if (!trip) return newTrip({ then: 'add-city' });

  sheet.open('Add a city', `
    <div class="search-wrap">
      <input id="city-q" type="search" placeholder="Search a city…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
    </div>
    <div class="tiny muted" style="margin:2px 0 10px">Adding to <b style="color:${trip.color}">${h(trip.name)}</b> · <button data-act="pick-trip-inline" style="color:var(--accent);font-weight:600">change</button></div>
    <div class="results" id="city-results">
      <div class="empty"><b>Start typing</b>34,000 cities built in — no connection needed.</div>
    </div>
  `, { back: null });

  const q = document.getElementById('city-q');
  const out = document.getElementById('city-results');
  let ctrl = null, timer = null;

  const paint = (list, online) => {
    if (!list.length) {
      out.innerHTML = `<div class="empty"><b>No match</b>${online ? 'Nothing found for that search.' :
        'Try fewer letters, or <button data-act="online-search" style="color:var(--accent);font-weight:600">look it up online</button> for smaller places.'}</div>`;
      return;
    }
    const visited = S.visitedPlaces();
    out.innerHTML = list.map((c, i) => `<button class="res" data-act="choose-city" data-i="${i}">
        <span class="flag">${G.flag(c.cc)}</span>
        <span class="mid"><span class="t">${h(c.name)}</span><span class="s">${h([c.region, G.countryName(c.cc)].filter(Boolean).join(', '))}</span></span>
        ${visited.has(c) ? '<span class="visited">VISITED</span>' : ''}
      </button>`).join('') + (online ? '' :
      `<div class="tiny muted" style="text-align:center;padding:12px 0 2px">Not here? <button data-act="online-search" style="color:var(--accent);font-weight:600">Search online</button></div>`);
    sheet.setChoices(list, trip.id);
  };

  const run = () => {
    const v = q.value.trim();
    if (v.length < 2) {
      out.innerHTML = `<div class="empty"><b>Start typing</b>34,000 cities built in — no connection needed.</div>`;
      return;
    }
    paint(G.searchCities(v), false);
  };

  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 60); });
  setTimeout(() => q.focus(), 350);

  sheet.onAct('online-search', async () => {
    const v = q.value.trim();
    if (v.length < 2) return;
    out.innerHTML = `<div class="empty"><b>Searching…</b>Looking up “${h(v)}” online.</div>`;
    try {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      const list = await G.searchOnline(v, ctrl.signal);
      paint(list, true);
    } catch (e) {
      if (e.name !== 'AbortError') out.innerHTML = `<div class="empty"><b>Couldn’t reach the lookup service</b>${h(e.message)}</div>`;
    }
  });
}

// --- step 2 of adding: pick how you got there ------------------------------
export function confirmCity(city, tripId) {
  const trip = S.getTrip(tripId);
  const stops = S.tripStops(tripId);
  const prev = stops[stops.length - 1];
  const km = prev ? S.haversine(prev.lat, prev.lon, city.lat, city.lon) : 0;
  // A date box opens on whatever it holds, and on today when it holds nothing
  // -- the wrong month entirely for a trip you are writing up afterwards. So
  // it starts on the trip's latest date, which on "add another city" is the
  // one you just typed. Same day rather than the next: several cities in a
  // day is the common case, and the itinerary's arrows exist to order them.
  // A trip with no dated stops has nothing to go on and stays empty, which
  // also leaves a trip you never date undated.
  const span = S.tripSpan(tripId);
  const carried = span ? span.end : '';

  sheet.open(h(city.name), `
    <div class="row-card" style="margin-bottom:16px">
      <span class="lead" style="font-size:19px">${G.flag(city.cc)}</span>
      <span class="mid"><span class="t">${h(city.name)}</span>
        <span class="s">${h([city.region, G.countryName(city.cc)].filter(Boolean).join(', '))}</span></span>
    </div>

    <div class="field">
      <label>${prev ? `How did you get here from ${h(prev.city)}? · ${dist(km)}` : 'How did you get there?'}</label>
      <div class="modes" id="mode-pick">
        ${MODE_KEYS.map(m => `<button class="mode" data-mode="${m}" data-act="set-mode" aria-pressed="${m === lastMode}">
          ${modeIcon(m)}<span>${MODES[m].label}</span></button>`).join('')}
      </div>
    </div>

    <div class="field">
      <label>Date <span class="muted" style="font-weight:400">${carried ? 'from the last stop' : '(optional)'}</span></label>
      <input type="date" id="stop-date" value="${h(carried)}">
    </div>

    <div class="btn-row">
      <button class="btn" data-act="save-stop" style="background:${trip.color};color:#06211e">
        <svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>Add to ${h(trip.name)}</button>
    </div>
    <div class="btn-row"><button class="btn sec" data-act="save-stop-more">Add &amp; log another city</button></div>
    <div class="btn-row"><button class="btn sec" data-act="add-wish">${S.isWished(city) ? 'Already on your wishlist' : 'Want to go \u2014 save for later'}</button></div>
  `, { back: () => addCity(tripId) });

  // seed the mode too, so what is highlighted is what gets saved
  sheet.setPending({ city, tripId, mode: lastMode });
}

// =============================================================== new trip ==
export function newTrip(opts = {}) {
  const used = new Set(state.trips.map(t => t.color));
  const pick = TRIP_COLORS.find(c => !used.has(c)) || TRIP_COLORS[0];
  sheet.open('New trip', `
    <div class="field">
      <label>Trip name</label>
      <input id="trip-name" placeholder="e.g. Japan 2026" enterkeyhint="done">
    </div>
    <div class="field">
      <label>Colour on the globe</label>
      <div class="swatches" id="trip-colors">
        ${TRIP_COLORS.map(c => `<button class="sw" style="background:${c}" data-act="set-color" data-color="${c}" aria-pressed="${c === pick}"></button>`).join('')}
      </div>
    </div>
    <div class="field">
      <label>Notes <span class="muted" style="font-weight:400">(optional)</span></label>
      <textarea id="trip-notes" rows="2" placeholder="Who with, why, anything worth remembering"></textarea>
    </div>
    <div class="btn-row"><button class="btn" data-act="create-trip" data-then="${opts.then || ''}">Create trip</button></div>
  `, { back: opts.back || null });
  sheet.setPending({ color: pick });
  setTimeout(() => document.getElementById('trip-name')?.focus(), 350);
}

// ============================================================ trip detail ==
export function tripDetail(id) {
  const t = S.getTrip(id);
  if (!t) return tripsList();
  const stops = S.tripStops(id);
  const legs = S.tripLegs(id);
  const km = legs.reduce((a, l) => a + l.km, 0);
  const total = S.tripTotal(id);
  const ccs = new Set(stops.map(s => s.cc).filter(Boolean));

  const dated = S.tripIsDated(id);
  const order = S.tripOrder(id);
  // Dates drive the order, so an arrow can only ever swap a city with a
  // neighbour that sorts under the same date — two cities on one day, or any
  // two on a trip with no dates at all. Anywhere else it would be a button
  // that does nothing, so it is drawn disabled.
  const ties = order.filter((x, i) => S.canMoveStop(order, i, 1)).length;
  const rows = stops.map((s, i) => {
    const leg = i > 0 ? legs[i - 1] : null;
    const sub = [
      G.countryName(s.cc),
      s.date ? fmtDate(s.date) : null,
      leg ? dist(leg.km) + (leg.onRoad ? ' by road' : '') : null
    ].filter(Boolean).join(' · ');
    const up = S.canMoveStop(order, i, -1), down = S.canMoveStop(order, i, 1);
    const arrow = (dir, glyph, on) =>
      `<button class="cost-del" data-act="move-stop" data-id="${s.id}" data-dir="${dir}"
        title="${on ? 'Move ' + (dir < 0 ? 'up' : 'down') : 'Its date fixes it here'}"
        ${on ? '' : 'disabled style="opacity:.2"'}>${glyph}</button>`;
    const arrows = arrow(-1, '↑', up) + arrow(1, '↓', down);
    return `
    <div class="row-card">
      <span class="lead" style="color:${MODES[s.mode]?.color || '#8b949e'}">${i === 0 ? `<span style="color:${t.color}">◉</span>` : modeIcon(s.mode)}</span>
      <button class="mid" data-act="edit-stop" data-id="${s.id}" style="text-align:left">
        <span class="t">${h(s.city)} ${G.flag(s.cc)}</span>
        <span class="s">${h(sub)}</span>
      </button>
      <span class="end" style="display:flex;gap:2px;align-items:center">${arrows}</span>
    </div>`;
  }).join('');

  sheet.open(h(t.name), `
    <div class="stat-grid" style="margin-bottom:4px">
      <div class="stat"><div class="n">${stops.length}</div><div class="l">CITIES</div></div>
      <div class="stat"><div class="n">${ccs.size}</div><div class="l">COUNTRIES</div></div>
      <div class="stat"><div class="n">${fmtKm(km)}</div><div class="l">${unit() === 'mi' ? 'MILES' : 'KILOMETRES'}</div></div>
      <div class="stat"><div class="n">${total ? money(total) : '—'}</div><div class="l">SPENT</div></div>
    </div>

    <div class="sect-label">Itinerary</div>
    ${rows || '<div class="empty"><b>No cities yet</b>Add the first one below.</div>'}
    ${stops.length ? `<div class="note">${dated
      ? 'Cities with a date sit wherever that date puts them — add one out of order and it slots into place on its own. ' +
        (ties ? 'Where two share a date the arrows decide which comes first.'
              : 'Give two cities the same date and the arrows will let you order those by hand.')
      : 'Reorder with the arrows, or give a city a date and the trip will order itself.'}</div>` : ''}

    <div class="btn-row">
      <button class="btn" data-act="add-city-to" data-id="${id}" style="background:${t.color};color:#06211e">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Add city</button>
      <button class="btn sec" data-act="open-costs" data-id="${id}">Costs</button>
    </div>
    <div class="btn-row">
      <button class="btn sec" data-act="focus-trip" data-id="${id}">Show on globe</button>
      <button class="btn sec" data-act="edit-trip" data-id="${id}">Edit</button>
    </div>
    ${t.notes ? `<div class="sect-label">Notes</div><div class="tiny muted">${h(t.notes)}</div>` : ''}
  `, { back: tripsList });
}

export function editTrip(id) {
  const t = S.getTrip(id);
  if (!t) return tripsList();
  sheet.open('Edit trip', `
    <div class="field"><label>Trip name</label><input id="trip-name" value="${h(t.name)}"></div>
    <div class="field"><label>Colour on the globe</label>
      <div class="swatches" id="trip-colors">
        ${TRIP_COLORS.map(c => `<button class="sw" style="background:${c}" data-act="set-color" data-color="${c}" aria-pressed="${c === t.color}"></button>`).join('')}
      </div></div>
    <div class="field"><label>Notes</label><textarea id="trip-notes" rows="3">${h(t.notes)}</textarea></div>
    <div class="btn-row"><button class="btn" data-act="save-trip" data-id="${id}">Save</button></div>
    <div class="btn-row"><button class="btn danger" data-act="delete-trip" data-id="${id}">Delete this trip</button></div>
  `, { back: () => tripDetail(id) });
  sheet.setPending({ color: t.color });
}

export function editStop(id) {
  const s = state.stops.find(x => x.id === id);
  if (!s) return tripsList();
  sheet.open(h(s.city), `
    <div class="field">
      <label>How you got here</label>
      <div class="modes" id="mode-pick">
        ${MODE_KEYS.map(m => `<button class="mode" data-mode="${m}" data-act="set-mode" aria-pressed="${m === s.mode}">
          ${modeIcon(m)}<span>${MODES[m].label}</span></button>`).join('')}
      </div>
    </div>
    <div class="field"><label>Date</label><input type="date" id="stop-date" value="${h(s.date)}"></div>
    <div class="field"><label>Notes</label><textarea id="stop-notes" rows="3" placeholder="Where you stayed, what you did">${h(s.notes)}</textarea></div>
    <div class="btn-row">
      <button class="btn" data-act="save-stop-edit" data-id="${id}">Save</button>
      <button class="btn sec" data-act="focus-stop" data-id="${id}">Show</button>
    </div>
    <div class="btn-row"><button class="btn danger" data-act="delete-stop" data-id="${id}">Remove ${h(s.city)}</button></div>
  `, { back: () => tripDetail(s.tripId) });
  sheet.setPending({ mode: s.mode });
}

// ============================================================= trips list ==
export function tripsList() {
  if (!state.trips.length) {
    return sheet.open('Trips', `
      <div class="empty"><b>No trips yet</b>A trip is just a list of cities in the order you visited them.</div>
      <div class="btn-row"><button class="btn" data-act="new-trip">Create your first trip</button></div>
    `);
  }
  // Newest first. What you logged last week is what you want to open, not the
  // trip you typed in first.
  const ordered = S.tripsByDate();
  const rows = ordered.map(t => {
    const stops = S.tripStops(t.id);
    const km = S.tripLegs(t.id).reduce((a, l) => a + l.km, 0);
    const sp = S.tripSpan(t.id);
    return `<button class="row-card" data-act="open-trip" data-id="${t.id}">
      <span class="lead" style="background:${t.color}22;color:${t.color}">●</span>
      <span class="mid"><span class="t">${h(t.name)}</span>
        <span class="s">${stops.length} ${stops.length === 1 ? 'city' : 'cities'} · ${dist(km)}${sp ? ' · ' + fmtDate(sp.start) : ''}</span></span>
      <span class="end">›</span></button>`;
  }).join('');
  const undated = ordered.filter(t => !S.tripSpan(t.id)).length;
  sheet.open('Trips', rows + `
    ${undated ? `<div class="note">Newest first, by the date the trip started. ${undated === 1 ? 'One trip has' : undated + ' trips have'} no dates yet, so ${undated === 1 ? 'it sits' : 'they sit'} at the bottom.</div>` : ''}
    <div class="btn-row"><button class="btn" data-act="new-trip"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>New trip</button></div>`);
}

// ================================================================== costs ==
export function costsHome() {
  if (!state.trips.length) {
    return sheet.open('Costs', `<div class="empty"><b>No trips yet</b>Costs are tracked per trip.</div>
      <div class="btn-row"><button class="btn" data-act="new-trip">Create a trip</button></div>`);
  }
  const grand = state.trips.reduce((a, t) => a + S.tripTotal(t.id), 0);
  const rows = state.trips.map(t => {
    const total = S.tripTotal(t.id);
    const n = S.tripStops(t.id).length;
    return `<button class="row-card" data-act="open-costs" data-id="${t.id}">
      <span class="lead" style="background:${t.color}22;color:${t.color}">●</span>
      <span class="mid"><span class="t">${h(t.name)}</span>
        <span class="s">${total ? money(total / Math.max(1, n)) + ' per city' : 'Nothing logged yet'}</span></span>
      <span class="end" style="color:var(--fg);font-weight:650">${total ? money(total) : '—'}</span></button>`;
  }).join('');
  sheet.open('Costs', rows + `
    <div class="total-line"><span>All trips</span><span class="amt">${money(grand)}</span></div>
    <div class="tiny muted" style="margin-top:14px">Totals are in ${h(state.settings.currency)} — change that in the Data tab.</div>`);
}

export function costEditor(id) {
  const t = S.getTrip(id);
  if (!t) return costsHome();
  const existing = S.tripCosts(id);
  const lines = COST_CATEGORIES.map(cat => ({
    category: cat,
    amount: existing.filter(c => c.category === cat).reduce((a, c) => a + c.amount, 0) || ''
  }));
  // keep any custom category that came in from a CSV
  existing.filter(c => !COST_CATEGORIES.includes(c.category)).forEach(c => lines.push({ category: c.category, amount: c.amount }));

  const stops = S.tripStops(id).length;
  sheet.open(`${h(t.name)} · costs`, `
    <div class="tiny muted" style="margin-bottom:12px">Totals for the whole trip, in ${h(state.settings.currency)}. Leave anything blank.</div>
    <div id="cost-lines">
      ${lines.map((l, i) => `<div class="cost-line" data-i="${i}">
        <input class="c-cat" value="${h(l.category)}" placeholder="Category">
        <input class="c-amt" type="number" inputmode="decimal" step="1" min="0" value="${l.amount}" placeholder="0">
        <button class="cost-del" data-act="del-cost-line">✕</button>
      </div>`).join('')}
    </div>
    <button class="btn sec" data-act="add-cost-line" style="margin-top:4px">+ Add a category</button>
    <div class="total-line"><span>Trip total</span><span class="amt" id="cost-total">—</span></div>
    ${stops ? `<div class="tiny muted" id="cost-per" style="margin-top:6px"></div>` : ''}
    <div class="btn-row"><button class="btn" data-act="save-costs" data-id="${id}">Save costs</button></div>
  `, { back: () => tripDetail(id) });

  const recalc = () => {
    const sum = [...document.querySelectorAll('.c-amt')].reduce((a, i) => a + (parseFloat(i.value) || 0), 0);
    document.getElementById('cost-total').textContent = sum ? money(sum) : '—';
    const per = document.getElementById('cost-per');
    if (per) per.textContent = sum && stops ? `${money(sum / stops)} per city across ${stops} ${stops === 1 ? 'city' : 'cities'}.` : '';
  };
  document.getElementById('cost-lines').addEventListener('input', recalc);
  sheet.onAct('add-cost-line', () => {
    const wrap = document.getElementById('cost-lines');
    const d = document.createElement('div');
    d.className = 'cost-line';
    d.innerHTML = `<input class="c-cat" placeholder="Category"><input class="c-amt" type="number" inputmode="decimal" placeholder="0"><button class="cost-del" data-act="del-cost-line">✕</button>`;
    wrap.appendChild(d);
    d.querySelector('.c-cat').focus();
  });
  sheet.onAct('del-cost-line', (btn) => { btn.closest('.cost-line').remove(); recalc(); });
  recalc();
}

// ============================================================== dashboard ==
const MOON_KM = 384400, EQUATOR_KM = 40075, NY_LA_KM = 3940;

/** Nights away, by country.
 *
 *  A better brag than the city count, and it needs nothing new stored: the
 *  dates are already there. See nightsByCountry for what counts as a night --
 *  the short version is the gap between consecutive dated stops, so the day
 *  you fly home is not a night away.
 */
function nightsBlock(opts) {
  const nights = S.nightsByCountry(opts || {});
  if (!nights.size) return '';
  const names = G.allCountryNames();
  const rows = [...nights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const max = rows[0][1];
  const total = [...nights.values()].reduce((a, b) => a + b, 0);
  return `
    <div class="sect-label">Nights away</div>
    <div class="bars">
      ${rows.map(([cc, n]) => `
        <div class="bar-row">
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${G.flag(cc)} ${h(names[cc] || cc)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${n / max * 100}%;background:var(--accent)"></span></span>
          <span class="bar-val">${n}</span>
        </div>`).join('')}
    </div>
    <div class="note">${total} ${total === 1 ? 'night' : 'nights'} away in all, counted between dated stops.</div>`;
}

function analyse() {
  // Whatever the chip is on. With a year selected the dashboard has to narrow
  // with the globe, or the two disagree about what you are looking at.
  const trips = S.visibleTrips();
  const stops = S.visibleStops();
  const countries = S.visitedCountries(stops);
  const states = S.visitedStates(stops);
  const cities = S.visitedPlaces(stops);   // two Springfields are two cities
  const legs = trips.flatMap(t => S.tripLegs(t.id));
  const totalKm = legs.reduce((a, l) => a + l.km, 0);

  const byMode = {};
  MODE_KEYS.forEach(m => byMode[m] = { km: 0, n: 0 });
  legs.forEach(l => { byMode[l.mode].km += l.km; byMode[l.mode].n++; });

  // --- time away ---
  const today = new Date();
  const todayISO = S.isoDay(today);
  const yearAgoISO = S.isoDay(new Date(today.getTime() - 364 * 86400000));
  const dated = trips.filter(t => S.tripSpan(t.id));   // of the trips in view
  const totalDays = dated.reduce((a, t) => a + S.tripDays(t.id), 0);
  const daysPastYear = dated.reduce((a, t) => a + S.tripDaysWithin(t.id, yearAgoISO, todayISO), 0);
  const tripsPastYear = dated.filter(t => S.tripDaysWithin(t.id, yearAgoISO, todayISO) > 0).length;
  const longest = dated.map(t => ({ t, d: S.tripDays(t.id) })).sort((a, b) => b.d - a.d)[0] || null;
  const undated = trips.length - dated.length;

  // --- records ---
  const longestLeg = legs.slice().sort((a, b) => b.km - a.km)[0] || null;
  let far = null;
  for (let i = 0; i < stops.length; i++) {
    for (let j = i + 1; j < stops.length; j++) {
      const km = S.haversine(stops[i].lat, stops[i].lon, stops[j].lat, stops[j].lon);
      if (!far || km > far.km) far = { a: stops[i], b: stops[j], km };
    }
  }
  const north = stops.slice().sort((a, b) => b.lat - a.lat)[0];
  const south = stops.slice().sort((a, b) => a.lat - b.lat)[0];

  // smallest arc of longitude containing every stop
  let lonSpan = 0;
  if (stops.length > 1) {
    const ls = stops.map(s => s.lon).sort((a, b) => a - b);
    let gap = (ls[0] + 360) - ls[ls.length - 1];
    for (let i = 1; i < ls.length; i++) gap = Math.max(gap, ls[i] - ls[i - 1]);
    lonSpan = 360 - gap;
  }

  const favMode = MODE_KEYS.filter(m => byMode[m].n)
    .sort((a, b) => byMode[b].n - byMode[a].n)[0] || null;

  const grand = trips.reduce((a, t) => a + S.tripTotal(t.id), 0);
  const costedDays = trips
    .filter(t => S.tripTotal(t.id) > 0 && S.tripSpan(t.id))
    .reduce((a, t) => a + S.tripDays(t.id), 0);

  return { stops, countries, states, cities, legs, totalKm, byMode, totalDays, daysPastYear,
           tripsPastYear, longest, undated, longestLeg, far, north, south, lonSpan, favMode,
           grand, costedDays };
}

export function stats() {
  if (!S.visibleStops().length) {
    return sheet.open('Dashboard', `<div class="empty"><b>Nothing to measure yet</b>Log a few cities and this fills in.</div>`);
  }
  const a = analyse();
  const trips = S.visibleTrips();          // same set analyse() measured
  const names = G.allCountryNames();
  const allStates = Globe.usStates();
  const maxMode = Math.max(1, ...MODE_KEYS.map(m => a.byMode[m].km));

  const topCountries = [...a.countries.entries()]
    .sort((x, y) => y[1].cities.size - x[1].cities.size).slice(0, 8);
  const maxC = Math.max(1, ...topCountries.map(c => c[1].cities.size));

  const costed = trips.filter(t => S.tripTotal(t.id) > 0);
  const maxTrip = Math.max(1, ...costed.map(t => S.tripTotal(t.id)));

  const pctWorld = a.countries.size / Math.max(1, Object.keys(names).length) * 100;
  const pctStates = a.states.size / 51 * 100;

  const rec = (k, v, sub) => `<div class="rec"><span class="k">${k}</span>
    <span class="v">${v}${sub ? `<small>${sub}</small>` : ''}</span></div>`;

  sheet.open('Dashboard', `
    <div class="stat-grid">
      <div class="stat"><div class="n">${a.countries.size}</div><div class="l">COUNTRIES</div>
        <div class="sub">${pctWorld.toFixed(1)}% of the world</div></div>
      <div class="stat"><div class="n">${a.states.size}</div><div class="l">US STATES</div>
        <div class="sub">${pctStates.toFixed(0)}% of all 51</div></div>
      <div class="stat"><div class="n">${a.cities.size}</div><div class="l">CITIES</div></div>
      <div class="stat"><div class="n">${trips.length}</div><div class="l">TRIPS</div></div>
    </div>

    <div class="sect-label">Time on the road</div>
    <div class="stat-grid">
      ${state.activeYear ? '' : `
      <div class="stat"><div class="n">${a.daysPastYear}</div><div class="l">DAYS, PAST 12 MONTHS</div>
        <div class="sub">${a.tripsPastYear} ${a.tripsPastYear === 1 ? 'trip' : 'trips'}</div></div>`}
      <div class="stat"><div class="n">${a.totalDays}</div>
        <div class="l">${state.activeYear ? `DAYS IN ${state.activeYear}` : 'DAYS, ALL TIME'}</div>
        ${a.totalDays ? `<div class="sub">${(a.totalDays / 365 * 100).toFixed(1)}% of a year</div>` : ''}</div>
    </div>
    ${a.longest ? `<div class="note">Longest trip: <b style="color:${a.longest.t.color}">${h(a.longest.t.name)}</b>, ${a.longest.d} days.</div>` : ''}
    ${a.undated ? `<div class="note">${a.undated} ${a.undated === 1 ? 'trip has' : 'trips have'} no dates yet, so ${a.undated === 1 ? "it isn't" : "they aren't"} counted here. Add a date to any city to include ${a.undated === 1 ? 'it' : 'them'}.</div>` : ''}

    <div class="sect-label">Distance</div>
    <div class="stat-grid">
      <div class="stat"><div class="n">${fmtKm(a.totalKm)}</div><div class="l">${unit() === 'mi' ? 'MILES' : 'KILOMETRES'}</div>
        <div class="sub">${unit() === 'mi' ? fmtNum(a.totalKm) + ' km' : fmtNum(a.totalKm * 0.621371) + ' mi'}</div></div>
      <div class="stat"><div class="n">${(a.totalKm / EQUATOR_KM).toFixed(2)}×</div><div class="l">AROUND THE EQUATOR</div></div>
    </div>
    <div class="bars" style="margin-top:12px">
      ${MODE_KEYS.filter(m => a.byMode[m].n).map(m => `
        <div class="bar-row">
          <span style="color:${MODES[m].color};font-weight:600">${MODES[m].label}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${a.byMode[m].km / maxMode * 100}%;background:${MODES[m].color}"></span></span>
          <span class="bar-val">${dist(a.byMode[m].km)}</span>
        </div>`).join('') || '<div class="tiny muted">Add a second city to a trip to measure a leg.</div>'}
    </div>

    <div class="sect-label">All 51 states</div>
    <div class="state-grid">
      ${allStates.map(st => `<span class="state ${a.states.has(st.code) ? 'on' : ''}" title="${h(st.name)}">${st.code}</span>`).join('')}
    </div>
    <div class="note">${a.states.size} lit, ${51 - a.states.size} to go.</div>

    <div class="sect-label">Most explored</div>
    <div class="bars">
      ${topCountries.map(([cc, info]) => `
        <div class="bar-row">
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${G.flag(cc)} ${h(names[cc] || cc)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${info.cities.size / maxC * 100}%;background:var(--accent)"></span></span>
          <span class="bar-val">${info.cities.size}</span>
        </div>`).join('')}
    </div>

    ${nightsBlock({ ...S.yearRange(state.activeYear), trips })}

    <div class="sect-label">Records</div>
    <div class="records">
      ${a.longestLeg ? rec('Longest single leg', dist(a.longestLeg.km),
          `${h(a.longestLeg.from.city)} → ${h(a.longestLeg.to.city)} by ${MODES[a.longestLeg.mode].label.toLowerCase()}`) : ''}
      ${a.far ? rec('Furthest two apart', dist(a.far.km), `${h(a.far.a.city)} and ${h(a.far.b.city)}`) : ''}
      ${rec('Furthest north', h(a.north.city), a.north.lat.toFixed(1) + '° N')}
      ${rec('Furthest south', h(a.south.city), (a.south.lat < 0 ? Math.abs(a.south.lat).toFixed(1) + '° S' : a.south.lat.toFixed(1) + '° N'))}
      ${a.lonSpan ? rec('Longitude spanned', Math.round(a.lonSpan) + '°', `roughly ${Math.max(1, Math.round(a.lonSpan / 15))} time zones`) : ''}
      ${a.favMode ? rec('Most used transport', MODES[a.favMode].label, `${a.byMode[a.favMode].n} ${a.byMode[a.favMode].n === 1 ? 'leg' : 'legs'}`) : ''}
      ${a.legs.length ? rec('Average leg', dist(a.totalKm / a.legs.length), `${a.legs.length} ${a.legs.length === 1 ? 'leg' : 'legs'} logged`) : ''}
    </div>

    <div class="sect-label">For scale</div>
    <div class="records">
      ${rec('Towards the Moon', (a.totalKm / MOON_KM * 100).toFixed(1) + '%', `${dist(MOON_KM - a.totalKm)} left to go`)}
      ${rec('New York to LA', (a.totalKm / NY_LA_KM).toFixed(1) + '×', 'driving coast to coast')}
      ${rec('Round the equator', (a.totalKm / EQUATOR_KM).toFixed(2) + '×', dist(EQUATOR_KM) + ' a lap')}
      ${a.totalDays ? rec('Time away', (a.totalDays / 365).toFixed(2) + ' years', 'added up across every logged trip') : ''}
    </div>

    ${trailBlock()}

    ${a.grand ? `
    <div class="sect-label">Spending</div>
    <div class="bars">
      ${costed.sort((x, y) => S.tripTotal(y.id) - S.tripTotal(x.id)).map(t => `
        <div class="bar-row">
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${t.color}">${h(t.name)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${S.tripTotal(t.id) / maxTrip * 100}%;background:${t.color}"></span></span>
          <span class="bar-val">${money(S.tripTotal(t.id))}</span>
        </div>`).join('')}
    </div>
    <div class="total-line"><span>Logged across all trips</span><span class="amt">${money(a.grand)}</span></div>
    <div class="records" style="margin-top:12px">
      ${rec('Per trip', money(a.grand / costed.length), `${costed.length} ${costed.length === 1 ? 'trip' : 'trips'} with costs`)}
      ${rec('Per city', money(a.grand / a.cities.size), `${a.cities.size} cities`)}
      ${a.costedDays ? rec('Per day', money(a.grand / a.costedDays), `over ${a.costedDays} dated days`) : ''}
      ${a.totalKm ? rec('Per 1,000 ' + unit(), money(a.grand / (S.toUnits(a.totalKm).n / 1000)), 'travelled') : ''}
    </div>
    ${a.costedDays ? '' : '<div class="note">Add dates to your trips and this will also show cost per day — the most useful number for sizing up the next one.</div>'}
    ` : `<div class="sect-label">Spending</div><div class="tiny muted">No costs logged yet — add them from the Costs tab to compare trips.</div>`}
  `);
}

// =============================================================== settings ==
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'SEK', 'NZD', 'MXN'];

const toggleRow = (key, title, sub, on) => `
  <button class="set-row" data-act="set-toggle" data-key="${key}">
    <span class="mid"><span class="t">${title}</span><span class="s">${sub}</span></span>
    <span class="switch" aria-pressed="${!!on}"></span>
  </button>`;

const sliderRow = (key, title, value, min, max, step, format, hint) => `
  <div class="slider">
    <div class="head"><b>${title}</b><span id="v-${key}">${format(value)}</span></div>
    <input type="range" class="set-range" data-key="${key}" data-fmt="${key}"
           min="${min}" max="${max}" step="${step}" value="${value}">
    <div class="hint">${hint}</div>
  </div>`;

const asPct = (v) => Math.round(v * 100) + '%';
const dashLabel  = (v) => (v > 0 ? asPct(v) : 'Solid');
const arrowLabel = (v) => (v > 0 ? asPct(v) : 'None');

/**
 * The three dials every way of travelling has, in the same order with the same
 * ranges, so one block reads like the next. `map` is the settings map in the
 * store; `id` only has to be unique within a mode, for the readout's element.
 */
const MODE_DIALS = [
  { map: 'lineWidths', id: 'w',     label: 'Thickness', min: 0.4, fmt: asPct },
  { map: 'lineDash',   id: 'dash',  label: 'Dash length', min: 0, fmt: dashLabel },
  { map: 'arrowSizes', id: 'arrow', label: 'Arrows',    min: 0,   fmt: arrowLabel }
];

const modeSlider = (mode, dial) => {
  const v = S.modeSetting(dial.map, mode);
  return `
  <div class="slider tight">
    <div class="head"><b class="sub">${dial.label}</b>
      <span id="v-${dial.id}-${mode}">${dial.fmt(v)}</span></div>
    <input type="range" class="set-range" data-mode="${mode}" data-map="${dial.map}" data-id="${dial.id}"
           min="${dial.min}" max="2.5" step="0.1" value="${v}">
  </div>`;
};

/** How one way of travelling is drawn. Five of these stacked is already a lot
 *  of phone, so the hint sits above the whole group rather than on each. */
const modeBlock = (mode) => `
  <div class="mode-block">
    <div class="mode-head"><i class="mode-swatch" style="background:${MODES[mode].color}"></i>${MODES[mode].label}</div>
    ${MODE_DIALS.map(d => modeSlider(mode, d)).join('')}
  </div>`;

/** Trail and peak progress for the dashboard, or nothing if none is logged. */
function trailBlock() {
  // trails.json is lazy and only fetched when the Trails layer or tab asks
  // for it, which meant this block existed or not depending on whether you
  // had been to another tab first -- the dashboard would quietly omit
  // progress the user definitely had. So fetch it here too, but only when
  // there is progress to draw: with nothing ticked anywhere the block would
  // render empty regardless, and 100 KB to decide that is not worth it. The
  // promise is shared, so this never doubles up with the layer's own load.
  if (!Trails.loaded()) {
    if (state.hiked.length || state.summits.length || state.parks.length) {
      // Only redraw if the Dashboard is still what is on screen -- the fetch
      // can land after the user has moved on, and re-rendering then would
      // yank them back to a screen they had left.
      Trails.ensureTrails(() => {
        const title = document.getElementById('sheet-title');
        if (document.body.classList.contains('sheet-open') &&
            title && title.textContent === 'Dashboard') stats();
      });
    }
    return '';
  }
  const { trails: ts, peaks: ps, parks: ks } = Trails.allProgress();
  // Nothing started anywhere means no section at all -- a dashboard that
  // opens on six empty bars is a list of chores, not a record of anything.
  // But once you are on the board, every list shows, the untouched ones
  // included: the point of this block is where you stand on all of them, and
  // a list that only appears after you have started it cannot tell you it
  // exists. Six rows in total, which is a section rather than a wall.
  if (![...ts, ...ps, ...ks].some(x => x.done)) return '';
  const tickRow = (x) => `
    <div class="bar-row"><span>${h(x.list.short || x.list.name)}</span>
      ${bar(x.pct, x.list.color)}
      <span class="bar-val">${x.done}/${x.of}</span></div>`;
  const rows = ts.map(x => `
    <div class="bar-row"><span>${h(x.trail.name.replace(/ Trail$/, ''))}</span>
      ${bar(x.pct, x.trail.color)}
      <span class="bar-val">${mi(x.mi)} mi</span></div>`).join('')
    + ps.map(tickRow).join('')
    + ks.map(tickRow).join('');
  return `<div class="sect-label">On foot</div><div class="bars">${rows}</div>`;
}

export function settingsHome() {
  const st = state.settings;
  const pct = (v) => Math.round(v * 100) + '%';
  const lift = (v) => v <= 0.0005 ? 'Flat' : Math.round(v / S.DEFAULTS.regionHeight * 100) + '%';

  sheet.open('Settings', `
    <div class="sect-label">Units</div>
    <div class="seg" id="unit-seg">
      <button data-act="set-units" data-v="km" aria-pressed="${st.units !== 'mi'}">Kilometres</button>
      <button data-act="set-units" data-v="mi" aria-pressed="${st.units === 'mi'}">Miles</button>
    </div>
    <div class="hint" style="margin-top:7px">Distances are stored in kilometres and converted for display, so switching back and forth never changes your data.</div>

    <div class="field" style="margin-top:16px">
      <label>Currency for costs</label>
      <select id="currency">
        ${CURRENCIES.map(c => `<option ${st.currency === c ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
    </div>

    <div class="sect-label">Travel lines</div>
    <div class="hint" style="margin:-2px 0 12px">Every way of travelling has the same three dials. Thin the flights down if the arcs crowd the globe, thicken a drive so it reads over a filled-in state, set a dash to Solid, or turn a direction arrow off altogether.</div>
    ${MODE_KEYS.map(modeBlock).join('')}
    ${sliderRow('trailWidth', 'Trails', st.trailWidth ?? 1, 0.4, 2.5, 0.1, pct,
      'Long-distance trails, when the trails layer is on.')}

    <div class="sect-label">The globe</div>
    ${sliderRow('regionHeight', 'Visited country height', st.regionHeight, 0, 0.04, 0.002, lift,
      'How far a visited country or state lifts off the globe. Set it to Flat and the fill sits flush with the surface.')}
    ${sliderRow('pinSize', 'City dot size', st.pinSize, 0.5, 2.2, 0.1, pct,
      'The size of the dot marking each place you have been.')}

    ${toggleRow('terrain', 'Terrain relief', 'Shades mountains and ocean trenches across the whole globe. Costs nothing to draw, but brightens one side like real sunlight.', st.terrain)}
    ${toggleRow('labels', 'City names', 'Show the name next to each dot on the trip you are viewing.', st.labels !== false)}
    ${toggleRow('grid', 'Grid lines', 'The faint lines of latitude and longitude.', st.grid !== false)}
    ${toggleRow('trails', 'Trails and peaks',
      'Draws the Appalachian, Pacific Crest and Continental Divide trails plus the White Mountain 4,000-footers. About 340 KB, fetched once the first time you switch this on.',
      st.trails)}

    <div class="btn-row"><button class="btn sec" data-act="reset-display">Reset the globe to defaults</button></div>

    <div class="sect-label">Travel</div>
    ${toggleRow('roadRoutes', 'Follow real roads for car legs',
      st.roadRoutes !== false
        ? `On · ${Routes.routeCount()} routes cached. Car distances are real road distances.`
        : 'Off · car legs draw straight, and use straight-line distance.',
      st.roadRoutes !== false)}
    <div class="hint">Looks the drive up once on a public OpenStreetMap routing server and keeps it on this device. Only the two end points of a car leg are sent. Flights, trains and boats always draw direct.</div>
    ${Routes.routeCount() ? `<div class="btn-row"><button class="btn sec" data-act="clear-routes">Forget cached routes</button></div>` : ''}
  `);

  // live preview while dragging
  document.querySelectorAll('.set-range').forEach(inp => {
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      const mode = inp.dataset.mode;
      let text, id;
      if (mode) {
        const dial = MODE_DIALS.find(d => d.map === inp.dataset.map);
        if (!state.settings[dial.map]) state.settings[dial.map] = {};
        state.settings[dial.map][mode] = v;
        text = dial.fmt(v);
        id = 'v-' + dial.id + '-' + mode;
      } else {
        state.settings[inp.dataset.key] = v;
        text = inp.dataset.key === 'regionHeight' ? lift(v) : pct(v);
        id = 'v-' + inp.dataset.key;
      }
      const out = document.getElementById(id);
      if (out) out.textContent = text;
      Globe.render();
    });
    inp.addEventListener('change', () => S.save());
  });

  document.getElementById('currency').addEventListener('change', e => {
    S.setSetting('currency', e.target.value);
    sheet.toast('Currency set to ' + e.target.value);
  });
}

// ================================================================= trails ==
const ST_NAMES = {
  AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',
  CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',
  IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',
  ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',
  MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',
  NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',
  NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',
  PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',
  TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',
  WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',DC:'Washington DC'
};

/** Trail mileage is published in miles, so it stays in miles whatever the
 *  distance unit is set to -- "Virginia, mile 460" means nothing in km. */
const mi = (n) => (n >= 1000 ? Math.round(n).toLocaleString() : n.toFixed(1).replace(/\.0$/, ''));

const bar = (pct, colour) => `<span class="bar-track"><span class="bar-fill"
  style="width:${Math.max(0, Math.min(100, pct))}%;background:${colour}"></span></span>`;

export function trailsHome() {
  if (!Trails.loaded()) {
    sheet.open('Trails', `<p class="muted">Loading trails…</p>`);
    Trails.ensureTrails().then(ok => {
      if (ok) trailsHome();
      else sheet.open('Trails', `<p class="muted">The trail data could not be loaded. It is about 340 KB and is fetched the first time you open this, so you need to be online once.</p>
        <div class="btn-row"><button class="btn sec" data-act="open-trails">Try again</button></div>`);
    });
    return;
  }

  const rows = Trails.trails().map(t => {
    const p = Trails.trailProgress(t);
    return `<button class="row-card" data-act="open-trail" data-slug="${t.slug}">
      <span class="dot" style="background:${t.color}"></span>
      <span class="mid"><span class="t">${h(t.name)}</span>
        <span class="s">${mi(p.mi)} of ${mi(t.total_mi)} mi · ${p.done}/${p.of} sections</span>
        ${bar(p.pct, t.color)}</span>
      <span class="pct">${p.pct < 1 && p.pct > 0 ? '<1' : Math.round(p.pct)}%</span>
    </button>`;
  }).join('');

  // Peak lists and park lists draw the same row; only the verb changes.
  const tickRows = (lists, progress, act, verb) => lists.map(pl => {
    const p = progress(pl);
    return `<button class="row-card" data-act="${act}" data-slug="${pl.slug}">
      <span class="dot" style="background:${pl.color}"></span>
      <span class="mid"><span class="t">${h(pl.name)}</span>
        <span class="s">${p.done} of ${p.of} ${verb}</span>
        ${bar(p.pct, pl.color)}</span>
      <span class="pct">${Math.round(p.pct)}%</span>
    </button>`;
  }).join('');

  const peaks = tickRows(Trails.peakLists(), Trails.peakProgress, 'open-peaks', 'climbed');
  const parks = tickRows(Trails.parkLists(), Trails.parkProgress, 'open-parks', 'visited');

  sheet.open('Trails', `
    <div class="sect-label">Long-distance trails</div>
    ${rows}
    <div class="sect-label">Peak lists</div>
    ${peaks}
    ${parks ? '<div class="sect-label">National parks</div>' + parks : ''}
    ${state.settings.trails ? '' :
      `<div class="hint" style="margin-top:14px">These are hidden on the globe right now.</div>
       <div class="btn-row"><button class="btn sec" data-act="show-trails">Show them on the globe</button></div>`}
    <div class="hint" style="margin-top:14px">Trail routes come from OpenStreetMap, so the mileages are close to but not identical with the official figures. Section boundaries are ours: each state's stretch is cut into roughly equal pieces.</div>
  `);
}

export function trailDetail(slug) {
  const t = Trails.trailBySlug(slug);
  if (!t) return trailsHome();
  const p = Trails.trailProgress(t);

  const groups = Trails.byState(t).map(g => {
    const ids = g.sections.map(x => x.id);
    const done = ids.filter(id => S.isHiked(id)).length;
    const allDone = done === ids.length;
    const miles = g.sections.reduce((a, x) => a + x.mi, 0);
    return `
      <div class="st-group">
        <div class="st-head">
          <span><b>${ST_NAMES[g.st] || g.st}</b><small>${done}/${ids.length} · ${mi(miles)} mi</small></span>
          <button class="mini" data-act="bulk-sections" data-ids="${ids.join(' ')}" data-on="${allDone ? '0' : '1'}">
            ${allDone ? 'Clear' : 'All'}
          </button>
        </div>
        ${g.sections.map(x => {
          const on = S.isHiked(x.id);
          return `<button class="sec-row${on ? ' on' : ''}" data-act="toggle-section" data-id="${x.id}">
            <span class="tick">${on ? '✓' : ''}</span>
            <span class="mid"><span class="t">Mile ${mi(x.from)} – ${mi(x.to)}</span>
              <span class="s">${mi(x.mi)} mi</span></span>
          </button>`;
        }).join('')}
      </div>`;
  }).join('');

  sheet.open(t.name, `
    <div class="stat-grid">
      <div class="stat"><div class="n">${mi(p.mi)}</div><div class="l">MILES WALKED</div>
        <div class="sub">of ${mi(t.total_mi)}</div></div>
      <div class="stat"><div class="n">${Math.round(p.pct)}%</div><div class="l">COMPLETE</div></div>
      <div class="stat"><div class="n">${p.done}</div><div class="l">SECTIONS</div>
        <div class="sub">of ${p.of}</div></div>
    </div>
    ${bar(p.pct, t.color)}
    <div class="hint" style="margin-top:10px">Tap a section to mark it walked. You can also tap it straight on the globe.</div>
    ${groups}
  `, { back: trailsHome });
}

/*
 * Peak lists and park lists are the same screen: a named set of places you
 * either have or have not been to, ticked off one at a time. Only the words
 * and the subtitle differ, so they share one view rather than two near-copies
 * that drift apart. A third kind of list is a row in this table.
 */
const TICK = {
  peaks: {
    bySlug: Trails.peakListBySlug, progress: Trails.peakProgress, done: S.isSummited,
    act: 'toggle-summit', bulk: 'bulk-summits',
    stat: 'CLIMBED', markAll: 'Mark all climbed',
    // The state leads where there is one: on a list of state high points it
    // is the thing you are ticking off, and the height is the detail.
    sub: (x) => [x.state && h(x.state),
                 `${x.ft.toLocaleString()} ft \u00b7 ${Math.round(x.ft * 0.3048).toLocaleString()} m`]
                .filter(Boolean).join(' \u00b7 '),
    hint: "Elevations are the Four Thousand Footer Committee's published figures; positions come from OpenStreetMap."
  },
  parks: {
    bySlug: Trails.parkListBySlug, progress: Trails.parkProgress, done: S.isParkVisited,
    act: 'toggle-park', bulk: 'bulk-parks',
    stat: 'VISITED', markAll: 'Mark all visited',
    sub: (x) => h(x.state || ''),
    hint: 'One dot per park, at its main visitor centre. Park list and visitor centres both come from OpenStreetMap.'
  }
};

function tickDetail(kind, slug) {
  const k = TICK[kind];
  const list = k.bySlug(slug);
  if (!list) return trailsHome();
  const p = k.progress(list);
  const rows = list.items.map(it => {
    const on = k.done(it.id);
    return `<button class="sec-row${on ? ' on' : ''}" data-act="${k.act}" data-id="${it.id}">
      <span class="tick">${on ? '\u2713' : ''}</span>
      <span class="mid"><span class="t">${h(it.name)}</span>
        <span class="s">${k.sub(it)}</span></span>
    </button>`;
  }).join('');
  const ids = list.items.map(x => x.id);
  sheet.open(list.name, `
    <div class="stat-grid">
      <div class="stat"><div class="n">${p.done}</div><div class="l">${k.stat}</div>
        <div class="sub">of ${p.of}</div></div>
      <div class="stat"><div class="n">${Math.round(p.pct)}%</div><div class="l">COMPLETE</div></div>
      <div class="stat"><div class="n">${p.of - p.done}</div><div class="l">TO GO</div></div>
    </div>
    ${bar(p.pct, list.color)}
    <div class="btn-row" style="margin-top:12px">
      <button class="btn sec" data-act="${k.bulk}" data-ids="${ids.join(' ')}" data-on="${p.done === p.of ? '0' : '1'}">
        ${p.done === p.of ? 'Clear all' : k.markAll}</button>
    </div>
    <div class="hint">${h(list.note || '') || k.hint}</div>
    ${rows}
  `, { back: trailsHome });
}

export const peaksDetail = (slug) => tickDetail('peaks', slug);
export const parksDetail = (slug) => tickDetail('parks', slug);

// =================================================================== data ==


/** The state of the backup, said plainly.
 *
 *  This device is the only place the log exists, so "never exported" is a
 *  real warning and not a tidiness note. It says what changed rather than
 *  just nagging, because "4 cities since your last export" tells you how
 *  much you would actually lose.
 */
function backupLine() {
  const e = S.exportState();
  if (e.empty) return '';
  if (e.never) {
    return `<div class="warn-line">No backup yet — this phone holds the only copy.</div>`;
  }
  const when = e.days === 0 ? 'today'
             : e.days === 1 ? 'yesterday'
             : `${e.days} days ago`;
  if (!e.stale) return `<div class="tiny muted">Last exported ${when}. Up to date.</div>`;
  const what = e.changed > 0 ? `${e.changed} new ${e.changed === 1 ? 'entry' : 'entries'} since`
             : e.changed < 0 ? `${-e.changed} fewer since`
             : 'nothing new since';
  return `<div class="warn-line">Last exported ${when} — ${what}.</div>`;
}

export function dataHome() {
  const bytes = new Blob([S.toCSV()]).size;
  sheet.open('Data', `
    <div class="tiny muted" style="margin-bottom:14px">Everything lives on this device. Export a CSV to back it up or move it to another phone — the same file imports straight back.</div>

    <div class="sect-label">Backup</div>
    ${backupLine()}
    <button class="btn" data-act="export-csv"><svg viewBox="0 0 24 24"><path d="M12 3v12M8 11l4 4 4-4M5 21h14"/></svg>Export CSV${bytes ? ` · ${(bytes / 1024).toFixed(1)} KB` : ''}</button>
    <div class="btn-row"><button class="btn sec" data-act="import-csv"><svg viewBox="0 0 24 24"><path d="M12 15V3M8 7l4-4 4 4M5 21h14"/></svg>Import CSV</button></div>

    <div class="sect-label">Right now</div>
    <div class="tiny muted">${state.trips.length} trips · ${state.stops.length} cities · ${S.visitedCountries().size} countries · ${state.costs.length} cost lines</div>

    <div class="hr"></div>
    <button class="btn danger" data-act="clear-all">Erase everything</button>
    <div class="tiny muted" style="margin-top:10px;text-align:center">Export first — erasing cannot be undone.</div>
  `);
}

export function importChoice(text) {
  sheet.open('Import CSV', `
    <div class="tiny muted" style="margin-bottom:14px">How should this file be brought in?</div>
    <button class="btn" data-act="do-import" data-mode="merge">Add to what I already have</button>
    <div class="btn-row"><button class="btn sec" data-act="do-import" data-mode="replace">Replace everything</button></div>
    <div class="tiny muted" style="margin-top:14px">Replacing wipes the ${state.trips.length} trips on this device first.</div>
  `, { back: dataHome });
  sheet.setPending({ csv: text });
}

export const views = { settingsHome, trailsHome, trailDetail, peaksDetail, parksDetail, tripPicker, wishlist, addCity, confirmCity, newTrip, tripDetail, editTrip, editStop, tripsList, costsHome, costEditor, stats, dataHome, importChoice };
export const setLastMode = (m) => { lastMode = m; localStorage.setItem('atlas.lastMode', m); };
export const getLastMode = () => lastMode;
export { money, fmtKm, dist, fmtDate, today };
