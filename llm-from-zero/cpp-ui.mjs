// C++ on the learning desk (Phase 4). One concept, one active language: the lesson page shows the C++
// companion when C++ is chosen, and each covered exercise has a C++ page with its own draft, hints, a test
// file to download. "Run tests" compiles and runs the learner's code with the tests in this browser (clang built
// for WebAssembly, see code-run.mjs); nothing is sent anywhere. A pass here is recorded as verified; a pass the
// learner reports from their own computer stays self-reported.
import { LANG_KEY, LANGS, readLang } from './start.mjs';
import { runCpp, cppSaved, cppNeedsComputer, explainCrash, CPP_DOWNLOAD_MB } from './code-run.mjs';
import { markActiveDay } from './lesson-steps.mjs';

export const CPP_KEY = 'lfz-cpp-v1';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lget = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

let data = null, loading = null;
export function loadCpp() {
  if (data) return Promise.resolve(data);
  if (!loading) loading = fetch('content/cpp.json').then(r => { if (!r.ok) throw Error('C++ content could not load'); return r.json(); }).then(d => (data = d)).catch(e => { loading = null; throw e; });
  return loading;
}
export const lang = () => readLang(lget);
export function setLang(v) { if (LANGS[v]) { lset(LANG_KEY, v); window.dispatchEvent(new Event('lfz-lang')); } }

// Per-exercise C++ state, kept apart from the Python practice app's drafts and results:
// { drafts: {id: {code, updated}}, downloads: {id: n}, local: {id: {passed, at}}, solution: {id: at} }
export function cppState() { try { const s = JSON.parse(lget(CPP_KEY)); if (s && s.version === 1) return s; } catch {} return { version: 1, drafts: {}, downloads: {}, local: {}, solution: {} }; }
function saveState(s) { return lset(CPP_KEY, s); }

/** The file the learner compiles: the test helper, their code, then the tests. */
export function testFile(d, id, code) {
  const v = d.exercises[id];
  return `// ${v.title} (LLM From Zero, C++ version)\n// Compile and run:  g++ -std=c++17 -Wall -Wextra ${id}.cpp -o ${id} && ./${id}\n// (On Windows: ... -o ${id}.exe && ${id}.exe). The program prints PASS or FAIL for each test.\n\n`
    + d.check + '\n// ---------------- your code ----------------\n' + code + '\n// ---------------- the tests ----------------\n' + v.tests;
}

export function langSwitch(current, { label = 'Code language' } = {}) {
  return `<div class="lang-switch" role="group" aria-label="${esc(label)}">${Object.entries(LANGS).map(([k, n]) => `<button type="button" data-lang-pick="${k}" aria-pressed="${k === current}">${esc(n)}</button>`).join('')}</div>`;
}
export function bindLangSwitch(root, rerender) {
  root.querySelectorAll('[data-lang-pick]').forEach(b => b.onclick = () => { if (b.getAttribute('aria-pressed') === 'true') return; setLang(b.dataset.langPick); rerender(); root.querySelector(`[data-lang-pick="${b.dataset.langPick}"]`)?.focus(); });
}

const codeBlock = (code, langId) => `<pre data-lang="${langId}"><code>${esc(code)}</code></pre>`;
const outBlock = out => `<figure class="out"><figcaption>Output</figcaption><pre data-lang="output">${esc(out)}</pre></figure>`;

/** The C++ companion for a lesson, or null when the lesson is Python only. */
export function lessonCppHTML(d, id) {
  const l = d.lessons[id]; if (!l) return null;
  return `<div class="cpp-lesson">
    <p class="ls-outcome"><b>You will be able to:</b> ${esc(l.outcome)}</p>
    <div class="ls-explain">${l.intro}</div>
    ${l.examples.map((e, i) => `<section class="ls-example"><h2>${i + 1}. ${esc(e.title)}</h2>${codeBlock(e.code, 'cpp')}${outBlock(e.output)}<p>${esc(e.explain)}</p></section>`).join('')}
    <section class="ls-task"><h2>${esc(l.predict.title)}</h2><p>${esc(l.predict.question)}</p>${codeBlock(l.predict.code, 'cpp')}
      <details><summary>Show the answer</summary>${outBlock(l.predict.output)}<p>${esc(l.predict.explain)}</p></details></section>
    <section class="ls-diff"><h2>Coming from Python?</h2><ul>${l.differences.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>
    <p class="small muted">${esc(d.runtime.cpp)}</p>
  </div>`;
}

