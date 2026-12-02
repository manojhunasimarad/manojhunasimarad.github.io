// The way in (audit B03, D01, D05): a short, optional start choice instead of an automatic 11-step tour,
// a "Continue" that names the exact lesson or exercise, and the learner's language preference.
// Pure helpers plus small HTML builders; learning-ui.mjs draws them on Today. Tested in tools/start.test.mjs.

export const START_KEY = 'lfz-start-v1', LANG_KEY = 'lfz-lang-v1', RECENT_KEY = 'lfz-nav-recent';
export const LANGS = { python: 'Python', cpp: 'C++' };

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const readJSON = (get, k, d) => { try { const v = get(k); return v == null ? d : JSON.parse(v); } catch { return d; } };

// Plain words for each goal: what you will be able to do, with the jargon spelled out the first time.
export const GOAL_OUTCOMES = {
  apps: 'Build small AI apps: Python, working with text, running a language model on your own computer, retrieval (finding the right passages to answer from) and simple agents.',
  build: 'Understand how language models work inside, then train a tiny one yourself: maths in code, neural networks, PyTorch and the transformer.',
  etl: 'Data engineering: SQL, data quality and Spark, building up to an ETL pipeline (extract, transform, load) that moves and cleans data in batches and streams.',
  'rag-project': 'Project: a question-answering assistant that answers from your documents and cites them (RAG, retrieval-augmented generation).',
  'fl-project': 'Project: federated learning, where several devices train one model together without sending their data anywhere.',
  'gpu-project': 'Project: run a machine-learning pipeline on a GPU (a graphics card) and measure the speed-up honestly.',
  all: 'Explore the whole map at your own pace, in any order.'
};

export function readLang(get) { const v = readJSON(get, LANG_KEY, null); return LANGS[v] ? v : 'python'; }

/** First visit = no start choice saved and no sign of earlier learning on this device. */
export function needsStart(get, learning) {
  if (readJSON(get, START_KEY, null)) return false;
  const busy = Object.keys(learning?.topics || {}).length || Object.keys(learning?.sessions || {}).length;
  const solved = Object.keys(readJSON(get, 'lfz-solved-v1', null)?.ids || {}).length;
  const recent = (readJSON(get, RECENT_KEY, []) || []).length;
  return !(busy || solved || recent);
}

export const BAD_LABEL = /could not (start|load)|^loading\b|not found/i;
/** The exact page to continue: the last lesson, exercise or step opened in the past 14 days. */
export function continueTarget(get, now = Date.now()) {
  // Skip entries saved while an error screen was showing (older versions stored its heading as the title).
  const r = (readJSON(get, RECENT_KEY, []) || []).find(x => x && x.to && x.label && !BAD_LABEL.test(x.label) && now - (x.at || 0) < 14 * 864e5);
  return r ? { to: r.to, label: r.label, section: r.section || '' } : null;
}

/**
 * The next concrete lesson inside a topic: the first of its lessons whose exercises are not all solved yet
 * (solved = passed the tests, which is demonstrated work, not a page view). Returns {id, title, n, of}.
 */
export function nextLesson(topic, lessons, solvedIds = {}) {
  const list = (topic?.lessons || []).map(id => lessons.get(id)).filter(Boolean);
  if (!list.length) return null;
  const i = list.findIndex(l => !(l.exercises || []).length || (l.exercises || []).some(x => !solvedIds[x]));
  const k = i < 0 ? list.length - 1 : i;
  return { id: list[k].id, title: list[k].title, n: k + 1, of: list.length, minutes: Number(list[k].minutes) || null, exercises: list[k].exercises || [] };
}

/** Where each start route goes. */
export function startRoute(route) {
  if (route === 'beginner') return { track: 'apps', go: '#lesson/py-01' };
  if (route === 'browse') return { track: null, go: '#library?all' };
  return { track: null, go: '#today' };
}

