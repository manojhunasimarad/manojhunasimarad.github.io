import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {orderedDailyItems, questionFor} from '../daily-core.mjs';
import {renderWidget, resolveWidget, validateWidgetConfig, WIDGET_REGISTRY} from '../daily-widget-registry.mjs';

const read = async name => JSON.parse(await fs.readFile(new URL(`../content/${name}.json`, import.meta.url), 'utf8'));
const [course, studio, graph, quiz] = await Promise.all(['lessons', 'studio', 'learning-graph', 'quiz'].map(read));
const items = orderedDailyItems(course, studio);

test('every lesson and listening extra resolves to a registered activity with its task rendered', () => {
  assert.equal(items.filter(item => item.kind === 'lesson').length, course.lessons.length);
  for (const item of items) {
    const activity = renderWidget(item, graph, studio);
    assert.ok(WIDGET_REGISTRY[activity.id], `${item.id} has an unregistered activity`);
    assert.match(activity.markup, /class="widget-task"/, `${item.id} does not display its learning task`);
    assert.ok(activity.config.task.trim(), `${item.id} has no objective or reflection prompt`);
  }
});

test('explicit lesson activities override concept assignments and unknown ids never become a fallback', () => {
  const context = {
    nodes: [{id: 'python', lessons: ['py-01'], widgetId: 'reflection'}]
  };
  const studioContext = {
    concepts: [{id: 'python', widgetId: 'collection-playground'}]
  };
  assert.equal(resolveWidget({id: 'py-01', widgetId: 'variable-tracer'}, context, studioContext).id, 'variable-tracer');
  assert.equal(resolveWidget({id: 'other', concept: 'python'}, {}, studioContext).id, 'collection-playground');
  assert.equal(resolveWidget({id: 'generic', title: 'A focused lesson'}, {}, {}).id, 'reflection');
  assert.throws(() => resolveWidget({id: 'broken', widgetId: 'budget'}, {}, {}), /Unknown widget ID: budget/);
});

test('topic activities are used when a lesson has no explicit assignment', () => {
  const activity = resolveWidget(
    {id: 'topic-lesson', title: 'A topic lesson'},
    {nodes: [{id: 'vectors', lessons: ['topic-lesson'], widgetId: 'embedding-explorer'}]}
  );
  assert.equal(activity.id, 'embedding-explorer');
});

test('lesson activity configurations reject unknown fields and invalid tasks', () => {
  assert.deepEqual(validateWidgetConfig('collection-playground', {task: 'Keep only distinct values.'}), {
    task: 'Keep only distinct values.'
  });
  assert.throws(() => validateWidgetConfig('collection-playground', {task: 'Try it', columns: 3}), /Unsupported/);
  assert.throws(() => validateWidgetConfig('reflection', {task: ''}), /non-empty string/);
  assert.throws(() => validateWidgetConfig('reflection', null), /must be an object/);
});

test('lesson metadata explicitly assigns the core hands-on activities', () => {
  const assignments = new Map(course.lessons.map(item => [item.id, item.widgetId]));
  for (const [lessonId, widgetId] of [
    ['py-01', 'variable-tracer'],
    ['py-02', 'loop-simulator'],
    ['py-03', 'token-explorer'],
    ['py-04', 'collection-playground'],
    ['gen-01', 'temperature-lab'],
    ['gen-02', 'embedding-explorer'],
    ['s4-01', 'attention-visualizer'],
    ['s8-01', 'aggregation-lab'],
    ['rp-02', 'embedding-explorer'],
    ['flp-01', 'aggregation-lab'],
    ['gh-01', 'github-flow-simulator'],
    ['learn-01', 'reflection'],
    ['research-01', 'reflection']
  ]) assert.equal(assignments.get(lessonId), widgetId, lessonId);
  assert.equal(Object.hasOwn(WIDGET_REGISTRY, 'budget'), false);
});

test('the learning workflow has focused quick checks as well as Card 2 activities', () => {
  for (const id of ['gh-01', 'learn-01', 'research-01']) {
    const item = items.find(candidate => candidate.id === id);
    assert.ok(item, `${id} is in the learning path`);
    assert.ok(questionFor(item, quiz.questions), `${id} has a matching quick check`);
  }
});

test('switching lessons gets fresh task markup instead of reusing activity state', () => {
  const first = renderWidget({id: 'py-04', widgetId: 'collection-playground', widgetConfig: {task: 'Add a duplicate.'}});
  const second = renderWidget({id: 'rp-02', widgetId: 'embedding-explorer', widgetConfig: {task: 'Compare meaning.'}});
  assert.match(first.markup, /Add a duplicate\./);
  assert.doesNotMatch(first.markup, /Compare meaning\./);
  assert.match(second.markup, /Compare meaning\./);
  assert.doesNotMatch(second.markup, /Add a duplicate\./);
});

test('dictionary tally counts repeats, resets and isolates the state of each lesson', async () => {
  const {bindWidget} = await import('../daily-widget-registry.mjs');
  const widget = renderWidget(items.find(item => item.id === 'py-05'), graph, studio);
  assert.equal(widget.id, 'order-tally');
  assert.match(widget.markup, /counts\.get/);
  function mount() {
    const element = () => ({textContent: '', addEventListener(event, fn) { this[event] = fn; }});
    const state = element(), receipt = element(), clear = element();
    bindWidget({querySelector: key => ({'[data-tally-state]': state, '[data-receipt]': receipt,
      '[data-clear-tally]': clear})[key]}, widget.id);
    return {state, receipt, clear};
  }
  const a = mount(), b = mount();
  for (let i = 0; i < 3; i++) a.receipt.click();
  assert.match(a.state.textContent, /tea = 2, coffee = 1/);
  assert.equal(a.receipt.disabled, true);
  b.receipt.click();
  assert.match(b.state.textContent, /Order 1 .*tea = 1/);
  a.clear.click();
  assert.equal(a.receipt.disabled, false);
  a.receipt.click();
  assert.equal(a.state.textContent, b.state.textContent);
});
