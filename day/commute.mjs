// Dinachari: what your scooter rides say. The phone logs each ride between home and the office (android/,
// RideService); this groups them into routes (rides that pass through mostly the same ~250 m squares are the same
// road), and learns how long each route takes depending on when you leave. Then: the best time to leave and the
// road to take, with how sure it is. Only your own rides: no traffic service, no account.
// Pure: tested in day/tests/commute.test.mjs.

const CELL = 0.0025;                 // about 250 m north-south in Bengaluru
const cell = (lat, lon) => `${Math.floor(lat / CELL)}:${Math.floor(lon / CELL)}`;

/** The squares a track passes through, with gaps between points filled in. */
export function cellsOf(pts) {
  const out = new Set();
  for (let i = 0; i < pts.length; i++) {
    const [la, lo] = pts[i];
    out.add(cell(la, lo));
    if (i) {
      const [pa, po] = pts[i - 1], steps = Math.ceil(Math.max(Math.abs(la - pa), Math.abs(lo - po)) / (CELL / 2));
      for (let s = 1; s < steps; s++) out.add(cell(pa + (la - pa) * s / steps, po + (lo - po) * s / steps));
    }
  }
  return out;
}
const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };

/** Metres between two points (haversine). */
export function metres(a, b) {
  const R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** A ride as Dinachari keeps it: its time, length, the squares it passed and a light line to draw (≤ 40 points). */
export function summarise(t) {
  const pts = (t.pts || []).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const step = Math.max(1, Math.ceil(pts.length / 40));
  const line = pts.filter((p, i) => i % step === 0 || i === pts.length - 1).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]);
  const d = new Date(t.start);
  return {
    id: String(t.id || t.start), dir: t.dir === 'home' ? 'home' : 'office', start: t.start, end: t.end, dist: Math.round(t.dist || 0),
    mins: Math.round((t.end - t.start) / 60000), depart: d.getHours() * 60 + d.getMinutes(), wd: d.getDay(),
    cells: [...cellsOf(pts)].join(','), line
  };
}

/** Routes per direction: each ride gets a route id (the first ride of its group) and a name, A, B, C… */
export function routes(rides, names = {}) {
  const groups = { office: [], home: [] }, out = [];
  for (const r of [...rides].sort((a, b) => a.start - b.start)) {
    const cs = new Set(String(r.cells || '').split(',').filter(Boolean));
    const list = groups[r.dir] || (groups[r.dir] = []);
    let best = null, bestJ = 0;
    for (const g of list) { const j = jaccard(cs, g.cells); if (j > bestJ) { bestJ = j; best = g; } }
    if (!best || bestJ < 0.5) { best = { id: r.id, cells: cs, n: 0, letter: String.fromCharCode(65 + list.length) }; list.push(best); }
    best.n++;
    out.push({ ...r, route: best.id, routeName: names[best.id] || `Route ${best.letter}` });
  }
  return out;
}

const quant = (xs, q) => { const a = [...xs].sort((p, z) => p - z); if (!a.length) return null; const i = (a.length - 1) * q, lo = Math.floor(i); return Math.round(a[lo] + (a[Math.ceil(i)] - a[lo]) * (i - lo)); };
const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * The analysis for one direction. rides: from routes(). arriveBy: minute of the day to be at the office (to office),
 * or null (going home: just the quickest). Returns the routes, 15-minute departure windows, and a recommendation
 * once there are at least 6 rides (sure: 'rough' under 12, 'good' after).
 */
export function analyse(rides, dir, arriveBy = null) {
  const rs = rides.filter(r => r.dir === dir && r.mins > 2 && r.mins < 180);
  const byRoute = {};
  for (const r of rs) (byRoute[r.route] || (byRoute[r.route] = [])).push(r);
  const routeList = Object.values(byRoute).map(g => ({ id: g[0].route, name: g[0].routeName, n: g.length,
    median: quant(g.map(r => r.mins), 0.5), p80: quant(g.map(r => r.mins), 0.8), km: Math.round(quant(g.map(r => r.dist), 0.5) / 100) / 10 }))
    .sort((a, b) => b.n - a.n);
  const buckets = {};
  for (const r of rs) { const b = Math.floor(r.depart / 15) * 15; (buckets[b] || (buckets[b] = [])).push(r); }
  const windows = Object.entries(buckets).map(([b, g]) => {
    const byR = {};
    for (const r of g) (byR[r.route] || (byR[r.route] = [])).push(r.mins);
    const best = Object.entries(byR).map(([id, ms]) => ({ id, n: ms.length, median: quant(ms, 0.5) })).sort((a, z) => a.median - z.median)[0];
    return { from: +b, label: hm(+b), n: g.length, median: quant(g.map(r => r.mins), 0.5), p80: quant(g.map(r => r.mins), 0.8), bestRoute: best && best.id };
  }).sort((a, b) => a.from - b.from);
  const need = Math.max(0, 6 - rs.length);
  let rec = null;
  if (!need) {
    const ok = windows.filter(w => w.n >= 2 && (arriveBy == null || w.from + 7 + w.p80 <= arriveBy));
    const pick = ok.sort((a, b) => a.median - b.median || b.from - a.from)[0];
    if (pick) {
      const worst = windows.filter(w => w.n >= 2).sort((a, b) => b.median - a.median)[0];
      const route = routeList.find(r => r.id === pick.bestRoute);
      rec = { leave: pick.label, from: pick.from, median: pick.median, p80: pick.p80, route: route ? route.name : '', saves: worst ? worst.median - pick.median : 0,
        worst: worst ? worst.label : '', sure: rs.length >= 12 ? 'good' : 'rough' };
    }
  }
  return { dir, n: rs.length, need, routes: routeList, windows, rec, points: rs.map(r => ({ depart: r.depart, mins: r.mins, route: r.route, id: r.id })) };
}

/** One sentence for the plan and the voice. */
export function advice(a) {
  if (!a || a.need) return a ? `${a.need} more ride${a.need === 1 ? '' : 's'} ${a.dir === 'office' ? 'to the office' : 'home'} and Dinachari can suggest the best time and road.` : '';
  if (!a.rec) return 'Not enough rides at the same times yet to compare.';
  const r = a.rec;
  return `${a.dir === 'office' ? 'To the office' : 'Home'}: leave around ${r.leave}${r.route ? ' by ' + r.route : ''}, usually ${r.median} min (8 times in 10 within ${r.p80}).` +
    (r.saves >= 5 ? ` Leaving around ${r.worst} it is usually ${r.saves} min longer.` : '') + (r.sure === 'rough' ? ' Still learning: more rides make this surer.' : '');
}

/** A ride as GPX, for Google Earth, OsmAnd or your own notebook. */
export function toGpx(t) {
  const pts = (t.pts || []).map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] ? `<time>${new Date(p[2]).toISOString()}</time>` : ''}</trkpt>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Dinachari" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Ride to ${t.dir} ${new Date(t.start).toISOString()}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
}
/** All rides as CSV (one row per ride), for a notebook. */
export function toCsv(rides) {
  return 'id,dir,start,end,minutes,depart,weekday,metres,route\n' + rides.map(r => [r.id, r.dir, new Date(r.start).toISOString(), new Date(r.end).toISOString(), r.mins, hm(r.depart), r.wd, r.dist, r.routeName || ''].join(',')).join('\n') + '\n';
}
