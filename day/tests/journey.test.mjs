import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as J from '../journey.mjs';
import * as JV from '../journey-view.mjs';

const rd = p => JSON.parse(readFileSync(new URL('../..' + p, import.meta.url)));
const data = { graph: rd(J.SRC.graph), projects: rd(J.SRC.projects).projects, roles: rd(J.SRC.roles).roles };
const ix = J.index(data.graph.nodes);

test('every bridge, build target, role target and past tie names a real idea', () => {
  for (const id of Object.keys(J.BRIDGES)) assert.ok(ix.byId.has(id), 'bridge ' + id);
  for (const b of J.BUILDS) assert.ok(ix.byId.has(b.target), 'build ' + b.id);
  for (const [r, ids] of Object.entries(J.ROLE_TARGETS)) { assert.ok(data.roles.some(x => x.id === r), 'role ' + r); ids.forEach(id => assert.ok(ix.byId.has(id), r + ' ' + id)); }
  for (const p of J.PAST) p.ties.forEach(id => assert.ok(ix.byId.has(id), p.title + ' ' + id));
  for (const n of data.graph.nodes) assert.ok(J.LANES.some(l => l.group === n.group), 'lane for ' + n.group);
});

test('the next idea is ready, explained, and moves on as ideas are proven', () => {
  const fresh = J.model(data, { topics: {} }, { today: '2026-12-05' });
  assert.equal(fresh.next.id, 'python', 'from nothing, Python opens the most doors');
  assert.match(fresh.why, /needs nothing first/);
  const later = J.model(data, { topics: { python: { status: 'demonstrated' }, linear: { status: 'learning', updated: 5 } } }, { today: '2026-12-05' });
  assert.equal(later.next.id, 'linear', 'a started idea comes first');
  assert.match(later.why, /already started/);
  assert.equal(later.status.get('calculus'), 'locked');
});

test('focus lights ancestors and descendants; a track limits what is shown', () => {
  const m = J.model(data, { topics: {} }, { today: '2026-12-05', focus: 'transformer', track: 'rag-project' });
  assert.ok(m.ups.has('attention') && m.ups.has('python'));
  assert.ok(m.downs.has('pretraining') && !m.downs.has('python'));
  assert.ok(m.visible.has('rp-capstone') && !m.visible.has('de-kafka'));
});

test('the layout puts every idea right of what it needs, without overlaps', () => {
  const L = J.layout(data.graph.nodes, ix), seen = new Set();
  for (const n of data.graph.nodes) {
    const p = L.pos.get(n.id); for (const q of n.needs) assert.ok(L.pos.get(q).x < p.x, `${q} before ${n.id}`);
    const k = p.x + ',' + p.y; assert.ok(!seen.has(k), 'overlap at ' + k); seen.add(k);
  }
});

test('build and show ticks count, and the page draws balanced, escaped markup', () => {
  const m = J.model(data, { topics: { python: { status: 'demonstrated' } } }, { today: '2026-12-05', ticks: new Set(['etl:b0', 'etl:s1']), focus: 'rag' });
  assert.deepEqual([m.stages.build.got, m.stages.show.got], [1, 1]);
  const html = JV.journey({ j: m, jlayout: J.layout(data.graph.nodes, m.ix), jAnim: true, learnDeck: '<section class="block">deck</section>', dopen: new Set() });
  const n = re => (html.match(re) || []).length;
  for (const t of ['section', 'details', 'article', 'svg', 'ol', 'ul']) assert.equal(n(new RegExp('<' + t + '[ >]', 'g')), n(new RegExp('</' + t + '>', 'g')), t + ' balanced');
  assert.equal(n(/class="n /g), data.graph.nodes.length, 'every idea is on the map');
  assert.equal(n(/data-act="jtick"[^>]*checked/g), 2);
  assert.ok(html.includes('you are here') && html.includes('j-panel') && html.includes('deck'));
  assert.ok(!/\[object|undefined|NaN/.test(html));
  assert.ok(JV.todayCard({ j: m }).includes('Chapter 3'));
});
