export const DAILY_KEY = 'lfz-daily-v1';
export const SYNC_LIMIT = 4096;

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const CURIOUS_TITLES = {
  'gen-01': 'Why does an AI choose its next word one token at a time?',
  'gen-02': 'How can an answer sound right and still cite the wrong page?',
  'gen-03': 'What makes a smaller model feel surprisingly capable?',
  'gen-04': 'When should an AI stop acting and ask for help?',
  'py-01': 'What changes when you give a value a name?',
  'py-02': 'How can one tiny condition change an entire loop?',
  'py-03': 'Why can two strings look alike but behave differently?',
  'py-04': 'Why can a list repeat the same row without telling you?',
  'py-05': 'How does a dictionary find a value without scanning everything?',
  'py-06': 'What can a file remember after your program closes?',
  'py-07': 'How can one exception keep a whole program honest?',
  'py-08': 'Why can randomness still be tested?',
  's1-01': 'How can a tiny numerical check catch a broken gradient?',
  's2-01': 'How does a network know which weight caused its mistake?',
  's3-01': 'What does a training loop need besides a model?',
  's3-02': 'Why can a simple baseline beat a clever model?',
  's4-01': 'How does attention find the words that matter?',
  's5-01': 'Can you teach a model a new task without rewriting it?',
  's6-01': 'How does a learner improve when rewards arrive late?',
  's7-01': 'Can a robot run a learned policy without the cloud?',
  's8-01': 'How can models learn together without sharing raw data?',
  'sys-01': 'Why does adding processors sometimes make a job slower?',
  'sys-02': 'What happens to your code after it reaches a GPU?',
  'sys-03': 'How can many machines finish one job together?',
  'de-00': 'How can one query turn rows into an answer?',
  'de-01': 'What breaks when a data contract is missing?',
  'de-02': 'Why can the wrong row grain quietly corrupt a total?',
  'de-03': 'How can a container make a pipeline repeatable?',
  'de-04': 'Why load raw data before cleaning it?',
  'de-05': 'Why can Spark wait before doing any work?',
  'de-06': 'How do you keep bad rows without trusting them?',
  'de-07': 'Why does a warehouse need a star?',
  'de-08': 'How can a data quality rule catch a silent failure?',
  'de-09': 'How do a few joins become a useful dashboard?',
  'de-10': 'Where does a slow pipeline hide its real bottleneck?',
  'de-11': 'How can a workflow recover after one step fails?',
  'de-12': 'What changes when data keeps arriving?',
  'de-13': 'How do you choose a cloud tool without guessing?',
  'rp-01': 'Why does chunk size change what retrieval can find?',
  'rp-02': 'Can two different sentences point in the same direction?',
  'rp-03': 'How can a model answer from evidence instead of memory?',
  'rp-04': 'What keeps an agent from using a tool it should not?',
  'rp-05': 'How do you know whether search found the right passage?',
  'rp-06': 'Why make a backend swappable before you need it?',
  'rp-07': 'What would a useful RAG assistant actually contain?',
  'flp-01': 'How can models average without seeing each other’s data?',
  'flp-02': 'What must a server and client agree on to learn together?',
  'flp-03': 'How does a model update cross a network safely?',
  'flp-04': 'What breaks when clients have different environments?',
  'flp-05': 'How can robot signals become useful training data?',
  'flp-06': 'Why can a good average hide a failing client?',
  'flp-07': 'What makes a federated testbed believable?',
  'gp-01': 'How can one preprocessing leak reveal the test set?',
  'gp-02': 'Why does accuracy hide the mistakes you care about?',
  'gp-03': 'Can the same model move from CPU to GPU unchanged?',
  'gp-04': 'How can a familiar algorithm become GPU kernels?',
  'gp-05': 'When is a measured speedup actually fair?',
  'gp-06': 'What belongs in a trustworthy GPU pipeline?',
  'gh-01': 'How do you ship a change without risking the default branch?',
  'learn-01': 'How can a course help you build something you can prove?',
  'research-01': 'How do you check a trending technical claim?',
  'listen-reuse': 'How can one small project make the next one easier?',
  'listen-llm': 'What does a language model actually remember?',
  'listen-rag': 'Why does an open-book model still need a librarian?',
  'listen-eval': 'What can one unanswered test question reveal?',
  'listen-agents': 'How do you give an AI tools without giving it the keys?',
  'listen-hardware': 'Which device should do which part of the work?',
  'listen-tuning': 'When is fine-tuning the wrong first move?',
  'listen-session': 'How can one short commute become a learning session?'
};

