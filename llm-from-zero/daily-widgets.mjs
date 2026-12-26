const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

const taskMarkup = config => config.task
  ? `<p class="widget-task"><strong>Try:</strong> ${escapeHTML(config.task)}</p>`
  : '';

export function traceAssignment(initial, assigned) {
  return {initial, assigned};
}

export function renderVariableTracer(config = {}) {
  return `${taskMarkup(config)}
    <div class="widget-controls">
      <label class="widget-label">Starting value<input class="widget-input" data-start type="number" inputmode="decimal" value="2"></label>
      <label class="widget-label">Value to assign<input class="widget-input" data-assigned type="number" inputmode="decimal" value="5"></label>
    </div>
    <button class="button primary widget-action" data-run type="button">Run assignment</button>
    <p class="widget-output" data-result aria-live="polite">Change the values, then run the assignment.</p>`;
}

export function bindVariableTracer(root) {
  const start = root.querySelector('[data-start]');
  const assigned = root.querySelector('[data-assigned]');
  root.querySelector('[data-run]').addEventListener('click', () => {
    const {initial, assigned: next} = traceAssignment(Number(start.value), Number(assigned.value));
    root.querySelector('[data-result]').textContent = `The name starts at ${initial}; after assignment it refers to ${next}.`;
  });
}

export function loopStep(value, limit) {
  return Math.min(value + 1, limit);
}

export function renderLoopSimulator(config = {}) {
  return `${taskMarkup(config)}
    <p class="widget-output" data-loop-state aria-live="polite">Before iteration 1: i = 0; total = 0</p>
    <button class="button primary widget-action" data-next type="button">Next iteration</button>
    <p class="fine-print">Each press adds the current loop index to total.</p>`;
}

export function bindLoopSimulator(root) {
  let index = 0;
  let total = 0;
  const limit = 3;
  const button = root.querySelector('[data-next]');
  const state = root.querySelector('[data-loop-state]');
  button.addEventListener('click', () => {
    total += index;
    index = loopStep(index, limit);
    state.textContent = index < limit
      ? `Before iteration ${index + 1}: i = ${index}; total = ${total}`
      : `Loop finished after ${limit} iterations: i = ${index}; total = ${total}`;
    if (index === limit) button.disabled = true;
  });
}

const INITIAL_COLLECTION = ['pear', 'apple', 'pear'];

export function compareCollections(values) {
  return {list: [...values], set: [...new Set(values)].sort()};
}

export function listMethodResult(method) {
  const start = [1, 2];
  const additions = [3, 4];
  if (method === 'append') return [...start, additions];
  if (method === 'extend') return [...start, ...additions];
  throw new RangeError(`Unknown list method: ${method}`);
}

export function renderCollectionPlayground(config = {}) {
  const result = compareCollections(INITIAL_COLLECTION);
  return `${taskMarkup(config)}
    <p class="widget-output" data-collections aria-live="polite">List: ${escapeHTML(result.list.join(', '))}<br>Set: ${escapeHTML(result.set.join(', '))}</p>
    <div class="widget-controls">
      <button class="button secondary widget-action" data-add-duplicate type="button">Add a duplicate</button>
      <button class="button secondary widget-action" data-reset type="button">Reset</button>
    </div>
    <p class="fine-print">The list keeps order and repeats; the set keeps each value once, without promising an order.</p>
    <p class="widget-label">One value or several?</p>
    <div class="widget-controls">
      <button class="button secondary widget-action" data-run-append type="button">Run append([3, 4])</button>
      <button class="button secondary widget-action" data-run-extend type="button">Run extend([3, 4])</button>
    </div>
    <p class="widget-output" data-list-methods aria-live="polite">Compare how each method changes [1, 2].</p>
    <p class="fine-print"><code>append(x)</code> adds x as one item; <code>extend(xs)</code> adds each item from xs.</p>`;
}

export function bindCollectionPlayground(root) {
  let values = [...INITIAL_COLLECTION];
  const output = root.querySelector('[data-collections]');
  const update = () => {
    const result = compareCollections(values);
    output.innerHTML = `List: ${result.list.map(escapeHTML).join(', ')}<br>Set: ${result.set.map(escapeHTML).join(', ')}`;
  };
  root.querySelector('[data-add-duplicate]').addEventListener('click', () => {
    values = [...values, values[0]];
    update();
  });
  root.querySelector('[data-reset]').addEventListener('click', () => {
    values = [...INITIAL_COLLECTION];
    update();
  });
  root.querySelector('[data-run-append]').addEventListener('click', () => {
    root.querySelector('[data-list-methods]').textContent =
      `append([3, 4]) → ${JSON.stringify(listMethodResult('append'))}`;
  });
  root.querySelector('[data-run-extend]').addEventListener('click', () => {
    root.querySelector('[data-list-methods]').textContent =
      `extend([3, 4]) → ${JSON.stringify(listMethodResult('extend'))}`;
  });
}

