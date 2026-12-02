// Curriculum wiring: topics lead to their practice, and the first steps of the beginner path are small.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const json = f => JSON.parse(fs.readFileSync(new URL('../content/' + f, import.meta.url), 'utf8'));
const graph = json('learning-graph.json'), course = json('lessons.json'), ex = json('exercises.json');
const lessons = new Map(course.lessons.map(l => [l.id, l])), exercises = new Map(ex.exercises.map(e => [e.id, e]));

test('every topic whose lessons have exercises links straight to that practice (was 15 of 75 topics)', () => {
  for (const n of graph.nodes) {
    const fromLessons = (n.lessons || []).flatMap(id => lessons.get(id)?.exercises || []).filter(id => exercises.has(id));
    if (fromLessons.length) assert.ok(n.practice?.length, `${n.id} has lesson exercises but no practice link`);
    for (const id of n.practice || []) assert.ok(exercises.has(id), `${n.id} links to a missing exercise ${id}`);
  }
  assert.ok(graph.nodes.filter(n => n.practice?.length).length >= 45);
});

test('the first lesson leads to a small first exercise (Celsius), not a tokenizer project', () => {
  const first = lessons.get('py-01');
  assert.deepEqual(first.exercises.slice(0, 1), ['py-celsius']);
  const py = graph.nodes.find(n => n.id === 'python');
  assert.equal(py.practice[0], 'py-celsius');
  const celsius = exercises.get('py-celsius');
  assert.ok(celsius.tests.length >= 1 && celsius.hints.length >= 1, 'first exercise has tests and hints');
});