const FIRST_FIVE = {
  'py-01': {
    hook: 'What happens when the same label gets a new value?',
    intuition: 'Imagine a notebook entry for cups sold. It reads 2 in the morning and 5 at lunch. The name stays the same. The new value is 5.',
    takeaway: 'If cups = 2 and then cups = 5, asking for cups gives 5. In a function, use return to hand that value back.'
  },
  'py-02': {
    hook: 'A program can take a different path because of one true-or-false check, then repeat a small action until a condition changes.',
    intuition: 'An if statement is a fork in the path. A loop is a lap around the same path, with a condition deciding when to stop.',
    takeaway: 'Make the condition and the loop’s stopping point explicit.'
  },
  'py-03': {
    hook: 'Text looks simple until you need to search it, split it, or handle a character that takes more than one byte.',
    intuition: 'A string is an ordered piece of text. Slicing selects a part; string methods return new text rather than changing the original.',
    takeaway: 'Treat strings as immutable sequences and be deliberate about indexes and boundaries.'
  },
  'py-04': {
    hook: 'One collection remembers order, another cares about uniqueness, and a sorting choice can change which result comes first.',
    intuition: 'Lists keep items in sequence. Sets keep distinct values. Sorting makes an explicit ordering from the data you have.',
    takeaway: 'Choose a collection for the guarantees your next operation needs.'
  },
  'py-05': {
    hook: 'How can a tea stall count orders without reading every old receipt?',
    intuition: 'Write one tally beside each drink. A dictionary uses the drink name as a key and the tally as its value.',
    takeaway: 'When the first tea is ordered, start its count at zero before adding one.'
  },
  'gh-01': {
    hook: 'A small change is easier to trust when it can be reviewed before it reaches the default branch.',
    intuition: 'A branch isolates the work; a commit records it; a pull request makes the change and its checks visible.',
    takeaway: 'Branch, change and test, commit, open a pull request, then merge only after review and required checks.'
  },
  'learn-01': {
    hook: 'A course is a route to practice, not proof that you can use the skill.',
    intuition: 'Pick one specific gap, use one well-matched resource, and finish with a small artifact and a check.',
    takeaway: 'Count tested work and recall as evidence; video hours, tool access and AI suggestions are not mastery.'
  },
  'research-01': {
    hook: 'A popular post can point to a good idea, but popularity cannot verify its evidence.',
    intuition: 'Follow a claim to its original paper, official documentation or code, then inspect methods, limits and a reproducible check.',
    takeaway: 'Use social feeds to discover; use traceable evidence and tests to decide what to believe or build.'
  }
};

const PREFIX_TOPICS = [
  [/^py-/, ['py']],
  [/^s1-/, ['la', 'num']],
  [/^s2-/, ['dl', 'la']],
  [/^s3-/, ['ml', 'dl']],
  [/^s4-/, ['tf', 'gen']],
  [/^s5-/, ['tf', 'gen']],
  [/^s6-/, ['rl']],
  [/^s7-/, ['ros', 'edge']],
  [/^s8-/, ['fl']],
  [/^sys-/, ['par', 'ops']],
  [/^de-/, ['de']],
  [/^rp-/, ['ag', 'ops']],
  [/^flp-/, ['fl']],
  [/^gp-01/, ['ml', 'ab']],
  [/^gp-02/, ['ml', 'ab']],
  [/^gp-03/, ['par', 'edge']],
  [/^gp-04/, ['par', 'num']],
  [/^gp-05/, ['par', 'ab']],
  [/^gp-/, ['ops', 'ml']],
  [/^gen-01/, ['gen', 'tf']],
  [/^gen-02/, ['ag', 'gen']],
  [/^gen-03/, ['gen', 'tf']],
  [/^gen-04/, ['ag', 'ops']],
  [/^listen-(llm|tuning)/, ['gen', 'tf']],
  [/^listen-rag/, ['ag']],
  [/^listen-agents/, ['ag', 'ops']],
  [/^listen-(eval|reuse)/, ['ops', 'gen']],
  [/^listen-hardware/, ['edge']],
  [/^listen-session/, ['py', 'gen']]
];

