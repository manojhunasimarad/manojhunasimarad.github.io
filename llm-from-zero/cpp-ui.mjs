// C++ on the learning desk (Phase 4). One concept, one active language: the lesson page shows the C++
// companion when C++ is chosen, and each covered exercise has a C++ page with its own draft, hints, a test
// file to download and honest "Run on your computer" instructions. Nothing here compiles or runs C++ in the
// browser, and nothing is sent anywhere: a local pass is recorded as self-reported, never as verified.
import { LANG_KEY, LANGS, readLang } from './start.mjs';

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
    const cpp = has ? `<a class="button${current === 'cpp' ? ' primary' : ''}" href="#cpp/${esc(id)}">C++: write here, run on your computer</a>` : '';
    const note = current === 'cpp' && !has ? `<p class="small muted">Python only: ${esc(cov?.reason || 'C++ version not written yet.')}</p>` : '';
    return `<li><b>${t}</b><div class="actions">${current === 'cpp' ? cpp + py : py + cpp}</div>${note}</li>`;
  }).join('')}</ul>`;
}

/** The C++ exercise page at studio.html#cpp/<id>. statement: the shared problem statement (HTML). */
export function renderCppExercise(screen, d, id, { statement = '', lessonId = null, next = null } = {}) {
  const v = d.exercises[id];
  if (!v) { screen.innerHTML = `<h1>No C++ version of this exercise yet</h1><p>${esc(d.coverage.exercises[id]?.reason || '')}</p><p><a href="index.html#/ex/${esc(id)}">Open the Python version</a></p>`; return; }
  const st = cppState(), draft = st.drafts[id]?.code ?? v.starter, tried = (st.downloads[id] || 0) > 0 || (st.drafts[id] && st.drafts[id].code !== v.starter);
  screen.innerHTML = `<p class="eyebrow">PRACTICE · C++ VERSION</p><h1>${esc(v.title)}</h1>
    <div class="cpp-ex">
      <section class="ls-statement"><h2>The task</h2>${statement}<p>In C++ the function is <code>${esc(v.signature)}</code>.</p></section>
      <section><h2>Your code</h2><label class="visually-hidden" for="cpp-code">Your C++ code for ${esc(v.title)}</label>
        <textarea id="cpp-code" class="code-input" spellcheck="false" autocapitalize="off" autocomplete="off" rows="${Math.min(22, Math.max(8, draft.split('\n').length + 2))}">${esc(draft)}</textarea>
        <p class="small muted" id="cpp-saved" aria-live="polite">${st.drafts[id] ? 'Your draft is saved in this browser.' : 'Changes are saved in this browser as you type.'}</p>
        <div class="actions"><button type="button" class="primary" data-cpp="download">Download file to run</button><button type="button" data-cpp="copy">Copy file</button><button type="button" data-cpp="reset">Start again from the starter</button></div></section>
      <section class="run-local"><h2>Run it on your computer</h2>
        <p>This site runs Python in the browser but not C++. The file you download has your code and the tests in one place, so one command checks it:</p>
        <pre data-lang="shell"><code>g++ -std=c++17 -Wall -Wextra ${esc(id)}.cpp -o ${esc(id)} &amp;&amp; ./${esc(id)}</code></pre>
        <details><summary>Windows, and getting a compiler</summary><p>On Windows with MSYS2 or MinGW: <code>g++ -std=c++17 -Wall -Wextra ${esc(id)}.cpp -o ${esc(id)}.exe</code>, then <code>${esc(id)}.exe</code>. With Visual Studio's Developer Command Prompt: <code>cl /std:c++17 /EHsc ${esc(id)}.cpp</code>. On macOS install the command line tools (<code>xcode-select --install</code>) and use <code>clang++</code> with the same options. On Linux install <code>g++</code> from your package manager.</p></details>
        <p>It prints <b>PASS</b> or <b>FAIL</b> for each test. A FAIL shows what was expected and what your code returned. When the last line says every test passed, record it below.</p>
        <p><label><input type="checkbox" data-cpp="local"${st.local[id]?.passed ? ' checked' : ''}> All tests passed when I ran it on my computer</label><br><span class="small muted">Recorded as <b>self-reported</b>. The site did not run your code, so this is not shown as a verified pass.</span></p></section>
      <section><h2>Hints, one at a time</h2><ol class="hint-list">${v.hints.map((h, i) => `<li${i ? ' hidden' : ''}>${esc(h)}</li>`).join('')}</ol>${v.hints.length > 1 ? '<button type="button" data-cpp="hint">Show another hint</button>' : ''}</section>
      <section><h2>Coming from Python?</h2><ul>${v.differences.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>
      <section><h2>Reference solution</h2>${tried || st.solution[id] ? `<details${st.solution[id] ? ' open' : ''} data-cpp="solution"><summary>Show the solution</summary>${codeBlock(v.solution, 'cpp')}</details>` : '<p class="muted">Unlocks after you change the starter or download your file once: try it yourself first.</p>'}</section>
      <p class="actions">${lessonId ? `<a class="button" href="#lesson/${esc(lessonId)}">← Back to the lesson</a>` : ''}<a class="button" href="index.html#/ex/${esc(id)}">Python version (runs here)</a>${next ? `<a class="button" href="${esc(next.href)}">Next: ${esc(next.title)} →</a>` : ''}</p>
    </div>`;
  const ta = screen.querySelector('#cpp-code'), saved = screen.querySelector('#cpp-saved');
  let t = 0;
  ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const s = cppState(); s.drafts[id] = { code: ta.value, updated: Date.now() }; saved.textContent = saveState(s) ? 'Draft saved in this browser.' : 'Could not save: browser storage is full or blocked.'; }, 300); });
  ta.addEventListener('keydown', e => { if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); const a = ta.selectionStart; ta.setRangeText('    ', a, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } });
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
// A reset deletes a draft: ask in words on the page rather than a browser dialog (dialogs block automation and screen readers handle them poorly).
let resetArmed = 0;
function confirmReset() { if (Date.now() - resetArmed < 4000) { resetArmed = 0; return true; } resetArmed = Date.now(); const el = document.getElementById('cpp-saved'); if (el) el.textContent = 'Press "Start again" once more within 4 seconds to replace your draft with the starter.'; return false; }