export function roughPieces(text) {
  return String(text || '').match(/[A-Za-z0-9]+|[^\sA-Za-z0-9]/g) || [];
}

export function renderTokenExplorer(config = {}) {
  return `${taskMarkup(config)}
    <label class="widget-label">Try a sentence<input class="widget-input" data-sentence maxlength="160" value="A small model reads useful pieces of text"></label>
    <label class="widget-label">Predict the rough piece count<input class="widget-input" data-prediction type="number" inputmode="numeric" min="0" max="160" placeholder="Your guess"></label>
    <button class="button primary widget-action" data-check-pieces type="button">Check my prediction</button>
    <p class="widget-output" data-pieces aria-live="polite">Make a prediction, then check it.</p>
    <p class="fine-print">A rough word-and-punctuation sketch, not a model tokenizer.</p>`;
}

export function bindTokenExplorer(root) {
  root.querySelector('[data-check-pieces]').addEventListener('click', () => {
    const pieces = roughPieces(root.querySelector('[data-sentence]').value);
    const guess = root.querySelector('[data-prediction]').value.trim();
    const result = root.querySelector('[data-pieces]');
    if (!guess) {
      result.textContent = 'Enter your prediction before checking.';
      return;
    }
    const prediction = Number(guess);
    const sketch = `${pieces.length} rough pieces · ${pieces.slice(0, 12).join(' · ')}${pieces.length > 12 ? ' · …' : ''}`;
    result.textContent = Number.isFinite(prediction) && prediction === pieces.length
      ? `Exactly right. ${sketch}`
      : `The rough count is ${pieces.length}. ${sketch}`;
  });
}

export function temperatureProbabilities(temperature) {
  const logits = [2.4, 1.5, 0.6];
  if (temperature === 0) return [1, 0, 0];
  const scaled = logits.map(value => Math.exp(value / Math.max(0.05, temperature)));
  const total = scaled.reduce((sum, value) => sum + value, 0);
  return scaled.map(value => value / total);
}

export function renderTemperatureLab(config = {}) {
  return `${taskMarkup(config)}
    <label class="widget-label">Sampling temperature <output data-temperature-value>0.7</output></label>
    <input data-temperature type="range" min="0" max="2" step="0.1" value="0.7" aria-label="Sampling temperature">
    <div class="probability-bars" data-probabilities aria-label="Illustrative next-token probabilities"></div>
    <p class="fine-print">Illustration only: lower temperature concentrates probability; it does not verify facts.</p>`;
}

export function bindTemperatureLab(root) {
  const slider = root.querySelector('[data-temperature]');
  const update = () => {
    const temperature = Number(slider.value);
    const probabilities = temperatureProbabilities(temperature);
    root.querySelector('[data-temperature-value]').value = temperature.toFixed(1);
    root.querySelector('[data-probabilities]').innerHTML = probabilities.map((value, index) =>
      `<span class="probability-row"><b>${['likely', 'possible', 'unlikely'][index]}</b><i><em style="width:${Math.round(value * 100)}%"></em></i><small>${Math.round(value * 100)}%</small></span>`
    ).join('');
  };
  slider.addEventListener('input', update);
  update();
}

const PHRASE_PAIRS = [
  ['A puppy runs', 'A dog is moving', 0.82],
  ['A puppy runs', 'A database stores rows', 0.09],
  ['A database stores rows', 'A table keeps records', 0.78]
];

export function embeddingResult(index) {
  const score = PHRASE_PAIRS[index]?.[2];
  if (score === undefined) throw new RangeError('Choose a phrase pair.');
  return {score, related: score >= 0.5};
}

export function renderEmbeddingExplorer(config = {}) {
  return `${taskMarkup(config)}
    <label class="widget-label">Choose a phrase pair
      <select class="widget-input" data-pair>
        <option value="0">“A puppy runs” / “A dog is moving”</option>
        <option value="1">“A puppy runs” / “A database stores rows”</option>
        <option value="2">“A database stores rows” / “A table keeps records”</option>
      </select>
    </label>
    <button class="button primary widget-action" data-compare type="button">Compare meanings</button>
    <p class="widget-output" data-similarity aria-live="polite">Predict whether the phrases are related, then compare.</p>
    <p class="fine-print">Illustrative scores, not embeddings computed by a model.</p>`;
}