const FIRST_FIVE_QUESTIONS = {
  'py-01': {
    id: 'daily-py-01', topic: 'py', q: 'When a Python name is assigned a new value, what changes?',
    options: ['That name is bound to the new value', 'Every other name changes too', 'The source file is rewritten', 'The value becomes permanent'],
    answer: 0, explain: 'Assignment binds a name to a value. Other names change only if they refer to a mutable object that was modified.'
  },
  'py-02': {
    id: 'daily-py-02', topic: 'py', q: 'What makes a loop stop?',
    options: ['The condition eventually becomes false, or the loop reaches its end', 'Python guesses when enough work is done', 'A variable is named count', 'The first line is repeated once'],
    answer: 0, explain: 'A loop needs a finite range or a condition that changes. Otherwise it can keep running.'
  },
  'py-03': {
    id: 'daily-py-03', topic: 'py', q: 'What does a string slice produce?',
    options: ['A selected piece of text', 'A change to the original string', 'A sorted set of characters', 'A file on disk'],
    answer: 0, explain: 'Slicing creates a new string containing the selected range; strings themselves are immutable.'
  },
  'py-04': {
    id: 'daily-py-04', topic: 'py', q: 'Which collection keeps only distinct values?',
    options: ['A set', 'A list', 'A tuple', 'A string'],
    answer: 0, explain: 'A set stores unique values. A list preserves sequence and can contain duplicates.'
  },
  'py-05': {
    id: 'daily-py-05', topic: 'py', q: 'Why is a dictionary useful for looking up a value by ID?',
    options: ['It maps keys to values', 'It sorts all values automatically', 'It prevents missing keys', 'It stores only numbers'],
    answer: 0, explain: 'A dictionary maps each key to a value and supports direct key lookup; callers still need to handle a missing key.'
  },
  'gh-01': {
    id: 'daily-gh-01', topic: 'git', q: 'When should a small change be merged into the default branch?',
    options: ['After the pull request has been reviewed and required checks pass', 'Before creating a branch', 'As soon as a file is edited', 'Only after deleting the test'],
    answer: 0, explain: 'A pull request exposes the change for review. Merge after the repository’s required checks and review conditions are satisfied.'
  },
  'learn-01': {
    id: 'daily-learn-01', topic: 'ops', q: 'What is the strongest evidence that a course helped you learn a skill?',
    options: ['A tested artifact you can explain and adapt', 'The number of hours watched', 'A list of tools installed', 'A high course rating'],
    answer: 0, explain: 'A small artifact, a passing check and an explanation demonstrate use; course completion and ratings do not.'
  },
  'research-01': {
    id: 'daily-research-01', topic: 'ops', q: 'A social post says a new method is much better. What should you inspect first?',
    options: ['The original paper or official source, including its method and evidence', 'The post’s likes', 'The number of stars on an unrelated repository', 'A second influencer repeating the claim'],
    answer: 0, explain: 'Social posts help discover claims. Verify the original source, version, methods, results and limitations before relying on them.'
  }
};

const STOP_WORDS = new Set('about after again against also among because before being between both could does each from have into more most other should some than that their them then there these they this through under until very what when where which while with would your'.split(' '));
const words = text => String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [];
const unique = values => [...new Set(values)];
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const localDay = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (day, amount) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + amount)).toISOString().slice(0, 10);
};

function validDate(day) {
  if (typeof day !== 'string' || !DATE_RE.test(day)) return false;
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
}

