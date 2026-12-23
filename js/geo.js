// ---------------------------------------------------------------------------
// City lookup. A bundled GeoNames index (34k cities over 15k people, sorted by
// population) gives instant offline autocomplete; Nominatim is an opt-in
// fallback for smaller places, cached in localStorage so repeats stay offline.
// ---------------------------------------------------------------------------

let CITIES = [];       // {name, region, adm1, cc, lat, lon, norm}
let COUNTRY_NAMES = {};

export const norm = (s) => s.toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export async function loadGeo() {
  const [tsv, names] = await Promise.all([
    fetch('data/cities.txt').then(r => r.text()),
    fetch('data/country-names.json').then(r => r.json())
  ]);
  COUNTRY_NAMES = names;
  CITIES = tsv.split('\n').map(line => {
    const [name, region, adm1, cc, lat, lon] = line.split('\t');
    return { name, region: region || '', adm1: adm1 || '', cc, lat: +lat, lon: +lon, norm: norm(name) };
  }).filter(c => c.name && isFinite(c.lat));
  // user-added places from past Nominatim lookups
  CITIES.push(...customPlaces());
}

export const countryName = (cc) => COUNTRY_NAMES[cc] || cc || '';
export const allCountryNames = () => COUNTRY_NAMES;

export function flag(cc) {
  if (!cc || cc.length !== 2 || !/^[A-Za-z]{2}$/.test(cc)) return '🏳️';
  return String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1f1a5 + c.charCodeAt(0)));
}

/** Instant local search. Prefix matches first, then word-start, then substring. */
export function searchCities(q, limit = 25) {
  const n = norm(q);
  if (n.length < 2) return [];
  const pre = [], word = [], sub = [];
  for (let i = 0; i < CITIES.length; i++) {
    const c = CITIES[i];
    const at = c.norm.indexOf(n);
    if (at < 0) continue;
    if (at === 0) pre.push(c);
    else if (c.norm[at - 1] === ' ') word.push(c);
    else sub.push(c);
    if (pre.length >= limit) break;
  }
  return [...pre, ...word, ...sub].slice(0, limit);
}

/**
 * Find the US state code for a city logged before state codes existed.
 * Matches on name, and on the region name too when we have one, so that
 * "Portland, Oregon" and "Portland, Maine" don't get confused.
 */
export function lookupState(cityName, regionName) {
  const n = norm(cityName);
  const r = regionName ? norm(regionName) : '';
  let loose = '';
  for (const c of CITIES) {
    if (c.cc !== 'US' || !c.adm1 || c.norm !== n) continue;
    if (r && norm(c.region) === r) return c.adm1;   // exact match wins
    if (!loose) loose = c.adm1;                     // first (largest) otherwise
  }
  return r ? '' : loose;
}

export const label = (c) => [c.name, c.region && c.region !== c.name ? c.region : null, countryName(c.cc)]
  .filter(Boolean).join(', ');

// --------------------------------------------------- Nominatim fallback ----
const CUSTOM_KEY = 'atlas.custom-places';

function customPlaces() {
  try { return (JSON.parse(localStorage.getItem(CUSTOM_KEY)) || []).map(c => ({ ...c, norm: norm(c.name) })); }
  catch { return []; }
}

export function rememberPlace(c) {
  try {
    const list = JSON.parse(localStorage.getItem(CUSTOM_KEY)) || [];
    if (!list.some(x => x.name === c.name && x.cc === c.cc)) {
      list.push({ name: c.name, region: c.region, adm1: c.adm1 || '', cc: c.cc, lat: c.lat, lon: c.lon });
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
    }
    if (!CITIES.some(x => x.name === c.name && x.cc === c.cc)) CITIES.push({ ...c, norm: norm(c.name) });
  } catch { /* storage full — not fatal */ }
}

// Nominatim gives a state name, not a code — map it back for the US.
let US_STATE_CODES = null;
function usStateCode(name) {
  if (!name) return '';
  if (!US_STATE_CODES) {
    US_STATE_CODES = new Map();
    CITIES.forEach(c => { if (c.cc === 'US' && c.region && c.adm1) US_STATE_CODES.set(norm(c.region), c.adm1); });
  }
  return US_STATE_CODES.get(norm(name)) || '';
}

export async function searchOnline(q, signal) {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&q=' + encodeURIComponent(q);
  const res = await fetch(url, { signal, headers: { 'Accept': 'application/json' } });
  if (!res.ok) throw new Error('Lookup failed (' + res.status + ')');
  const data = await res.json();
  return data.map(d => {
    const a = d.address || {};
    return {
      name: a.city || a.town || a.village || a.hamlet || a.municipality || (d.name || d.display_name.split(',')[0]),
      region: a.state || a.county || a.region || '',
      cc: (a.country_code || '').toUpperCase(),
      adm1: (a.country_code || '').toUpperCase() === 'US' ? usStateCode(a.state) : '',
      lat: +(+d.lat).toFixed(4),
      lon: +(+d.lon).toFixed(4),
      online: true
    };
  }).filter(c => c.name && c.cc);
}
