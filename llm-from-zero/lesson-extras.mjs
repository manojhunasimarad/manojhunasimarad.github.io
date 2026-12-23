// The parts a revised lesson adds around its text: what you will be able to do and why it matters, one
// "Check yourself" task (hints before the answer), and an optional, closed-by-default "another explanation"
// section with at most two reviewed resources. Content: content/lesson-guide.json and content/resources.json.
// Opening a resource records nothing: it is never progress.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LANG = { python: 'Python', cpp: 'C++' };

let cache = null, loading = null;
export function loadExtras() {
  if (cache) return Promise.resolve(cache);
  if (!loading) loading = Promise.all(['content/lesson-guide.json', 'content/resources.json'].map(p => fetch(p).then(r => { if (!r.ok) throw Error('Could not load ' + p); return r.json(); })))
    .then(([guide, resources]) => (cache = { guide, resources })).catch(e => { loading = null; throw e; });
  return loading;
}

/** Reviewed resources for a lesson and the learner's language: selected only, at most two. */
export function resourcesFor(resources, lessonId, lang) {
  return (resources?.resources || []).filter(r => r.status === 'selected' && (r.lessons || []).includes(lessonId) && (r.forLang === 'any' || r.forLang === lang)).slice(0, 2);
}

export function frameHTML(g, { showOutcome = true } = {}) {
  if (!g) return '';
  return `<div class="ls-frame">${showOutcome ? `<p><b>You will be able to:</b> ${esc(g.outcome)}</p>` : ''}<details class="ls-why"><summary>Why it matters</summary><p>${esc(g.why)}</p></details></div>`;
}

export function checkHTML(g, lang) {
  if (!g?.check) return '';
  const t = g.check[lang] || g.check.python, l = g.check[lang] ? lang : 'python';
  if (!t) return '';
  const kind = { debug: 'Find the bug', 'dry-run': 'Dry-run it', predict: 'Predict, then check' }[g.check.kind] || 'Check yourself';
  return `<section class="ls-check" aria-labelledby="ls-check-h"><h2 id="ls-check-h">Check yourself: ${esc(kind.toLowerCase())}</h2>
    ${lang === 'cpp' && l !== 'cpp' ? '<p class="small muted">This check is in Python: the idea is the same in C++.</p>' : ''}
    <p>${esc(t.question)}</p><pre data-lang="${l}"><code>${esc(t.code)}</code></pre>
    <p class="small muted">Answer in your head or on paper first. The hints come one at a time.</p>
    <ol class="hint-list">${t.hints.map(h => `<li hidden>${esc(h)}</li>`).join('')}</ol>
    <p class="actions"><button type="button" data-check-hint>Show a hint</button></p>
    <details class="ls-answer"><summary>Show the answer</summary><figure class="out"><figcaption>Output</figcaption><pre data-lang="output">${esc(t.output)}</pre></figure><p>${esc(t.answer)}</p></details>
  </section>`;
}

export function resourcesHTML(list, lang, { online = true } = {}) {
  if (!list.length) return '';
  const item = (r, i) => {
    const codeLang = r.code || 'None';
    const mismatch = lang === 'cpp' && /python/i.test(codeLang) ? ' (not C++: the idea carries over, the code does not)' : '';
    return `<li class="res"><p class="res-k">${i === 0 ? 'Recommended' : 'Alternative'} · ${esc(r.kind)}</p>
      <p><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}<span class="visually-hidden"> (opens in a new tab)</span></a> <span class="muted">· ${esc(r.creator)}</span></p>
      <p>${esc(r.why)}</p>
      <ul class="res-facts">${r.segment ? `<li>Start at ${esc(r.segment.start)} and keep going through the chapter that starts at ${esc(r.segment.last)}: ${esc(r.segment.what)}${r.duration ? '. The whole video is ' + esc(r.duration.replace(/ \(whole video\)/, '')) : ''}</li>` : ''}
        <li>Before it: ${esc(r.prerequisites)}</li><li>Spoken: ${esc(r.spoken)} · Code: ${esc(codeLang)}${esc(mismatch)}</li></ul></li>`;
  };
  return `<details class="ls-explore"><summary>Another explanation (optional)</summary>
    <p class="small muted">${online ? 'Opens in a new tab and needs the internet.' : 'You are offline: these links need the internet. The lesson above works offline.'} This page, your drafts and your progress stay as they are; opening a resource is not counted as progress.</p>
    <ul class="res-list">${list.map(item).join('')}</ul></details>`;
}

export function bindCheck(root) {
  const btn = root.querySelector('[data-check-hint]'); if (!btn) return;
  btn.onclick = () => {
    const next = root.querySelector('.ls-check .hint-list li[hidden]');
    if (next) { next.hidden = false; next.tabIndex = -1; next.focus(); }
    if (!root.querySelector('.ls-check .hint-list li[hidden]')) { btn.hidden = true; }
    else btn.textContent = 'Show another hint';
  };
}
