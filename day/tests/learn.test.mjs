import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, MODES, textFor, c } from '../learn.mjs';
import { CONCEPTS, BY_ID, STEPS } from '../learn-index.mjs';
import { GROUPS } from '../prep.mjs';

// Every concept section of docs/steps/STEP-NN-*.md in the ETL repo: the ### 1.x headings (count per step), plus
// section 3.3 of step 10. A concept's src is '<step>.<x>' for heading 1.x. Adding a section to the repo means
// adding it here and writing its concept: nothing is silently left out.
const SECTION_COUNT = { 1: 9, 2: 6, 3: 7, 4: 7, 5: 7, 6: 4, 7: 8, 8: 5, 9: 6, 10: 4, 11: 5 };
const WANT = [...Object.entries(SECTION_COUNT).flatMap(([n, count]) => Array.from({ length: count }, (_, i) => `${n}:${n}.${i + 1}`)), '10:3.3'];
const text = id => { const k = BY_ID.get(id); return [k.plain, k.eli5, k.cheeky, k.q, ...k.o, k.why, k.say, k.risk].join(' '); };

test('every concept is well formed: three different styles, three options, one right answer', () => {
  assert.deepEqual(validate(CONCEPTS), []);
});

test('every section of every step note has a concept, and nothing points at a section that does not exist', () => {
  const have = new Set(CONCEPTS.filter(k => k.step <= 11).map(k => `${k.step}:${k.src}`));
  const want = WANT;
  assert.deepEqual(want.filter(w => !have.has(w)), [], 'sections without a concept');
  assert.deepEqual([...have].filter(h => !want.includes(h)), [], 'concepts for sections that are not in the notes');
});

test('every step 1 to 11 and the extras are present, in order', () => {
  assert.deepEqual(STEPS.map(s => s.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const s of STEPS) assert.ok(s.items.length > 0, 'step ' + s.n);
  assert.equal(CONCEPTS.length, 81);
});

test('the three styles are different texts and the toggle picks the right one', () => {
  assert.deepEqual(MODES.map(m => m.id), ['plain', 'eli5', 'cheeky']);
  const k = CONCEPTS[0];
  assert.equal(textFor(k, 'plain'), k.plain); assert.equal(textFor(k, 'eli5'), k.eli5); assert.equal(textFor(k, 'cheeky'), k.cheeky);
  assert.equal(textFor(k, 'nonsense'), k.plain, 'an unknown mode falls back to plain');
});

test('the right answer is not always in the same place, and is stable', () => {
  const pos = [0, 0, 0]; CONCEPTS.forEach(k => pos[k.a]++);
  for (const n of pos) assert.ok(n >= CONCEPTS.length * 0.2, 'positions ' + pos);
  const again = c('s1-lifecycle', 1, '1.1', 'x', 'a'.repeat(20), 'b'.repeat(20), 'd'.repeat(20), 'q'.repeat(20), ['one', 'two', 'three'], 0, 'w'.repeat(20), 's'.repeat(20), 'r'.repeat(20));
  assert.equal(again.o[again.a], 'one', 'the right option is still the right option after the move');
  assert.equal(again.a, BY_ID.get('s1-lifecycle').a);
});

test('every Disney checklist item about theory or interviews links to concepts that exist', () => {
  const ids = GROUPS.flatMap(g => g.items);
  for (const it of ids) for (const l of it.l || []) assert.ok(BY_ID.has(l), `${it.id} links to missing ${l}`);
  for (const id of ['o-joins', 'o-win', 'o-dsa', 'o-etl', 'o-model', 'o-spark', 'i-proj', 'i-why', 'i-design'])
    assert.ok((ids.find(i => i.id === id).l || []).length > 0, id + ' has no Learn link');
});

test('the numbers quoted come from RESULTS.md and the step notes of the ETL repo', () => {
  const has = (id, ...parts) => parts.forEach(p => assert.ok(text(id).includes(p), `${id} should mention ${p}`));
  has('s7-bench', '176.9', '33.0', '5.4x', '201,874');
  has('s7-postgres', '12.5 ms', '0.013 ms', '201,874');
  has('s5-kinds', '80', '35', '115');
  has('s9-producer', '3,000', '63', '34', '32', '3,063', '2,968', '414,831.77');
  has('s10-ci', '70.6', '68.9', '91,521', '20,000');
  has('s1-synthetic', '112k', '14');
  has('x-two-min', '115', '176.9', '33.0', '201,874', '14');
  assert.equal(80 + 35, 115);
  assert.equal(3063 - 63 - 32, 2968, 'silver = messages - duplicates - malformed');
});

test('the Disney page draws every concept in each style, escapes text and shows quiz state', async () => {
  const V = await import('../views.mjs');
  const base = { today: '2026-11-29', dprep: new Set(), dlearn: new Set(['s1-lifecycle']), dopen: new Set(['step:1', 's1-lifecycle']) };
  const pickWrong = BY_ID.get('s1-oltp-olap');
  const dquiz = new Map([['s1-oltp-olap', { pick: (pickWrong.a + 1) % 3, ok: false }], ['s1-lifecycle', { pick: BY_ID.get('s1-lifecycle').a, ok: true }]]);
  for (const mode of ['plain', 'eli5', 'cheeky']) {
    const html = V.prep({ ...base, dquiz, dmode: mode });
    const n = re => (html.match(re) || []).length;
    assert.equal(n(/<details/g), n(/<\/details>/g), mode + ': details balanced');
    assert.equal(n(/<section/g), n(/<\/section>/g), mode + ': sections balanced');
    assert.equal(n(/class="lc"/g), CONCEPTS.length, mode + ': every concept is drawn');
    assert.equal(n(/aria-pressed="true"/g), 1, mode + ': exactly one style is pressed');
    assert.equal(n(/data-act="dmode"/g), 3);
    assert.ok(html.includes(CONCEPTS[0][mode].replace(/'/g, '&#39;')), mode + ': the text of the chosen style is shown');
    for (const other of ['plain', 'eli5', 'cheeky'].filter(m => m !== mode)) assert.ok(!html.includes(CONCEPTS[0][other].replace(/'/g, '&#39;')), `${mode}: not the ${other} text`);
    assert.ok(!/\[object|undefined/.test(html));
    assert.ok(!html.includes('<source>'), 'angle brackets in the text are escaped');
    assert.equal(n(/lc-opt right/g), 2, 'answered questions mark the right option'); assert.equal(n(/lc-opt wrong/g), 1);
    assert.equal(n(/data-act="dq"[^>]* disabled/g), 6, 'answered questions lock their options');
    assert.ok(html.includes('data-act="dopen"'), 'checklist items link to their explainers');
  }
});
