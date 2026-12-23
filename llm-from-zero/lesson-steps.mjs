// Lessons one step at a time, with a Run button on the examples.
// A lesson page is split at its headings into short steps (one idea per screen) with Back/Next at the bottom,
// like the card lessons on Brilliant or Duolingo. "One page" shows everything at once, as before; the choice
// is remembered. Python examples run here with Pyodide, whole C++ programs with clang in the browser.
// The answers to "Predict before you run" stay hidden until asked for. Reaching the last step marks the lesson
// read and counts the day toward a streak (one missed day a week is forgiven).
import { runCpp, runPython, resetPython, explainCrash, cppSaved, cppNeedsComputer, CPP_DOWNLOAD_MB } from './code-run.mjs';

export const MODE_KEY = 'lfz-lesson-mode', READ_KEY = 'lfz-lessons-read-v1', DAYS_KEY = 'lfz-days-v1';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const words = el => (el.textContent || '').trim().split(/\s+/).filter(Boolean).length;
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ------------------------------------------------------------------ streak */
/** Record that some learning happened today (a lesson finished or code run). */
export function markActiveDay(now = new Date()) {
  const days = read(DAYS_KEY, []), t = today(now);
  if (!days.includes(t)) { days.push(t); write(DAYS_KEY, days.slice(-400)); }
}
/** Days in a row with learning, ending today or yesterday. One missed day in any 7 is forgiven. */
export function streak(days = read(DAYS_KEY, []), now = new Date()) {
  const set = new Set(days);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!set.has(today(d))) d.setDate(d.getDate() - 1);          // today not done yet: count up to yesterday
  let n = 0, missed = [];
  for (let i = 0; i < 1000; i++) {
    if (set.has(today(d))) n++;
    else {
      const recent = missed.filter(m => m - i < 7);
      if (n === 0 || recent.length) break;                       // no streak yet, or a second miss within a week
      missed.push(i);
    }
    d.setDate(d.getDate() - 1);
  }
  return n;
}
export function markLessonRead(id) {
  const r = read(READ_KEY, {});
  const first = !r[id];
  if (first) { r[id] = Date.now(); write(READ_KEY, r); }
  markActiveDay();
  try { dispatchEvent(new Event('lfz-progress')); } catch {}
  return first;
}
export const lessonsRead = () => read(READ_KEY, {});

/* ------------------------------------------------------------------ predict answers */
function hidePredictAnswers(root) {
  root.querySelectorAll('h3, h2').forEach(h => {
    if (!/predict/i.test(h.textContent)) return;
    let seenCode = false, group = null;
    for (let el = h.nextElementSibling; el && !/^H[23]$/.test(el.tagName); el = el.nextElementSibling) {
      if (el.tagName === 'PRE' || el.classList.contains('code-wrap')) { seenCode = true; group = null; continue; }
      if (seenCode && el.tagName === 'P') {
        if (!group) {
          group = document.createElement('details'); group.className = 'reveal';
          group.innerHTML = '<summary>Show the answer</summary>';
          el.before(group);
        }
        group.append(el); el = group;
      }
    }
  });
}

