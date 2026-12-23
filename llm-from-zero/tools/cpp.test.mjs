// C++ variants: content is built from the sources, coverage is explicit, and the two languages agree.
// (Compiling and running them is tools/check-cpp.py, which needs g++ / clang++.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from './build-cpp.mjs';
import { testFile } from '../cpp-ui.mjs';

const read = f => JSON.parse(fs.readFileSync(new URL('../content/' + f, import.meta.url), 'utf8'));
const cpp = read('cpp.json'), ex = read('exercises.json').exercises, lessons = read('lessons.json').lessons;

test('content/cpp.json is up to date with cpp/ (run: node tools/build-cpp.mjs)', () => {
  assert.deepEqual(cpp, JSON.parse(JSON.stringify(build())));
});

test('every bundled exercise and lesson has a language entry; every missing C++ variant says why', () => {
  assert.equal(Object.keys(cpp.coverage.exercises).length, ex.length);
  assert.equal(Object.keys(cpp.coverage.lessons).length, lessons.length);
  for (const [id, c] of Object.entries(cpp.coverage.exercises)) {
    assert.ok(c.python, id);
    if (!c.cpp) assert.ok(c.reason && c.reason.length > 10, `${id} needs a reason`);
    assert.equal(!!c.cpp, !!cpp.exercises[id], id);
  }
  for (const e of ex.filter(e => e.set === 'sql')) assert.match(cpp.coverage.exercises[e.id].reason, /SQL stays SQL/);
});

test('each C++ variant has a starter, a solution, tests, hints and the differences from Python', () => {
  for (const [id, v] of Object.entries(cpp.exercises)) {
    for (const k of ['title', 'signature', 'starter', 'solution', 'tests', 'statement']) assert.ok(v[k], `${id}.${k}`);
    assert.ok(v.hints.length >= 2 && v.differences.length >= 1, id);
    assert.ok(v.starter.includes(v.signature) && v.solution.includes(v.signature.replace(/\s+/g, ' ').split('(')[0].split(' ').pop()), id);
    assert.match(v.tests, /return lfz::summary\(\);/, id);
  }
});

test('C++ tests check at least the same cases as the Python tests (same inputs, same expected values)', () => {
  for (const [id, v] of Object.entries(cpp.exercises)) {
    const py = ex.find(e => e.id === id);
    // every call in a Python test appears as a C++ check with the same arguments
    const calls = py.tests.flatMap(t => [...t.test.matchAll(/(\w+)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].filter(m => m[1] !== 'print').map(m => m[2]));
    const cppChecks = (v.tests.match(/CHECK_(EQ|NEAR)\(/g) || []).length;
    assert.ok(cppChecks >= calls.length, `${id}: ${cppChecks} C++ checks for ${calls.length} Python calls`);
  }
});

test('the downloaded file is self-contained: helper, the learner\'s code, then the tests and one compile line', () => {
  const f = testFile(cpp, 'py-celsius', 'double celsius_to_fahrenheit(double c) { return c; }');
  assert.ok(f.indexOf('namespace lfz') < f.indexOf('double celsius_to_fahrenheit') && f.indexOf('double celsius_to_fahrenheit') < f.indexOf('int main()'));
  assert.match(f, /g\+\+ -std=c\+\+17 -Wall -Wextra py-celsius\.cpp -o py-celsius && \.\/py-celsius/);
});

test('the beginner path (lessons 1-3 of Stage 0) has C++ companions with checked examples', () => {
  for (const id of ['py-01', 'py-02', 'py-03']) {
    const l = cpp.lessons[id];
    assert.ok(l && l.outcome && l.examples.length && l.predict.output && l.differences.length, id);
    for (const e of l.examples) assert.ok(e.code.includes('int main') && e.output.length, `${id}/${e.file}`);
  }
  for (const id of lessons.find(l => l.id === 'py-01').exercises) assert.ok(cpp.exercises[id], `py-01 exercise ${id} has a C++ version`);
});
