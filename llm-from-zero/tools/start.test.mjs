// The way in: start choice, Continue, beginner order, and syncing the learner's choices and C++ drafts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { needsStart, continueTarget, nextLesson, mergePrefs, readPrefs, emptyPrefs, beginnerNow } from '../start.mjs';
const getFrom = o => k => (k in o ? JSON.stringify(o[k]) : null);

test('first visit is detected from the absence of any earlier learning on this device', () => {
  assert.equal(needsStart(getFrom({}), {}), true);
  assert.equal(needsStart(getFrom({ 'lfz-start-v1': { route: 'coder' } }), {}), false);
  assert.equal(needsStart(getFrom({}), { topics: { python: {} } }), false, 'an existing learner never sees the start choice by surprise');
  assert.equal(needsStart(getFrom({ 'lfz-solved-v1': { ids: { 'py-celsius': 1 } } }), {}), false);
});

test('Continue names the exact last page from the past 14 days', () => {
  const now = Date.UTC(2026, 11, 2);
  const get = getFrom({ 'lfz-nav-recent': [{ to: 's:#lesson/py-02', label: 'Conditions and loops', section: 'Lessons', at: now - 864e5 }] });
  assert.deepEqual(continueTarget(get, now), { to: 's:#lesson/py-02', label: 'Conditions and loops', section: 'Lessons' });
  assert.equal(continueTarget(get, now + 20 * 864e5), null);
});

test('the next lesson in a topic is the first one with unsolved exercises', () => {
  const lessons = new Map([['a', { id: 'a', title: 'A', exercises: ['x'] }], ['b', { id: 'b', title: 'B', exercises: ['y'] }]]);
  assert.equal(nextLesson({ lessons: ['a', 'b'] }, lessons, {}).id, 'a');
  assert.equal(nextLesson({ lessons: ['a', 'b'] }, lessons, { x: 1 }).id, 'b');
  assert.equal(nextLesson({ lessons: ['a', 'b'] }, lessons, { x: 1 }).n, 2);
});

test('a beginner works on Python first until its exercises are solved', () => {
  const graph = { nodes: [{ id: 'git' }, { id: 'python', practice: ['p1', 'p2'] }] };
  assert.equal(beginnerNow(getFrom({ 'lfz-start-v1': { route: 'beginner' } }), graph).id, 'python');
  assert.equal(beginnerNow(getFrom({ 'lfz-start-v1': { route: 'coder' } }), graph), null);
  assert.equal(beginnerNow(getFrom({ 'lfz-start-v1': { route: 'beginner' }, 'lfz-solved-v1': { ids: { p1: 1, p2: 1 } } }), graph), null);
});

test('syncing two devices keeps the newest C++ draft per exercise and loses nothing', () => {
  const phone = readPrefs(getFrom({ 'lfz-lang-v1': 'cpp', 'lfz-start-v1': { route: 'beginner', at: 5 },
    'lfz-cpp-v1': { version: 1, drafts: { 'py-celsius': { code: 'phone', updated: 10 }, 'py-even': { code: 'only phone', updated: 3 } }, downloads: { 'py-celsius': 1 }, local: {}, solution: {} } }));
  const laptop = readPrefs(getFrom({ 'lfz-lang-v1': 'python', 'lfz-start-v1': { route: 'coder', at: 9 },
    'lfz-cpp-v1': { version: 1, drafts: { 'py-celsius': { code: 'laptop', updated: 20 } }, downloads: { 'py-celsius': 3 }, local: { 'py-celsius': { passed: true, at: 21, kind: 'self-reported' } }, solution: { 'py-celsius': 22 } } }));
  const m = mergePrefs(phone, laptop);
  assert.equal(m.cpp.drafts['py-celsius'].code, 'laptop');
  assert.equal(m.cpp.drafts['py-even'].code, 'only phone');
  assert.equal(m.cpp.downloads['py-celsius'], 3);
  assert.equal(m.cpp.local['py-celsius'].kind, 'self-reported');
  assert.equal(m.start.route, 'coder', 'the newest start choice wins');
  assert.equal(m.lang, 'cpp', 'this device keeps its own language choice when it has one');
  assert.deepEqual(mergePrefs(emptyPrefs(), null).cpp.drafts, {});
});

test('Continue skips a place saved while an error screen was showing', () => {
  const now = Date.now();
  const get = getFrom({ 'lfz-nav-recent': [
    { to: 'p:#/ex/py-celsius', label: 'The app could not start', section: 'Exercises', at: now - 1000 },
    { to: 's:#lesson/py-01', label: 'Values, variables and arithmetic', section: 'Lessons', at: now - 5000 }
  ] });
  assert.equal(continueTarget(get, now).label, 'Values, variables and arithmetic');
});