export function bindEmbeddingExplorer(root) {
  root.querySelector('[data-compare]').addEventListener('click', () => {
    const {score, related} = embeddingResult(Number(root.querySelector('[data-pair]').value));
    root.querySelector('[data-similarity]').textContent = `${related ? 'Related meanings.' : 'Different topics.'} Example similarity: ${score.toFixed(2)}.`;
  });
}

export function attentionOutcome(choice) {
  return choice === 'middle';
}

export function renderAttentionVisualizer(config = {}) {
  return `${taskMarkup(config)}
    <p class="widget-label">The clue came after the setup but before the conclusion. Where should you look?</p>
    <label class="widget-label">Choose a position
      <select class="widget-input" data-position>
        <option value="">Choose…</option>
        <option value="opening">Opening</option>
        <option value="middle">Middle</option>
        <option value="ending">Ending</option>
      </select>
    </label>
    <button class="button primary widget-action" data-find-clue type="button">Check the clue</button>
    <p class="widget-output" data-attention-result aria-live="polite"></p>`;
}

export function bindAttentionVisualizer(root) {
  root.querySelector('[data-find-clue]').addEventListener('click', () => {
    const choice = root.querySelector('[data-position]').value;
    root.querySelector('[data-attention-result]').textContent = choice
      ? attentionOutcome(choice) ? 'Correct: the clue is in the middle. Attention can connect a position to useful context.' : 'Not quite. Re-read the clue: it is between the setup and conclusion.'
      : 'Choose a position first.';
  });
}

export function weightedAverage(updates) {
  if (!Array.isArray(updates) || updates.length === 0 ||
      updates.some(({value, samples}) => !Number.isFinite(value) || !Number.isFinite(samples) || samples <= 0)) {
    throw new TypeError('Each client needs a finite update and a positive sample count.');
  }
  const totalSamples = updates.reduce((total, update) => total + update.samples, 0);
  return updates.reduce((total, update) => total + update.value * update.samples, 0) / totalSamples;
}

export function renderAggregationLab(config = {}) {
  return `${taskMarkup(config)}
    <div class="widget-controls">
      <label class="widget-label">Client A update<input class="widget-input" data-update-a type="number" inputmode="decimal" value="2"></label>
      <label class="widget-label">Client A examples<input class="widget-input" data-samples-a type="number" inputmode="numeric" min="1" value="10"></label>
      <label class="widget-label">Client B update<input class="widget-input" data-update-b type="number" inputmode="decimal" value="8"></label>
      <label class="widget-label">Client B examples<input class="widget-input" data-samples-b type="number" inputmode="numeric" min="1" value="30"></label>
    </div>
    <button class="button primary widget-action" data-aggregate type="button">Aggregate updates</button>
    <p class="widget-output" data-global-update aria-live="polite">Change the updates or sample counts, then aggregate.</p>
    <p class="fine-print">A larger client dataset contributes proportionally more to this weighted mean.</p>`;
}

export function bindAggregationLab(root) {
  root.querySelector('[data-aggregate]').addEventListener('click', () => {
    const updates = [
      {value: Number(root.querySelector('[data-update-a]').value), samples: Number(root.querySelector('[data-samples-a]').value)},
      {value: Number(root.querySelector('[data-update-b]').value), samples: Number(root.querySelector('[data-samples-b]').value)}
    ];
    const output = root.querySelector('[data-global-update]');
    if (updates.some(update => !Number.isFinite(update.value) || !Number.isFinite(update.samples) || update.samples <= 0)) {
      output.textContent = 'Enter finite updates and a positive sample count for each client.';
      return;
    }
    output.textContent = `Weighted global update: ${weightedAverage(updates).toFixed(2)}.`;
  });
}

export function renderReflection(config = {}) {
  const task = config.task || 'Choose one idea from this lesson and explain it in your own words.';
  return `<p class="widget-task"><strong>Try:</strong> ${escapeHTML(task)}</p>
    <label class="widget-label">Explain it in your own words
      <textarea class="widget-input" data-reflection maxlength="500" placeholder="What would you say without looking at the lesson?"></textarea>
    </label>
    <button class="button primary widget-action" data-reflect type="button">Compare with the lesson goal</button>
    <p class="widget-output" data-reflection-result aria-live="polite">Write one idea, then compare it with the goal above.</p>`;
}

export function bindReflection(root) {
  root.querySelector('[data-reflect]').addEventListener('click', () => {
    const answer = root.querySelector('[data-reflection]').value.trim();
    root.querySelector('[data-reflection-result]').textContent = answer
      ? 'Now compare your explanation with the goal above. What example would show that you can use the idea?'
      : 'Write one sentence first; a short explanation is enough.';
  });
}

