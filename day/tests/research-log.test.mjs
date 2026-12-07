import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RL from '../research-log.mjs';

const data = JSON.parse(readFileSync(new URL('../research-log.json', import.meta.url), 'utf8'));

test('research log: the data file is well formed (fix the lines listed)', () => {
  assert.deepEqual(RL.check(data), []);
});

test('research log: problems in an entry are named', () => {
  const bad = { sessions: [{ id: 'a', date: '7-12-2026', topic: '', phases: [{ name: 'P', steps: [{}] }], claims: [{ text: 'x', status: 'maybe' }], sources: [{ title: 'y', url: 'http://x' }] },
    { id: 'a', date: '2026-12-08', topic: 't', phases: [] }] };
  const out = RL.check(bad).join('\n');
  for (const want of ['"date" must be YYYY-MM-DD', 'needs a "topic"', 'needs a "title"', '"status" must be', 'must start with https://', 'the id is used twice']) assert.match(out, new RegExp(want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('research log: newest day first, sessions in a day newest first', () => {
  const days = RL.byDay({ sessions: [{ id: 'a', date: '2026-12-07', n: 1 }, { id: 'c', date: '2026-12-08', n: 1 }, { id: 'b', date: '2026-12-07', n: 2 }] });
  assert.deepEqual(days.map(d => [d.date, d.sessions.map(s => s.id)]), [['2026-12-08', ['c']], ['2026-12-07', ['b', 'a']]]);
});

test('research log: the page shows every part of a session, escaped', () => {
  const html = RL.view({ rlog: data });
  for (const want of ['Research log', 'Next step', 'Phase 1', 'Correction', 'Terms learned', 'Claims', 'Sources', 'Learning-style profile', 'arxiv.org/abs/2510.03847']) assert.ok(html.includes(want), want);
  const x = RL.view({ rlog: { sessions: [{ id: 'z', date: '2026-12-09', topic: '<img src=x onerror=alert(1)>', phases: [] }] } });
  assert.ok(!x.includes('<img') && x.includes('&lt;img'));
  assert.match(RL.view({ rlog: null, rlogErr: 'offline' }), /Try again/);
});