/* ------------------------------------------------------------------ Run buttons */
function codeOf(pre) { return (pre.querySelector('code') || pre).textContent.replace(/\s+$/, '') + '\n'; }
function runnable(pre, lang) {
  if (pre.closest('figure.out, .code-wrap, [data-no-run]') || pre.dataset.lang === 'output' || pre.dataset.lang === 'shell') return null;
  const code = codeOf(pre);
  if (code.trim().length < 3) return null;
  const l = pre.dataset.lang || lang;
  if (l === 'cpp') return /\bint\s+main\s*\(/.test(code) ? 'cpp' : null;
  if (/^\s*(\$ |pip |npm |node |g\+\+ |python3? )/m.test(code) || /^\s*#include\b/m.test(code)) return null;
  return 'python';
}
function showResult(out, r, lang) {
  const parts = [];
  if (r.output) parts.push(`<pre class="run-text" data-lang="output">${esc(r.output)}</pre>`);
  if (r.diagnostics) parts.push(`<pre class="run-err" data-lang="output">${esc(r.diagnostics)}</pre>`);
  if (r.crash) parts.push(`<pre class="run-err" data-lang="output">${esc(r.crash)}</pre>`);
  const why = explainCrash(r.crash || r.diagnostics);
  let head;
  if (r.stage === 'timeout') head = '<b>Stopped</b>';
  else if (r.stage === 'compile' || r.stage === 'link') head = '<b>Did not compile.</b> The first error is usually the one to fix.';
  else if (r.ok) head = r.output ? (r.names ? '<b>Done.</b> Nothing was printed; these names now hold:' : '<b>Output</b>') : '<b>Ran without printing anything.</b>' + (lang === 'python' ? ' Add print(…) to see a value.' : '');
  else head = `<b>Stopped with an error</b>${r.exitCode ? ` (exit code ${r.exitCode})` : ''}`;
  out.innerHTML = `<p class="run-head">${head}${r.ms ? ` <span class="muted small">${(r.ms / 1000).toFixed(1)} s</span>` : ''}</p>${parts.join('')}${why ? `<p class="small">${esc(why)}</p>` : ''}`;
}
export function addRunButtons(root, { lang = 'python', scope = 'page' } = {}) {
  root.querySelectorAll('pre').forEach(pre => {
    const kind = runnable(pre, lang);
    if (!kind) return;
    if (kind === 'cpp' && cppNeedsComputer(codeOf(pre))) {
      const note = document.createElement('p');
      note.className = 'small muted run-note';
      note.textContent = 'This example reads and writes files, which the in-browser C++ runner cannot do. Run it on your own computer; the output is shown below it.';
      pre.after(note);
      return;
    }
    const wrap = document.createElement('div');
    wrap.className = 'code-wrap';
    pre.before(wrap); wrap.append(pre);
    const head = document.createElement('div');
    head.className = 'code-head';
    head.innerHTML = `<span class="code-lang">${kind === 'cpp' ? 'C++' : 'Python'}</span><button type="button" class="run-btn" aria-label="Run this ${kind === 'cpp' ? 'C++' : 'Python'} example">▶ Run</button>`;
    const btn = head.querySelector('button');
    const out = document.createElement('div');
    out.className = 'run-out'; out.hidden = true; out.setAttribute('aria-live', 'polite');
    wrap.prepend(head); wrap.append(out);
    btn.onclick = async () => {
      btn.disabled = true; out.hidden = false;
      const status = m => { out.innerHTML = `<p class="run-head muted">${esc(m)}</p>`; };
      status(kind === 'cpp' && !(await cppSaved()) ? `First C++ run: downloading the compiler (about ${CPP_DOWNLOAD_MB} MB, once). Wi-Fi helps.` : 'Starting…');
      try {
        const r = kind === 'cpp' ? await runCpp(codeOf(pre), { onStatus: status }) : await runPython(codeOf(pre), { onStatus: status, scope });
        showResult(out, r, kind);
        markActiveDay();
      } catch (e) {
        out.innerHTML = `<p class="run-head"><b>Could not run here.</b> ${navigator.onLine === false ? 'You are offline and the runner is not saved on this device yet. Connect once and try again.' : 'Try again in a moment. Reading the lesson still works.'}</p><details class="small"><summary>Technical details</summary><pre data-lang="output">${esc(String(e.message).slice(0, 2000))}</pre></details>`;
      } finally { btn.disabled = false; btn.textContent = '▶ Run again'; }
    };
  });
}

/* ------------------------------------------------------------------ steps */
function groupsOf(root) {
  const groups = [];
  let cur = [];
  for (const el of [...root.children]) {
    const starts = /^H[23]$/.test(el.tagName) || el.tagName === 'SECTION';
    if (starts && cur.length) { groups.push(cur); cur = []; }
    cur.push(el);
  }
  if (cur.length) groups.push(cur);
  // A tiny step (a sentence or two with no code) is joined to the next one.
  const merged = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i], small = g.reduce((n, el) => n + words(el), 0) < 30 && !g.some(el => el.querySelector?.('pre') || el.tagName === 'PRE');
    if (small && i + 1 < groups.length) groups[i + 1] = [...g, ...groups[i + 1]]; else merged.push(g);
  }
  return merged;
}
const titleOf = (group, i) => {
  const h = group.find(el => /^H[23]$/.test(el.tagName)) || group.find(el => el.tagName === 'SECTION')?.querySelector('h2, h3');
  return h ? h.textContent.replace(/^\d+\.\s*/, '').trim() : i === 0 ? 'Start here' : `Step ${i + 1}`;
};

/**
 * Turn the lesson on screen into steps. root: the element holding the lesson text (article.reader or .cpp-lesson).
 * Everything after it in the screen (check yourself, exercises, next lesson) becomes the last step.
 */
