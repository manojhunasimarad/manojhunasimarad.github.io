// Creator references addendum: the source inventory, the reviewed resources, and the lesson guide.
// (Running each check's code is tools/check-guide.py, which needs python3, NumPy and g++ / clang++.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resourcesFor, resourcesHTML, checkHTML, frameHTML } from '../lesson-extras.mjs';

const read = p => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const R = read('content/resources.json'), G = read('content/lesson-guide.json');
const lessonIds = new Set(read('content/lessons.json').lessons.map(l => l.id));

test('inventory keeps all 121 handles, unique, each with a known status', () => {
  assert.equal(R.inventory.length, 121);
  assert.equal(new Set(R.inventory.map(i => i.handle.toLowerCase())).size, 121);
  for (const i of R.inventory) { assert.match(i.handle, /^@[\w.\-]+$/); assert.ok(R.statuses[i.status], i.handle); }
  const sel = new Set(R.resources.filter(r => r.status === 'selected').map(r => r.handle).filter(Boolean));
  for (const i of R.inventory) assert.equal(i.status === 'selected', sel.has(i.handle), i.handle);
});

test('selected resources are fully described, direct, and point at real lessons', () => {
  const sel = R.resources.filter(r => r.status === 'selected');
  assert.ok(sel.length >= 4);
  for (const r of sel) {
    for (const k of ['id', 'title', 'url', 'creator', 'kind', 'level', 'prerequisites', 'spoken', 'code', 'why', 'verified']) assert.ok(r[k], `${r.id} needs ${k}`);
    assert.match(r.url, /^https:\/\//);
    assert.doesNotMatch(r.url, /youtube\.com\/(@|c\/|channel\/|user\/)/, 'no channel homepages');
    assert.ok(r.verified.on && r.verified.method && r.verified.examined, r.id);
    for (const l of r.lessons) assert.ok(lessonIds.has(l), `${r.id}: unknown lesson ${l}`);
    if (r.handle) assert.ok(R.inventory.some(i => i.handle === r.handle), `${r.id}: handle not in inventory`);
    if (/youtube/.test(r.url)) assert.ok(r.segment, `${r.id}: say which part to watch`);
  }
});

test('lessons show at most two selected resources, never candidates', () => {
  for (const id of lessonIds) for (const lang of ['python', 'cpp']) {
    const list = resourcesFor(R, id, lang);
    assert.ok(list.length <= 2, id);
    for (const r of list) assert.equal(r.status, 'selected');
  }
  const cands = R.resources.filter(r => r.status === 'candidate');
  assert.ok(cands.length);
  for (const c of cands) for (const l of c.lessons) for (const lang of ['python', 'cpp']) assert.ok(!resourcesFor(R, l, lang).includes(c));
  assert.deepEqual(resourcesFor(R, 'py-01', 'python').map(r => r.id), ['py-numbers-official']);
  assert.deepEqual(resourcesFor(R, 'py-01', 'cpp').map(r => r.id), ['cpp-arith-learncpp']);
});

test('resource section is closed by default, external, and says Python code is not C++', () => {
  const html = resourcesHTML(resourcesFor(R, 's2-01', 'cpp'), 'cpp');
  assert.match(html, /^<details class="ls-explore">/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /not C\+\+/);
  assert.match(html, /not counted as progress/);
  assert.doesNotMatch(html, /<iframe|<img/);
  assert.equal(resourcesHTML([], 'python'), '');
  assert.match(resourcesHTML(resourcesFor(R, 'py-01', 'python'), 'python', { online: false }), /You are offline/);
});

test('lesson guide: every pilot lesson has an outcome, a reason, and hints before the answer', () => {
  for (const [id, g] of Object.entries(G.lessons)) {
    assert.ok(lessonIds.has(id), id);
    assert.ok(g.outcome && g.why, id);
    for (const lang of ['python', 'cpp']) {
      const t = g.check[lang]; if (!t) continue;
      assert.ok(t.code && t.output && t.question && t.answer && t.hints.length >= 2, `${id}/${lang}`);
    }
    const html = checkHTML(g, 'python');
    assert.ok(html.indexOf('hint-list') < html.indexOf('ls-answer'), 'hints come before the answer');
    assert.match(html, /<details class="ls-answer">/);
    const hints = html.match(/<ol class="hint-list">(.*?)<\/ol>/s)[1];
    assert.doesNotMatch(hints, /<li>/, 'all hints start hidden');
    assert.match(frameHTML(g), /Why it matters/);
  }
  assert.match(checkHTML(G.lessons['s1-01'], 'cpp'), /This check is in Python/);
  assert.match(checkHTML(G.lessons['py-01'], 'cpp'), /data-lang="cpp"/);
});