const GITHUB_FLOW_ACTIONS = Object.freeze({
  branch: Object.freeze({label: 'Create a branch'}),
  commit: Object.freeze({label: 'Commit the tested change'}),
  pullRequest: Object.freeze({label: 'Open a pull request'}),
  merge: Object.freeze({label: 'Merge after review and checks'})
});

const GITHUB_FLOW_STEPS = Object.freeze({
  start: Object.freeze({
    action: 'branch',
    next: 'branched',
    hint: 'Create a short-lived branch so the default branch stays untouched.',
    feedback: 'Branch created. Make and test a small change there.'
  }),
  branched: Object.freeze({
    action: 'commit',
    next: 'committed',
    hint: 'Commit the tested change on your branch.',
    feedback: 'Change committed. Share it for review with a pull request.'
  }),
  committed: Object.freeze({
    action: 'pullRequest',
    next: 'review',
    hint: 'Open a pull request so the change and test results can be reviewed.',
    feedback: 'Pull request opened. Wait for review and required checks.'
  }),
  review: Object.freeze({
    action: 'merge',
    next: 'merged',
    hint: 'Merge only after review and required checks pass.',
    feedback: 'Flow complete: the reviewed change is merged.'
  })
});

export function githubFlowStep(stage, action) {
  const step = GITHUB_FLOW_STEPS[stage];
  if (!step) throw new RangeError(`Unknown GitHub Flow stage: ${stage}`);
  if (!Object.hasOwn(GITHUB_FLOW_ACTIONS, action)) throw new RangeError(`Unknown GitHub Flow action: ${action}`);
  if (action !== step.action) {
    return {stage, correct: false, done: false, feedback: `Not yet. ${step.hint}`};
  }
  return {stage: step.next, correct: true, done: step.next === 'merged', feedback: step.feedback};
}

export function renderGithubFlowSimulator(config = {}) {
  const actions = Object.entries(GITHUB_FLOW_ACTIONS).map(([id, action]) =>
    `<button class="button secondary widget-action" type="button" data-flow-action="${id}">${action.label}</button>`
  ).join('');
  return `${taskMarkup(config)}
    <p class="widget-output" data-flow-state role="status" aria-live="polite">Start from the default branch. Choose the first safe step.</p>
    <div class="widget-controls">${actions}</div>
    <p class="fine-print">Practice only: this simulator does not change a real repository.</p>`;
}

export function bindGithubFlowSimulator(root) {
  let stage = 'start';
  const state = root.querySelector('[data-flow-state]');
  const buttons = [...root.querySelectorAll('[data-flow-action]')];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const result = githubFlowStep(stage, button.dataset.flowAction);
      stage = result.stage;
      state.textContent = result.feedback;
      if (result.done) for (const action of buttons) action.disabled = true;
    });
  }
}

export function renderTally(config = {}) {
  return `${taskMarkup(config)}
    <p>Tea, coffee, tea. Make a prediction before revealing each receipt.</p>
    <p class="widget-output" data-tally-state aria-live="polite">No orders yet. What will the tea count be after one order?</p>
    <div class="actions">
      <button class="button primary" type="button" data-receipt>Count tea</button>
      <button class="button secondary" type="button" data-clear-tally>Reset</button>
    </div>
    <details class="tally-hint"><summary>Why start at zero?</summary>
      <p>There is no entry for a new drink. Reading its count directly would raise a KeyError. Use zero for a missing key, then add one.</p>
      <pre class="quiz-code"><code>counts[drink] = counts.get(drink, 0) + 1</code></pre>
      <p>Try the same idea with letters. What should the count for “a” be after reading “aba”?</p>
    </details>`;
}

export function bindTally(root) {
  const orders = ['tea', 'coffee', 'tea'];
  const status = root.querySelector('[data-tally-state]');
  const initial = status.textContent;
  const reveal = root.querySelector('[data-receipt]');
  let index = 0;
  const counts = new Map();
  reveal.addEventListener('click', () => {
    if (index >= orders.length) return;
    const name = orders[index++];
    const before = counts.get(name) ?? 0;
    counts.set(name, before + 1);
    const entries = [...counts].map(([key, n]) => key + ' = ' + n).join(', ');
    status.textContent = `Order ${index} · ${name} changed from ${before} to ${before + 1}. Tally: ${entries}.`;
    reveal.disabled = index === orders.length;
    reveal.textContent = reveal.disabled ? 'All counted' : 'Count ' + orders[index];
  });
  root.querySelector('[data-clear-tally]').addEventListener('click', () => {
    index = 0;
    counts.clear();
    status.textContent = initial;
    reveal.disabled = false;
    reveal.textContent = 'Count ' + orders[0];
  });
}
