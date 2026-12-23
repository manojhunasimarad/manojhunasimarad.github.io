process.env.TZ = 'Asia/Kolkata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarise, routes, analyse, advice, cellsOf, metres, toGpx, toCsv } from '../commute.mjs';

// Two roads from home (12.95, 77.70) to the office (13.04, 77.62): A via the west, B via the north.
const home = [12.95, 77.70], office = [13.04, 77.62];
const road = via => { const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; const [la, lo] = t < 0.5 ? [home[0] + (via[0] - home[0]) * t * 2, home[1] + (via[1] - home[1]) * t * 2] : [via[0] + (office[0] - via[0]) * (t - 0.5) * 2, via[1] + (office[1] - via[1]) * (t - 0.5) * 2]; pts.push([la, lo]); } return pts; };
const A = road([12.96, 77.62]), B = road([13.04, 77.70]);
const ride = (day, hh, mm, mins, pts, dir = 'office') => {
  const start = new Date(`2026-12-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`).getTime();
  return summarise({ id: String(start), dir, start, end: start + mins * 60000, dist: 14000, pts: (dir === 'home' ? [...pts].reverse() : pts).map((p, i) => [...p, start + i * 60000, 8]) });
};

test('summarise: departure, minutes, the squares and a light line', () => {
  const r = ride(1, 8, 10, 32, A);
  assert.equal(r.depart, 8 * 60 + 10); assert.equal(r.mins, 32); assert.equal(r.wd, 2); assert.ok(r.line.length <= 41);
  assert.ok(r.cells.split(',').length > 20, 'gaps between points are filled');
  assert.ok(Math.abs(metres([12.95, 77.70], [13.04, 77.62]) - 13240) < 300);
  assert.ok(cellsOf([[12.95, 77.70]]).size === 1);
});

test('routes: rides on the same road group together, a different road is a new route', () => {
  const rs = routes([ride(1, 8, 10, 32, A), ride(2, 8, 12, 31, A), ride(3, 8, 40, 45, B), ride(4, 16, 5, 35, A, 'home')], { });
  assert.deepEqual(rs.map(r => r.routeName), ['Route A', 'Route A', 'Route B', 'Route A']);
  assert.equal(rs[0].route, rs[1].route); assert.notEqual(rs[0].route, rs[2].route);
  assert.equal(routes([ride(1, 8, 10, 32, A)], { [ride(1, 8, 10, 32, A).id]: 'Old Airport Road' })[0].routeName, 'Old Airport Road');
});

test('analyse: the best time to leave and the road, once there are enough rides', () => {
  const few = analyse(routes([ride(1, 8, 10, 32, A)]), 'office', 9 * 60);
  assert.equal(few.need, 5); assert.equal(few.rec, null); assert.match(advice(few), /^5 more rides to the office/);
  const rides = routes([
    ride(1, 8, 5, 30, A), ride(2, 8, 8, 32, A), ride(3, 8, 10, 31, A), ride(7, 8, 35, 44, A), ride(8, 8, 37, 47, A),
    ride(9, 8, 38, 38, B), ride(10, 8, 36, 39, B), ride(14, 8, 12, 33, A)
  ]);
  const a = analyse(rides, 'office', 9 * 60);
  assert.equal(a.n, 8); assert.equal(a.routes.length, 2);
  assert.equal(a.rec.leave, '08:00'); assert.equal(a.rec.median, 32); assert.equal(a.rec.route, 'Route A'); assert.equal(a.rec.sure, 'rough');
  assert.ok(a.rec.saves >= 8); assert.equal(a.rec.worst, '08:30');
  const w830 = a.windows.find(w => w.label === '08:30');
  assert.equal(a.routes.find(r => r.id === w830.bestRoute).name, 'Route B', 'later, the other road is quicker');
  assert.match(advice(a), /^To the office: leave around 08:00 by Route A, usually 32 min/);
  // arrive-by: nothing that arrives in time is recommended
  assert.equal(analyse(rides, 'office', 8 * 60 + 20).rec, null);
});

test('exports: GPX for a ride, CSV for all', () => {
  const g = toGpx({ dir: 'office', start: 0, pts: [[12.9, 77.6, 1000]] });
  assert.match(g, /<trkpt lat="12.9" lon="77.6"><time>1970-01-01T00:00:01.000Z<\/time><\/trkpt>/);
  const csv = toCsv(routes([ride(1, 8, 10, 32, A)]));
  assert.match(csv.split('\n')[1], /,office,.*,32,08:10,2,14000,Route A$/);
});