export function enhanceLesson(screen, { id, lang = 'python', root }) {
  if (!root) return;
  resetPython('lesson:' + id);
  hidePredictAnswers(root);
  addRunButtons(screen, { lang, scope: 'lesson:' + id });

  let top = root; while (top.parentElement && top.parentElement !== screen) top = top.parentElement;
  const groups = groupsOf(root);
  const after = [];
  for (let el = top.nextElementSibling; el; el = el.nextElementSibling) after.push(el);
  const meta = screen.querySelector('.ls-meta');
  if (groups.length < 2) return;

  const steps = document.createElement('div');
  steps.className = 'lesson-steps';
  const total = groups.length + (after.length ? 1 : 0);
  const names = groups.map(titleOf).concat(after.length ? ['Practise'] : []);
  steps.innerHTML = `<nav class="step-map" aria-label="Steps in this lesson"><ol>${names.map((n, i) => `<li><button type="button" data-step-go="${i}" aria-label="Step ${i + 1}: ${esc(n)}"></button></li>`).join('')}</ol><span class="step-count" aria-live="polite"></span></nav>`;
  top.before(steps);
  const sections = groups.map((g, i) => {
    const s = document.createElement('section');
    s.className = 'step'; s.dataset.step = i; s.setAttribute('aria-label', names[i]);
    g.forEach(el => s.append(el));
    steps.append(s); return s;
  });
  if (after.length) {
    const s = document.createElement('section');
    s.className = 'step step-practice'; s.dataset.step = groups.length; s.setAttribute('aria-label', 'Practise');
    s.innerHTML = '<div class="done-card" hidden></div>';
    after.forEach(el => s.append(el));
    steps.append(s); sections.push(s);
  }
  // The emptied container (article or wrapper) stays in place but holds nothing now.
  if (!root.children.length) root.hidden = true;
  if (top !== root && !top.textContent.trim()) top.hidden = true;

  const bar = document.createElement('div');
  bar.className = 'stepper';
  bar.innerHTML = `<button type="button" class="step-back">← Back</button><button type="button" class="primary step-next">Next →</button>`;
  steps.append(bar);

  const toggle = document.createElement('button');
  toggle.type = 'button'; toggle.className = 'linkish step-mode';
  if (meta) {
    meta.innerHTML = meta.innerHTML.replace(/Reading about (\d+) min/, `${total} short steps · about $1 min`);
    meta.append(' · ', toggle);
  } else steps.prepend(toggle);

  const key = 'lfz-step:' + id;
  let at = Math.min(Number(sessionStorage.getItem(key)) || 0, total - 1);
  function show(i, { focus = true } = {}) {
    const stepMode = read(MODE_KEY, 'steps') === 'steps';
    at = Math.max(0, Math.min(total - 1, i));
    try { sessionStorage.setItem(key, String(at)); } catch {}
    screen.classList.toggle('in-steps', stepMode);
    screen.classList.toggle('steps-later', stepMode && at > 0);
    sections.forEach((s, k) => { s.hidden = stepMode && k !== at; });
    steps.querySelector('.step-map').hidden = !stepMode;
    bar.hidden = !stepMode;
    toggle.textContent = stepMode ? 'Show as one page' : 'Show step by step';
    steps.querySelectorAll('[data-step-go]').forEach((b, k) => { b.setAttribute('aria-current', k === at ? 'step' : 'false'); b.dataset.state = k < at ? 'done' : k === at ? 'now' : ''; });
    steps.querySelector('.step-count').textContent = `${at + 1} of ${total} · ${names[at]}`;
    bar.querySelector('.step-back').disabled = at === 0;
    const last = at === total - 1;
    bar.querySelector('.step-next').hidden = last;
    bar.querySelector('.step-next').textContent = at === total - 2 && after.length ? 'Practise →' : 'Next →';
    if ((last || !stepMode) && after.length) finish();
    if (stepMode && focus) {
      const h = sections[at].querySelector('h1, h2, h3') || sections[at];
      h.setAttribute('tabindex', '-1');
      steps.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      h.focus({ preventScroll: true });
    }
  }
  let finished = false;
  function finish() {
    if (finished) return; finished = true;
    if (read(MODE_KEY, 'steps') !== 'steps') return;            // one-page readers mark nothing just by opening
    const first = markLessonRead(id), n = streak();
    const card = steps.querySelector('.done-card');
    card.hidden = false;
    card.innerHTML = `<p class="done-mark" aria-hidden="true">✓</p><div><p><b>${first ? 'Lesson read.' : 'Lesson read again.'}</b>${n > 1 ? ` ${n}-day streak.` : ''}</p><p class="small">Now try it yourself: the exercises below check your code.</p></div>`;
  }
  bar.querySelector('.step-back').onclick = () => show(at - 1);
  bar.querySelector('.step-next').onclick = () => show(at + 1);
  steps.querySelectorAll('[data-step-go]').forEach(b => b.onclick = () => show(Number(b.dataset.stepGo)));
  toggle.onclick = () => { write(MODE_KEY, read(MODE_KEY, 'steps') === 'steps' ? 'page' : 'steps'); show(at, { focus: false }); };
  screen.addEventListener('keydown', e => {
    if (read(MODE_KEY, 'steps') !== 'steps' || e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'ArrowRight' && at < total - 1) { e.preventDefault(); show(at + 1); }
    if (e.key === 'ArrowLeft' && at > 0) { e.preventDefault(); show(at - 1); }
  });
  show(at, { focus: false });
}
