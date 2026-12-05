import test from 'node:test';
import assert from 'node:assert/strict';
import * as Se from '../session.mjs';
import * as Q from '../sql-tasks.mjs';
import * as R from '../research.mjs';
import { BY_ID } from '../learn-index.mjs';

test('every session length adds up exactly, five stages in order', () => {
  for (const m of Se.LENGTHS) { const p = Se.plan(m); assert.equal(p.stages.reduce((a, s) => a + s.secs, 0), m * 60); assert.deepEqual(p.stages.map(s => s.id), ['recall', 'learn', 'practise', 'explain', 'close']); p.stages.forEach(s => assert.ok(s.secs >= 15)); }
});
test('spacing: right moves out 1, 3, 7, 14, 30 days; wrong comes back tomorrow', () => {
  let r = null; const due = [];
  for (let i = 0; i < 6; i++) { r = Se.schedule(r, true, '2026-12-05'); due.push(r.due); }
  assert.deepEqual(due, ['2026-12-06', '2026-12-08', '2026-12-12', '2026-12-19', '2027-01-04', '2027-01-04']);
  assert.equal(Se.schedule(r, false, '2026-12-05').due, '2026-12-06');
});
test('day one is a pre-test on the idea about to be learned; later, due ideas come first', () => {
  const a = Se.pick({ goal: 'sql', mins: 10, today: '2026-12-05' });
  assert.equal(a.learn.id, 'x-sql-basics'); assert.ok(a.pretest); assert.equal(a.recall[0].concept.id, 'x-sql-basics'); assert.ok(a.task);
  const srs = new Map([['s1-grain', { due: '2026-12-01', step: 1 }], ['x-sql-basics', { due: '2026-12-20', step: 2 }]]);
  const b = Se.pick({ goal: 'sql', mins: 10, today: '2026-12-05', srs, learned: new Set(['x-sql-basics']) });
  assert.equal(b.learn.id, 's6-window'); assert.equal(b.recall[0].concept.id, 's1-grain'); assert.equal(b.recall.length, 2); assert.ok(!b.pretest);
});
test('every goal, task and deeper link points at something real', () => {
  for (const g of Se.GOALS) g.order.forEach(id => assert.ok(BY_ID.has(id), g.id + ' ' + id));
  for (const t of Q.TASKS) { t.c.forEach(id => assert.ok(BY_ID.has(id), t.id + ' ' + id)); assert.ok(t.hints.length >= 2 && /^(WITH|SELECT)/.test(t.sql)); }
  const d = Se.deeper(BY_ID.get('s6-window')); assert.deepEqual(d.map(x => x.id), ['oreilly', 'udemy', 'linkedin']); d.forEach(x => assert.match(x.url, /^https:\/\//));
});
test('result comparison: column count, row count, values and order', () => {
  const w = { cols: ['a', 'b'], rows: [[1, 'x'], [2, 'y']] };
  assert.ok(Q.compare({ cols: ['p', 'q'], rows: [[2, 'y'], [1, 'x']] }, w).ok, 'order free unless asked');
  assert.ok(!Q.compare({ cols: ['p', 'q'], rows: [[2, 'y'], [1, 'x']] }, w, true).ok);
  assert.match(Q.compare({ cols: ['a'], rows: [[1], [2]] }, w).why, /1 column/);
  assert.ok(Q.compare({ cols: ['a', 'b'], rows: [[1.0000001, 'x'], [2, 'y']] }, w).ok, 'float noise ignored');
});
test('research: stages count only your own notes, and the brief never fills gaps for you', () => {
  const p = { f: { title: 'FedAvg', why: 'guide', question: 'non-IID drop?' }, t: {} };
  assert.equal(R.progress(p), 1);
  const b = R.brief(p, '2026-12-05');
  assert.ok(b.includes('# Reading brief: FedAvg') && b.includes('non-IID drop?') && b.includes('_(not written yet)_'));
  const all = { f: Object.fromEntries(R.FIELDS.map(k => [k, 'x'])), t: Object.fromEntries(R.STAGES.find(s => s.id === 'replicate').ticks.map(([k]) => [k, true])) };
  all.f.title = 'T'; assert.equal(R.progress(all), R.STAGES.length);
  R.STARTERS.forEach(s => assert.match(s.link, /^https:\/\/arxiv\.org\/abs\/\d{4}\.\d{5}$/));
  const html = R.view({ papers: [{ id: 'paper:a', ...p }], ui: { paper: 'paper:a' }, today: '2026-12-05', dopen: new Set() });
  for (const t of ['section', 'details', 'article', 'table']) assert.equal((html.match(new RegExp('<' + t + '[ >]', 'g')) || []).length, (html.match(new RegExp('</' + t + '>', 'g')) || []).length, t);
});
