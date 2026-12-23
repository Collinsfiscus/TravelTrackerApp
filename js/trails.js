// ---------------------------------------------------------------------------
// Long-distance trails and peak lists.
//
// The geometry is big (about 340 KB) and most sessions never ask for it, so
// it is fetched the first time the layer is switched on rather than at boot.
// Your progress is stored as a list of section ids in store.js, never as
// geometry, so the trail data can be corrected upstream without touching it.
// ---------------------------------------------------------------------------
import * as S from './store.js';

const SRC = 'data/trails.json';

let data = null;          // { trails: [...], peaks: [...] }
let loading = null;       // in-flight promise, so two callers share one fetch
let failed = false;

export const loaded = () => !!data;
export const loadFailed = () => failed;
export const trails = () => (data ? data.trails : []);
export const peakLists = () => (data ? data.peaks : []);

/** Fetch the trail file once. Resolves to true when the data is usable. */
export function ensureTrails(onReady) {
  if (data) return Promise.resolve(true);
  if (!loading) {
    loading = fetch(SRC)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(d => { data = d; failed = false; return true; })
      .catch(e => { console.warn('trail data unavailable', e); failed = true; return false; })
      .finally(() => { loading = null; });
  }
  return loading.then(ok => { if (ok && onReady) onReady(); return ok; });
}

export const trailBySlug = (slug) => trails().find(t => t.slug === slug) || null;
export const peakListBySlug = (slug) => peakLists().find(p => p.slug === slug) || null;

/** Miles walked and sections done on one trail. */
export function trailProgress(trail) {
  let mi = 0, done = 0;
  trail.sections.forEach(s => { if (S.isHiked(s.id)) { mi += s.mi; done++; } });
  return { mi: Math.round(mi * 10) / 10, done, of: trail.sections.length,
           pct: trail.total_mi ? mi / trail.total_mi * 100 : 0 };
}

export function peakProgress(list) {
  const done = list.items.filter(p => S.isSummited(p.id)).length;
  return { done, of: list.items.length, pct: list.items.length ? done / list.items.length * 100 : 0 };
}

/** Sections of a trail grouped into the states they run through, in order. */
export function byState(trail) {
  const out = [];
  trail.sections.forEach(s => {
    const last = out[out.length - 1];
    if (last && last.st === s.st) last.sections.push(s);
    else out.push({ st: s.st, sections: [s] });
  });
  return out;
}

/** Every section id on every trail, for the dashboard's totals. */
export function allProgress() {
  return {
    trails: trails().map(t => ({ trail: t, ...trailProgress(t) })),
    peaks: peakLists().map(p => ({ list: p, ...peakProgress(p) }))
  };
}