/** One line per exercise in "Try it": where it runs in each language. */
export function exerciseLinks(d, ids, titles, current) {
  if (!ids.length) return '';
  return `<ul class="try-list">${ids.map(id => {
    const cov = d?.coverage?.exercises?.[id], has = !!d?.exercises?.[id], t = esc(titles.get(id) || id);
    const py = `<a class="button${current === 'python' ? ' primary' : ''}" href="index.html#/ex/${esc(id)}">Python: open and run here</a>`;
    const cpp = has ? `<a class="button${current === 'cpp' ? ' primary' : ''}" href="#cpp/${esc(id)}">C++: open and run here</a>` : '';
    const note = current === 'cpp' && !has ? `<p class="small muted">Python only: ${esc(cov?.reason || 'C++ version not written yet.')}</p>` : '';
    return `<li><b>${t}</b><div class="actions">${current === 'cpp' ? cpp + py : py + cpp}</div>${note}</li>`;
  }).join('')}</ul>`;
}

/** The C++ exercise page at studio.html#cpp/<id>. statement: the shared problem statement (HTML). */
export function renderCppExercise(screen, d, id, { statement = '', lessonId = null, next = null } = {}) {
  const v = d.exercises[id];
  if (!v) { screen.innerHTML = `<h1>No C++ version of this exercise yet</h1><p>${esc(d.coverage.exercises[id]?.reason || '')}</p><p><a href="index.html#/ex/${esc(id)}">Open the Python version</a></p>`; return; }
  const st = cppState(), draft = st.drafts[id]?.code ?? v.starter, tried = (st.downloads[id] || 0) > 0 || (st.runs?.[id] || 0) > 0 || (st.drafts[id] && st.drafts[id].code !== v.starter);
  const passed = st.local[id]?.passed && st.local[id]?.kind === 'browser', files = cppNeedsComputer(v.solution);
  screen.innerHTML = `<p class="eyebrow">PRACTICE · C++</p><h1>${esc(v.title)}</h1>
    <div class="cpp-ex">
      <section class="ls-statement"><h2>The task</h2>${statement}<p>In C++ the function is <code>${esc(v.signature)}</code>.</p></section>
      <section><h2>Your code</h2><label class="visually-hidden" for="cpp-code">Your C++ code for ${esc(v.title)}</label>
        <textarea id="cpp-code" class="code-input" spellcheck="false" autocapitalize="off" autocomplete="off" rows="${Math.min(22, Math.max(8, draft.split('\n').length + 2))}">${esc(draft)}</textarea>
        <p class="small muted" id="cpp-saved" aria-live="polite">${st.drafts[id] ? 'Your draft is saved in this browser.' : 'Changes are saved in this browser as you type.'}</p>
        <div class="actions">${files ? '' : '<button type="button" class="primary run-tests" data-cpp="run">▶ Run tests</button>'}<button type="button" data-cpp="reset">Start again</button></div>${files ? '<p class="info">This exercise reads a file, which the in-browser C++ runner cannot do. Run it on your own computer (below), or try the Python version, which runs here.</p>' : ''}
        <div class="test-results" id="cpp-results" aria-live="polite">${passed ? '<p class="pass-line"><b>✓ You passed every test here before.</b> Run again any time.</p>' : ''}</div></section>
      <section><h2>Hints, one at a time</h2><ol class="hint-list">${v.hints.map((h, i) => `<li${i ? ' hidden' : ''}>${esc(h)}</li>`).join('')}</ol>${v.hints.length > 1 ? '<button type="button" data-cpp="hint">Show another hint</button>' : ''}</section>
      <details class="more"><summary>Coming from Python?</summary><ul>${v.differences.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
      <section><h2>Reference solution</h2>${tried || st.solution[id] ? `<details${st.solution[id] ? ' open' : ''} data-cpp="solution"><summary>Show the solution</summary>${codeBlock(v.solution, 'cpp')}</details>` : '<p class="muted">Unlocks after your first run: try it yourself first.</p>'}</section>
      <details class="more run-local"${files ? ' open' : ''}><summary>${files ? 'Run it on your own computer' : 'Run it on your own computer instead'}</summary>
        <p>Download one file with your code and the tests, then run one command:</p>
        <pre data-lang="shell"><code>g++ -std=c++17 -Wall -Wextra ${esc(id)}.cpp -o ${esc(id)} &amp;&amp; ./${esc(id)}</code></pre>
        <div class="actions"><button type="button" data-cpp="download">Download ${esc(id)}.cpp</button><button type="button" data-cpp="copy">Copy file</button></div>
        <p class="small">Windows (MSYS2 or MinGW): <code>g++ -std=c++17 -Wall -Wextra ${esc(id)}.cpp -o ${esc(id)}.exe</code>, then <code>${esc(id)}.exe</code>. Visual Studio: <code>cl /std:c++17 /EHsc ${esc(id)}.cpp</code>. macOS: <code>xcode-select --install</code>, then <code>clang++</code> with the same options.</p>
        <p><label><input type="checkbox" data-cpp="local"${st.local[id]?.passed && st.local[id]?.kind !== 'browser' ? ' checked' : ''}> All tests passed on my computer</label> <span class="small muted">(recorded as self-reported)</span></p></details>
      <p class="actions">${lessonId ? `<a class="button" href="#lesson/${esc(lessonId)}">← Back to the lesson</a>` : ''}${next ? `<a class="button${passed ? ' primary' : ''}" data-next href="${esc(next.href)}">Next: ${esc(next.title)} →</a>` : ''}<a class="button" href="index.html#/ex/${esc(id)}">Same exercise in Python</a></p>
    </div>`;
  const ta = screen.querySelector('#cpp-code'), saved = screen.querySelector('#cpp-saved');
  let t = 0;
  ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const s = cppState(); s.drafts[id] = { code: ta.value, updated: Date.now() }; saved.textContent = saveState(s) ? 'Draft saved in this browser.' : 'Could not save: browser storage is full or blocked.'; }, 300); });
  ta.addEventListener('keydown', e => { if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); const a = ta.selectionStart; ta.setRangeText('    ', a, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } });
  const results = screen.querySelector('#cpp-results'), runBtn = screen.querySelector('[data-cpp="run"]');
  if (runBtn) runBtn.onclick = async () => {
    runBtn.disabled = true;
    const s0 = cppState(); s0.drafts[id] = { code: ta.value, updated: Date.now() }; s0.runs = s0.runs || {}; s0.runs[id] = (s0.runs[id] || 0) + 1; saveState(s0);
    const say = m => { results.innerHTML = `<p class="muted">${esc(m)}</p>`; };
    say(!(await cppSaved()) ? `First C++ run: downloading the compiler (about ${CPP_DOWNLOAD_MB} MB, once). Wi-Fi helps.` : 'Compiling…');
    try {
      const r = await runCpp(testFile(d, id, ta.value), { onStatus: say });
      markActiveDay();
      results.innerHTML = resultsHTML(r);
      if (r.ok) {
        const s = cppState(); s.local[id] = { passed: true, at: Date.now(), kind: 'browser' }; saveState(s);
        screen.querySelector('[data-next]')?.classList.add('primary');
      }
      if (!screen.querySelector('[data-cpp="solution"]')) { const keep = results.innerHTML; renderCppExercise(screen, d, id, { statement, lessonId, next }); screen.querySelector('#cpp-results').innerHTML = keep; }
    } catch (e) {
      results.innerHTML = `<p><b>Could not run here.</b> ${navigator.onLine === false ? 'You are offline and the compiler is not saved on this device yet.' : 'Try again in a moment, or run it on your own computer (below).'}</p><details class="small"><summary>Technical details</summary><pre data-lang="output">${esc(String(e.message).slice(0, 1500))}</pre></details>`;
    } finally { runBtn.disabled = false; }
  };
  screen.querySelector('[data-cpp="download"]').onclick = () => {
    const blob = new Blob([testFile(d, id, ta.value)], { type: 'text/x-c++src' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = id + '.cpp'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const s = cppState(); s.downloads[id] = (s.downloads[id] || 0) + 1; s.drafts[id] = { code: ta.value, updated: Date.now() }; saveState(s);
    saved.textContent = `Downloaded ${id}.cpp. Run it with the command below.`;
    if (!screen.querySelector('[data-cpp="solution"]')) renderCppExercise(screen, d, id, { statement, lessonId, next });
  };
  screen.querySelector('[data-cpp="copy"]').onclick = async () => { try { await navigator.clipboard.writeText(testFile(d, id, ta.value)); saved.textContent = 'Copied the whole file. Paste it into ' + id + '.cpp.'; } catch { saved.textContent = 'Could not copy on this device: use Download.'; } };
  screen.querySelector('[data-cpp="reset"]').onclick = () => { if (!confirmReset()) return; ta.value = v.starter; const s = cppState(); delete s.drafts[id]; saveState(s); saved.textContent = 'Back to the starter. Your old draft was removed.'; ta.focus(); };
  screen.querySelector('[data-cpp="hint"]')?.addEventListener('click', e => { const next = screen.querySelector('.hint-list li[hidden]'); if (next) { next.hidden = false; next.setAttribute('tabindex', '-1'); next.focus(); } if (!screen.querySelector('.hint-list li[hidden]')) e.target.hidden = true; });
  screen.querySelector('[data-cpp="local"]').onchange = e => { const s = cppState(); if (e.target.checked) s.local[id] = { passed: true, at: Date.now(), kind: 'self-reported' }; else delete s.local[id]; saveState(s); };
  screen.querySelector('[data-cpp="solution"]')?.addEventListener('toggle', e => { if (e.target.open) { const s = cppState(); s.solution[id] = s.solution[id] || Date.now(); saveState(s); } });
}
/** Test results as a list: PASS lines short, FAIL lines with what was expected and what came back. */
export function resultsHTML(r) {
  if (r.stage === 'compile' || r.stage === 'link') return `<p class="fail-line"><b>Did not compile.</b> Fix the first error, then run again.</p><pre class="run-err" data-lang="output">${esc(r.diagnostics)}</pre>${explainCrash(r.diagnostics) ? `<p class="small">${esc(explainCrash(r.diagnostics))}</p>` : ''}`;
  if (r.stage === 'timeout') return `<p class="fail-line"><b>Stopped.</b> ${esc(r.crash)}</p>`;
  const out = r.output || '', blocks = out.split(/\n(?=PASS|FAIL)/), summary = /(\d+) of (\d+) tests passed\./.exec(out);
  const items = blocks.filter(b => /^(PASS|FAIL)/.test(b)).map(b => { const ok = b.startsWith('PASS'); return `<li class="${ok ? 'pass' : 'fail'}"><b>${ok ? '✓' : '✗'}</b> <code>${esc(b.replace(/^(PASS|FAIL)\s+/, '').split('\n')[0])}</code>${ok ? '' : `<pre data-lang="output">${esc(b.split('\n').slice(1).join('\n').replace(/\n\n[\s\S]*$/, '').split('\n').map(l => l.trim()).filter(Boolean).join('\n'))}</pre>`}</li>`; });
  const head = r.ok ? `<p class="pass-line"><b>✓ ${summary ? `All ${summary[2]} tests passed.` : 'All tests passed.'}</b> Nice work.</p>`
    : `<p class="fail-line"><b>${summary ? `${summary[1]} of ${summary[2]} tests passed.` : 'Not passing yet.'}</b> Read the first ✗: what did you expect, and what came back?</p>`;
  const crash = r.crash ? `<p class="fail-line"><b>The program crashed.</b> ${esc(explainCrash(r.crash) || r.crash)}</p>` : '';
  return head + crash + (items.length ? `<ul class="test-list">${items.join('')}</ul>` : out ? `<pre data-lang="output">${esc(out)}</pre>` : '');
}
// A reset deletes a draft: ask in words on the page rather than a browser dialog (dialogs block automation and screen readers handle them poorly).
let resetArmed = 0;
function confirmReset() { if (Date.now() - resetArmed < 4000) { resetArmed = 0; return true; } resetArmed = Date.now(); const el = document.getElementById('cpp-saved'); if (el) el.textContent = 'Press "Start again" once more within 4 seconds to replace your draft with the starter.'; return false; }