function validTimestamp(value, now = Date.now()) {
  if (typeof value !== 'string' || !ISO_RE.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value && time <= now + 300000;
}

export function orderedDailyItems(course, studio) {
  const byId = new Map((course.lessons || []).map(item => [item.id, item]));
  const items = [], seen = new Set();
  for (const section of course.courses || []) {
    for (const id of section.lessons || []) {
      const item = byId.get(id);
      if (item && !seen.has(id)) {
        items.push({...item, kind: 'lesson', section: section.title});
        seen.add(id);
      }
    }
  }
  for (const item of course.lessons || []) {
    if (!seen.has(item.id)) {
      items.push({...item, kind: 'lesson', section: 'More lessons'});
      seen.add(item.id);
    }
  }
  for (const item of studio.episodes || []) {
    if (!seen.has(item.id)) {
      items.push({...item, kind: 'briefing', section: 'Listening extras'});
      seen.add(item.id);
    }
  }
  return items;
}

export function curiousTitle(item) {
  return CURIOUS_TITLES[item.id] || `What changes when you explore ${item.title}?`;
}

export function presentationFor(item, graph) {
  const direct = FIRST_FIVE[item.id];
  if (direct) return direct;
  const node = (graph.nodes || []).find(candidate => (candidate.lessons || []).includes(item.id));
  const firstSentence = String(item.text || item.summary || item.title).split(/(?<=[.!?])\s+/)[0].trim();
  const plainIntro = firstSentence || `A useful idea hides inside ${item.title}.`;
  return {
    hook: item.summary || `Here is the puzzle: ${plainIntro}`,
    intuition: node?.summary || plainIntro,
    takeaway: node?.outcome || `Take one idea from ${item.title} and explain it in your own words.`
  };
}

function topicCandidates(item) {
  for (const [pattern, topics] of PREFIX_TOPICS) if (pattern.test(item.id)) return topics;
  const topic = String(item.concept || '').toLowerCase();
  return topic === 'python' ? ['py'] : topic === 'rag' || topic === 'agents' ? ['ag'] :
    topic === 'edge' ? ['edge'] : topic === 'llm' || topic === 'tuning' ? ['gen', 'tf'] :
      topic === 'evaluation' || topic === 'reuse' ? ['ops', 'gen'] : ['gen', 'ops'];
}

export function questionFor(item, questions) {
  if (FIRST_FIVE_QUESTIONS[item.id]) return FIRST_FIVE_QUESTIONS[item.id];
  const topics = new Set(topicCandidates(item));
  const bodyWords = new Set(words(`${item.title} ${item.summary || ''} ${item.text || ''}`).filter(word => word.length > 2 && !STOP_WORDS.has(word)));
  const candidates = (questions || []).filter(question => topics.has(question.topic));
  if (!candidates.length) return null;
  const score = question => {
    const terms = unique(words(`${question.q} ${(question.options || []).join(' ')} ${question.explain || ''}`)
      .filter(word => word.length > 2 && !STOP_WORDS.has(word)));
    return terms.reduce((total, word) => total + (bodyWords.has(word) ? 1 : 0), 0);
  };
  return candidates.reduce((best, candidate) => score(candidate) > score(best) ? candidate : best);
}

export function emptyDailyState(now = new Date()) {
  return {
    schemaVersion: 1,
    updatedAt: now.toISOString(),
    completed: [],
    currentDay: 0,
    streak: 0,
    lastDoneDate: null,
    quizPicked: {}
  };
}

function validatePayload(payload, ids, now = Date.now()) {
  const allowed = new Set(['schemaVersion', 'updatedAt', 'completed', 'currentDay', 'streak', 'lastDoneDate', 'quizPicked', 'skipped']);
  if (!plainObject(payload) || Object.keys(payload).some(key => !allowed.has(key)) ||
      !['schemaVersion', 'updatedAt', 'completed', 'currentDay', 'streak', 'lastDoneDate'].every(key => Object.hasOwn(payload, key))) {
    throw new Error('Sync data has an unexpected shape.');
  }
  if (payload.schemaVersion !== 1 || !validTimestamp(payload.updatedAt, now)) throw new Error('Sync data has an unsupported version or timestamp.');
  if (!Array.isArray(payload.completed) || payload.completed.length > ids.length) throw new Error('Sync completion list is invalid.');
  const known = new Set(ids);
  const completed = [];
  for (const id of payload.completed) {
    if (typeof id !== 'string' || !known.has(id) || BAD_KEYS.has(id)) throw new Error('Sync data contains an unknown lesson ID.');
    if (!completed.includes(id)) completed.push(id);
  }
  const skipped = payload.skipped === undefined ? [] : payload.skipped;
  if (!Array.isArray(skipped) || skipped.length > ids.length ||
      skipped.some(id => !known.has(id) || BAD_KEYS.has(id))) {
    throw new Error('Invalid skipped lesson list.');
  }
  if (!Number.isFinite(payload.currentDay) || !Number.isInteger(payload.currentDay) ||
      !Number.isFinite(payload.streak) || !Number.isInteger(payload.streak)) throw new Error('Sync counters must be whole numbers.');
  if (payload.lastDoneDate !== null && !validDate(payload.lastDoneDate)) throw new Error('Sync completion date is invalid.');
  const quizPicked = {};
  if (payload.quizPicked !== undefined) {
    if (!plainObject(payload.quizPicked) || Object.keys(payload.quizPicked).length > ids.length) throw new Error('Saved quiz choices are invalid.');
    for (const [id, choice] of Object.entries(payload.quizPicked)) {
      if (!known.has(id) || BAD_KEYS.has(id) || !Number.isInteger(choice)) throw new Error('Saved quiz choice is invalid.');
      quizPicked[id] = Math.max(0, Math.min(5, choice));
    }
  }
  return {
    schemaVersion: 1,
    updatedAt: payload.updatedAt,
    ...withProgress(completed, skipped),
    currentDay: Math.max(0, Math.min(Math.max(0, ids.length - 1), payload.currentDay)),
    streak: Math.max(0, Math.min(3650, payload.streak)),
    lastDoneDate: payload.lastDoneDate,
    quizPicked
  };
}

export function readDailyState(value, ids, now = Date.now()) {
  const payload = typeof value === 'string' ? JSON.parse(value) : value;
  return validatePayload(payload, ids, now);
}

export function migrateLegacyProgress(storage, items, graph, studio, now = new Date()) {
  const ids = items.map(item => item.id);
  const knownIds = new Set(ids);
  const read = key => {
    try {
      const raw = storage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const completed = new Set();
  const learning = read('lfz-learning-v1');
  for (const node of graph.nodes || []) {
    if (learning?.topics?.[node.id]?.status === 'demonstrated') {
      for (const id of node.lessons || []) if (knownIds.has(id)) completed.add(id);
    }
  }
  const notes = read('lfz-studio-progress') || {};
  for (const concept of studio.concepts || []) {
    if (notes[concept.id]?.status === 'verified') {
      for (const id of concept.lessons || []) if (knownIds.has(id)) completed.add(id);
    }
  }
  const legacyKeys = [];
  try { for (let i = 0; i < storage.length; i++) legacyKeys.push(storage.key(i)); } catch {}
  for (const key of legacyKeys.filter(value => value === 'lfz-etl-v1' || /^lfz-proj-[\w-]+-v1$/.test(value || ''))) {
    const known = read(key)?.known;
    if (!Array.isArray(known)) continue;
    for (const node of graph.nodes || []) {
      if (known.includes(node.id)) for (const id of node.lessons || []) if (knownIds.has(id)) completed.add(id);
    }
  }
  const dates = new Set();
  const clockLog = read('lfz-clock-log');
  if (Array.isArray(clockLog)) {
    for (const row of clockLog) {
      const stamp = row?.at;
      const date = typeof stamp === 'string' && DATE_RE.test(stamp) ? stamp :
        Number.isFinite(new Date(stamp).getTime()) ? localDay(new Date(stamp)) : null;
      if (validDate(date)) dates.add(date);
    }
  }
  for (const session of Object.values(learning?.sessions || {})) if (validDate(session?.day)) dates.add(session.day);
  const orderedDates = [...dates].sort();
  const lastDoneDate = orderedDates.at(-1) || null;
  let streak = 0;
  if (lastDoneDate) {
    for (let day = lastDoneDate; dates.has(day); day = addDays(day, -1)) streak++;
  }
  const nextIndex = items.findIndex(item => !completed.has(item.id));
  return {
    ...emptyDailyState(now),
    completed: [...completed],
    currentDay: nextIndex < 0 ? 0 : nextIndex,
    streak,
    lastDoneDate
  };
}

// Older snapshots have no skipped list. Completion always closes an open gap.
function withProgress(completed, skipped = []) {
  const gaps = unique(skipped).filter(id => !completed.includes(id));
  return {completed, ...(gaps.length ? {skipped: gaps} : {})};
}

export function nextOpen(state, items, after) {
  const gaps = state.skipped || [];
  const done = new Set(state.completed);
  for (let step = 1; step <= items.length; step++) {
    const index = (after + step) % items.length;
    const id = items[index].id;
    if (!done.has(id) && !gaps.includes(id)) return index;
  }
  for (const id of gaps) {
    const index = items.findIndex(item => item.id === id);
    if (index >= 0 && !done.has(id)) return index;
  }
  return -1;
}

export function skipLesson(state, id, items, date = new Date()) {
  const index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Cannot skip an unknown lesson.');
  if (state.completed.includes(id)) return state;
  const skipped = [...(state.skipped || []).filter(other => other !== id), id];
  const next = {...state, skipped, updatedAt: date.toISOString()};
  return {...next, currentDay: nextOpen(next, items, index)};
}

export function canFinish(state, id, question) {
  return Boolean(question && Number.isInteger(question.answer) && state.quizPicked[id] === question.answer);
}

// Only show exercises that are bundled and explicitly associated with the lesson.
const starters = new Map([
  ['py-01', ['py-celsius', 'Convert Celsius to Fahrenheit']],
  ['py-02', ['py-sumto', 'Sum the numbers from 1 to n']],
  ['py-03', ['py-vowels', 'Count the vowels']],
  ['py-04', ['py-vocab', 'Build a vocabulary']],
  ['py-05', ['py-countchars', 'Count characters']],
  ['py-06', ['py-readtext', 'Read a UTF-8 file']],
  ['py-07', ['py-tokenizer', 'Build a character tokenizer']],
  ['py-08', ['py-bigrams', 'Count adjacent tokens']]
]);

export function starterTask(item) {
  const entry = starters.get(item.id);
  return entry && item.exercises?.includes(entry[0]) ? {id: entry[0], title: entry[1]} : null;
}

export function completeToday(state, id, items, date = new Date()) {
  const index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Cannot complete an unknown lesson.');
  const today = localDay(date);
  let streak = state.streak;
  if (state.lastDoneDate !== today) streak = state.lastDoneDate === addDays(today, -1) ? streak + 1 : 1;
  const completed = unique([...state.completed, id]);
  const {skipped, ...rest} = state;
  const progress = withProgress(completed, skipped);
  // Give the oldest skipped step another chance after one successful check.
  const revisit = items.findIndex(item => item.id === progress.skipped?.[0]);
  const nextIndex = revisit >= 0 ? revisit : nextOpen(progress, items, index);
  return {
    ...rest,
    ...progress,
    updatedAt: date.toISOString(),
    currentDay: nextIndex < 0 ? index : nextIndex,
    streak,
    lastDoneDate: today
  };
}

export function setDailyChoice(state, id, index, now = new Date()) {
  return {...state, updatedAt: now.toISOString(), quizPicked: {...state.quizPicked, [id]: index}};
}

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64ToBytes(encoded) {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1) throw new Error('Sync link is malformed.');
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - encoded.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export function encodeSyncPayload(state, ids) {
  const checked = validatePayload(state, ids);
  const payload = {...checked};
  const encoded = bytesToBase64(new TextEncoder().encode(JSON.stringify(payload)));
  if (encoded.length > SYNC_LIMIT) throw new Error('This progress link is too large to share safely.');
  return encoded;
}

export function decodeSyncPayload(encoded, ids, now = Date.now()) {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > SYNC_LIMIT) {
    throw new Error('Sync link is empty or over the 4,096-character safety limit.');
  }
  let payload;
  try {
    payload = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(base64ToBytes(encoded)));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('Sync link does not contain valid JSON.');
    throw new Error('Sync link could not be decoded.');
  }
  return validatePayload(payload, ids, now);
}

export function mergeSyncState(local, incoming, ids) {
  const current = validatePayload(local, ids);
  const remote = validatePayload(incoming, ids);
  // Boot creates an empty state stamped "now". Its timestamp is not user activity.
  const blank = !current.currentDay && !current.streak && !current.lastDoneDate &&
    !current.completed.length && !current.skipped?.length && !Object.keys(current.quizPicked).length;
  const incomingWork = remote.currentDay || remote.streak || remote.lastDoneDate ||
    remote.completed.length || remote.skipped?.length || Object.keys(remote.quizPicked).length;
  const newer = Boolean(incomingWork && (blank || Date.parse(remote.updatedAt) > Date.parse(current.updatedAt)));
  const [preferred, other] = newer ? [remote, current] : [current, remote];
  const completed = unique([...current.completed, ...remote.completed]);
  const {skipped = [], ...base} = preferred;
  const progress = withProgress(completed, [...skipped, ...(other.skipped || [])]);
  const quizPicked = {...other.quizPicked, ...preferred.quizPicked};
  const merged = {...base, ...progress, quizPicked};
  return {state: merged, added: completed.length - current.completed.length, scalarsUpdated: newer};
}

export function usesStudioBridge(locationLike = globalThis.location) {
  return Boolean(locationLike && locationLike.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(locationLike.hostname));
}

export async function discoverLocalModels(fetcher = globalThis.fetch, locationLike = globalThis.location) {
  if (!usesStudioBridge(locationLike)) return {ok: false, models: []};
  try {
    const response = await fetcher('/studio-api/models', {signal: AbortSignal.timeout(2200)});
    if (!response.ok) return {ok: false, models: []};
    const data = await response.json();
    const rawModels = Array.isArray(data.models) ? data.models : [];
    const models = rawModels.filter(name => typeof name === 'string' && !/(?:^|[:\-])cloud(?:$|[:\-])/i.test(name));
    return {
      ok: true,
      models,
      target: typeof data.target === 'string' ? data.target : 'Ollama through the laptop bridge'
    };
  } catch {
    return {ok: false, models: []};
  }
}