export function startChoiceHTML({ tracks, lang }) {
  const goal = t => `<li><button type="button" class="sc-goal" data-start-goal="${esc(t.id)}"><b>${esc(t.title)}</b><span>${esc(GOAL_OUTCOMES[t.id] || '')}</span></button></li>`;
  return `<section class="start-choice" aria-labelledby="sc-title">
  <p class="eyebrow">LLM FROM ZERO · FREE · NO ACCOUNT · WORKS OFFLINE</p>
  <h1 id="sc-title">Learn to build AI, one small step at a time</h1>
  <p class="intro">Short lessons, small exercises that check your code and tell you what went wrong, and reviews spaced out so you remember. Everything stays on this device unless you turn on sync.</p>
  <fieldset class="sc-lang"><legend>Language for the programming basics</legend>
    <label><input type="radio" name="sc-lang" value="python"${lang === 'python' ? ' checked' : ''}> Python <small>runs here, in your browser</small></label>
    <label><input type="radio" name="sc-lang" value="cpp"${lang === 'cpp' ? ' checked' : ''}> C++ <small>checked examples you compile and run on your own computer</small></label>
  </fieldset>
  <div class="sc-routes">
    <button type="button" class="sc-route primary" data-start-route="beginner"><b>I'm new to programming</b><span>Start with lesson 1, values and variables (about 10 minutes), then convert a temperature in code.</span></button>
    <button type="button" class="sc-route" data-start-route="coder" aria-expanded="false" aria-controls="sc-goals"><b>I can already code</b><span>Choose what you want to build, and skip what you know.</span></button>
    <a class="sc-route" href="#library?all" data-start-route="browse"><b>Just let me browse</b><span>Every lesson, searchable.</span></a>
  </div>
  <div id="sc-goals" class="sc-goals" hidden><h2>What do you want to build?</h2><ul>${tracks.map(goal).join('')}</ul><p class="small muted">You can change this any time on Today.</p></div>
</section>`;
}

/**
 * A learner who chose "I'm new to programming" works on Python first until its exercises are solved, even
 * though shorter standalone topics (Git) sort first on the shared path. Used by Today and the progress bar,
 * so both name the same "now". Returns the Python topic node, or null.
 */
export function beginnerNow(get, graph, { demonstrated = false } = {}) {
  const st = readJSON(get, START_KEY, null);
  if (st?.route !== 'beginner' || demonstrated) return null;
  const py = graph?.nodes?.find(n => n.id === 'python');
  const solved = readJSON(get, 'lfz-solved-v1', null)?.ids || {};
  return py && (py.practice || []).some(x => !solved[x]) ? py : null;
}

/* ------------------------------------------------------------------ sync and backup of the learner's choices */
// One sync file for the language choice, the start choice and the C++ drafts/results (lfz-cpp-v1), so a
// phone and a laptop agree. Merge rules: a choice is kept by its newest time; each C++ draft by its newest
// "updated"; download counts by the larger; local passes and solution views are kept from either side.
export const CPP_KEY = 'lfz-cpp-v1';
const okCpp = s => s && s.version === 1 && typeof s.drafts === 'object';
export function emptyPrefs() { return { app: 'lfz-learner', version: 1, lang: null, start: null, cpp: { version: 1, drafts: {}, downloads: {}, local: {}, solution: {} } }; }
export function readPrefs(get) {
  const p = emptyPrefs(), cpp = readJSON(get, CPP_KEY, null);
  p.lang = readJSON(get, LANG_KEY, null); p.start = readJSON(get, START_KEY, null);
  if (okCpp(cpp)) p.cpp = { ...p.cpp, ...cpp };
  return p;
}
export function mergePrefs(local, remote) {
  const l = local && local.app === 'lfz-learner' ? local : emptyPrefs(), r = remote && remote.app === 'lfz-learner' ? remote : emptyPrefs();
  const start = !l.start ? r.start : !r.start ? l.start : (r.start.at || 0) > (l.start.at || 0) ? r.start : l.start;
  const lang = LANGS[l.lang] ? l.lang : LANGS[r.lang] ? r.lang : null;
  const a = okCpp(l.cpp) ? l.cpp : emptyPrefs().cpp, b = okCpp(r.cpp) ? r.cpp : emptyPrefs().cpp;
  const drafts = { ...a.drafts };
  for (const [id, d] of Object.entries(b.drafts || {})) if (d && typeof d.code === 'string' && (!drafts[id] || (d.updated || 0) > (drafts[id].updated || 0))) drafts[id] = d;
  const downloads = { ...a.downloads };
  for (const [id, n] of Object.entries(b.downloads || {})) downloads[id] = Math.max(downloads[id] || 0, Number(n) || 0);
  const local2 = { ...(b.local || {}), ...(a.local || {}) };
  const solution = { ...(b.solution || {}) };
  for (const [id, at] of Object.entries(a.solution || {})) solution[id] = Math.min(solution[id] || Infinity, at);
  return { app: 'lfz-learner', version: 1, lang, start, cpp: { version: 1, drafts, downloads, local: local2, solution } };
}
