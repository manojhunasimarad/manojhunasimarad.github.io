import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  attentionOutcome, bindAggregationLab, bindCollectionPlayground, bindGithubFlowSimulator, bindLoopSimulator, bindTokenExplorer,
  compareCollections, embeddingResult, githubFlowStep, listMethodResult, loopStep, roughPieces,
  temperatureProbabilities, traceAssignment, weightedAverage
} from '../daily-widgets.mjs';

const element = value => {
  const listeners = {};
  return {
    value, innerHTML: '', textContent: '', disabled: false,
    addEventListener: (type, handler) => { listeners[type] = handler; },
    trigger: type => listeners[type]?.()
  };
};

const root = elements => ({
  querySelector(selector) {
    assert.ok(elements[selector], `missing fake control ${selector}`);
    return elements[selector];
  }
});

test('activity helpers produce the expected learning outcomes', () => {
  assert.deepEqual(traceAssignment(2, 5), {initial: 2, assigned: 5});
  assert.equal(loopStep(1, 3), 2);
  assert.deepEqual(compareCollections(['pear', 'apple', 'pear']), {
    list: ['pear', 'apple', 'pear'], set: ['apple', 'pear']
  });
  assert.deepEqual(listMethodResult('append'), [1, 2, [3, 4]]);
  assert.deepEqual(listMethodResult('extend'), [1, 2, 3, 4]);
  assert.throws(() => listMethodResult('insert'), /Unknown list method/);
  assert.deepEqual(roughPieces('Hi, AI!'), ['Hi', ',', 'AI', '!']);
  assert.deepEqual(temperatureProbabilities(0), [1, 0, 0]);
  assert.ok(Math.abs(temperatureProbabilities(2)[0] - temperatureProbabilities(2)[1]) <
    Math.abs(temperatureProbabilities(0.5)[0] - temperatureProbabilities(0.5)[1]));
  assert.deepEqual(embeddingResult(1), {score: 0.09, related: false});
  assert.equal(attentionOutcome('middle'), true);
  assert.equal(attentionOutcome('opening'), false);
  assert.equal(weightedAverage([{value: 2, samples: 10}, {value: 8, samples: 30}]), 6.5);
  assert.throws(() => weightedAverage([{value: 1, samples: 0}]), /positive sample count/);
});

test('token activity checks a prediction before showing the rough pieces', () => {
  const sentence = element('Hi, AI!');
  const prediction = element('4');
  const result = element('');
  const check = element();
  bindTokenExplorer(root({
    '[data-sentence]': sentence, '[data-prediction]': prediction,
    '[data-pieces]': result, '[data-check-pieces]': check
  }));
  check.trigger('click');
  assert.match(result.textContent, /^Exactly right\. 4 rough pieces/);
  prediction.value = '';
  check.trigger('click');
  assert.equal(result.textContent, 'Enter your prediction before checking.');
  prediction.value = '2';
  check.trigger('click');
  assert.match(result.textContent, /^The rough count is 4\./);
});

test('loop button steps one iteration at a time and stops at the loop boundary', () => {
  const button = element();
  const state = element();
  bindLoopSimulator(root({'[data-next]': button, '[data-loop-state]': state}));
  button.trigger('click');
  assert.equal(state.textContent, 'Before iteration 2: i = 1; total = 0');
  button.trigger('click');
  button.trigger('click');
  assert.equal(state.textContent, 'Loop finished after 3 iterations: i = 3; total = 3');
  assert.equal(button.disabled, true);
});

test('collection button updates only its own freshly bound activity', () => {
  const makeActivity = () => {
    const output = element();
    const methods = element();
    const add = element();
    const reset = element();
    const append = element();
    const extend = element();
    const activity = root({
      '[data-collections]': output,
      '[data-list-methods]': methods,
      '[data-add-duplicate]': add,
      '[data-reset]': reset,
      '[data-run-append]': append,
      '[data-run-extend]': extend
    });
    bindCollectionPlayground(activity);
    return {output, methods, add, reset, append, extend};
  };
  const first = makeActivity();
  const second = makeActivity();
  first.add.trigger('click');
  assert.equal(first.output.innerHTML, 'List: pear, apple, pear, pear<br>Set: apple, pear');
  assert.equal(second.output.innerHTML, '');
  first.reset.trigger('click');
  assert.equal(first.output.innerHTML, 'List: pear, apple, pear<br>Set: apple, pear');
  first.append.trigger('click');
  assert.equal(first.methods.textContent, 'append([3, 4]) → [1,2,[3,4]]');
  assert.equal(second.methods.textContent, '');
  second.extend.trigger('click');
  assert.equal(second.methods.textContent, 'extend([3, 4]) → [1,2,3,4]');
});

test('aggregation interaction reports the sample-weighted global update', () => {
  const controls = {
    '[data-update-a]': element('2'),
    '[data-samples-a]': element('10'),
    '[data-update-b]': element('8'),
    '[data-samples-b]': element('30'),
    '[data-global-update]': element(),
    '[data-aggregate]': element()
  };
  bindAggregationLab(root(controls));
  controls['[data-aggregate]'].trigger('click');
  assert.equal(controls['[data-global-update]'].textContent, 'Weighted global update: 6.50.');
});

test('GitHub Flow requires branch, commit, pull request, then reviewed merge', () => {
  const wrong = githubFlowStep('start', 'commit');
  assert.deepEqual(wrong, {
    stage: 'start', correct: false, done: false,
    feedback: 'Not yet. Create a short-lived branch so the default branch stays untouched.'
  });
  let stage = 'start';
  for (const [action, expected] of [
    ['branch', 'branched'], ['commit', 'committed'], ['pullRequest', 'review'], ['merge', 'merged']
  ]) {
    const result = githubFlowStep(stage, action);
    assert.equal(result.correct, true);
    stage = result.stage;
    assert.equal(stage, expected);
    assert.equal(result.done, stage === 'merged');
  }
  assert.throws(() => githubFlowStep('unknown', 'branch'), /Unknown GitHub Flow stage/);
  assert.throws(() => githubFlowStep('start', 'force-push'), /Unknown GitHub Flow action/);
});

test('GitHub Flow controls work independently and stop after merge', () => {
  const makeActivity = () => {
    const state = element();
    const buttons = ['branch', 'commit', 'pullRequest', 'merge'].map(action => {
      const button = element();
      button.dataset = {flowAction: action};
      return button;
    });
    const activity = {
      querySelector(selector) {
        assert.equal(selector, '[data-flow-state]');
        return state;
      },
      querySelectorAll(selector) {
        assert.equal(selector, '[data-flow-action]');
        return buttons;
      }
    };
    bindGithubFlowSimulator(activity);
    return {state, buttons};
  };
  const first = makeActivity();
  const second = makeActivity();
  first.buttons[0].trigger('click');
  assert.equal(first.state.textContent, 'Branch created. Make and test a small change there.');
  assert.equal(second.state.textContent, '');
  first.buttons[1].trigger('click');
  first.buttons[2].trigger('click');
  first.buttons[3].trigger('click');
  assert.equal(first.state.textContent, 'Flow complete: the reviewed change is merged.');
  assert.ok(first.buttons.every(button => button.disabled));
  assert.ok(second.buttons.every(button => !button.disabled));
});

test('activity inputs and actions remain large enough for touch use', async () => {
  const css = await fs.readFile(new URL('../daily.css', import.meta.url), 'utf8');
  assert.match(css, /\.widget-input\s*\{[^}]*min-height:\s*50px/s);
  assert.match(css, /\.widget-action\s*\{[^}]*min-height:\s*48px/s);
});
