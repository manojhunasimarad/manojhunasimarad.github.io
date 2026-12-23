// The focus session on screen: full screen, the screen kept awake, a timer per stage, read-aloud,
// SQL that runs in the browser. All of it free: browser features only (Fullscreen, Screen Wake Lock,
// Web Speech, View Transitions, WebAssembly SQLite). Nothing is sent anywhere.

import * as Se from './session.mjs';
import * as Q from './sql-tasks.mjs';
import { MODES, textFor } from './learn.mjs';
import { esc as h } from './core.mjs';

let api = null, st = null, el = null, tickT = null, wake = null, db = null;
const $ = s => el.querySelector(s);
const mmss = s => { const a = Math.abs(Math.round(s)); return (s < 0 ? '+' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0'); };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ open and close */
export function open(a) {
  api = a;
  const last = api.read('session') || {};
  st = { screen: 'setup', goal: last.goal || 'sql', mins: last.mins || 10, full: last.full !== false, voice: !!last.voice, mode: api.mode() };
  el = document.getElementById('focus') || Object.assign(document.createElement('div'), { id: 'focus' });
  el.className = 'focus'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Focus session');
  document.body.append(el); document.body.classList.add('in-focus');
  el.onclick = onClick; el.onkeydown = onKey; el.onchange = onChange;
  draw(); setTimeout(() => { const b = $('[data-s="start"]'); if (b) b.focus(); }, 30);
}
function shut() {
  clearInterval(tickT); tickT = null;
  try { speechSynthesis.cancel(); } catch {}
  if (wake) { wake.release().catch(() => {}); wake = null; }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (db) { try { db.close(); } catch {} db = null; }
  el.remove(); document.body.classList.remove('in-focus'); st = null;
  api.done();
}

/* ------------------------------------------------------------------ the flow */
async function start() {
  api.write('session', { goal: st.goal, mins: st.mins, full: st.full, voice: st.voice });
  if (st.full && document.documentElement.requestFullscreen && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch {} }
  try { if ('wakeLock' in navigator) wake = await navigator.wakeLock.request('screen'); } catch {}
  const p = Se.pick({ goal: st.goal, mins: st.mins, srs: api.srs(), learned: api.learned(), solved: api.solved(), today: api.today(), seed: Date.now() % 997 });
  Object.assign(st, p, { screen: 'run', stage: 0, ri: 0, rec: p.recall.map(() => ({ picked: null, shown: false, typed: '' })), t0: Date.now(), stageT0: Date.now(), warned: {},
    sql: '', hint: 0, checks: 0, solvedNow: false, out: null, msg: '', showSol: false, breaks: '', breaksShown: false, explain: '', sayShown: false, explainOk: false, hard: '', next: '', canExplain: false });
  tickT = setInterval(tick, 1000);
  draw();
}
function go(stage) {
  st.stage = stage; st.stageT0 = Date.now();
  try { speechSynthesis.cancel(); } catch {}
  if (Se.STAGES[stage].id === 'practise' && st.task && !db) loadDb();
  swap(draw);
  el.scrollTop = 0;
  const f = $('.fs-body [data-autofocus]') || $('.fs-body button'); if (f) f.focus({ preventScroll: true });
}
const swap = fn => (document.startViewTransition && !still() ? document.startViewTransition(fn) : fn());
async function loadDb() {
  try { db = await Q.openDb(); if (st) { st.dbReady = true; if (Se.STAGES[st.stage].id === 'practise') draw(); } }
  catch (e) { if (st) { st.dbErr = 'SQLite could not load (' + (e.message || e) + '). Open LLM From Zero once while online.'; draw(); } }
}
function tick() {
  if (!st || st.screen !== 'run') return;
  const left = st.plan.stages[st.stage].secs - (Date.now() - st.stageT0) / 1000;
  const t = $('[data-clock]'); if (t) { t.textContent = mmss(left); t.classList.toggle('over', left < 0); }
  const tot = $('[data-total]'); if (tot) tot.textContent = mmss(st.plan.total - (Date.now() - st.t0) / 1000);
  const bar = $('.fs-stage.on i'); if (bar) bar.style.setProperty('--w', Math.min(100, 100 - (left / st.plan.stages[st.stage].secs) * 100) + '%');
  if (left <= 0 && !st.warned[st.stage]) {
    st.warned[st.stage] = true; api.chime(1); api.buzz([120, 80, 120]);
    const s = Se.STAGES[st.stage]; const n = $('.fs-timeup'); if (n) { n.hidden = false; n.textContent = s.id === 'close' ? 'Time. Finish the sentence and close the session.' : `Time for ${s.name} is up. Finish the thought, then move on: a time box keeps the session short enough to repeat every day.`; }
  }
}

/* ------------------------------------------------------------------ drawing */
function draw() {
  if (!st) return;
  el.innerHTML = st.screen === 'setup' ? setup() : st.screen === 'end' ? ended() : run();
}
function setup() {
  const goals = Se.GOALS.map(g => `<label class="fs-opt"><input type="radio" name="goal" value="${g.id}"${st.goal === g.id ? ' checked' : ''}><span><b>${h(g.name)}</b><small>${h(g.note)}</small></span></label>`).join('');
  const lens = Se.LENGTHS.map(m => `<label class="fs-len"><input type="radio" name="mins" value="${m}"${+st.mins === m ? ' checked' : ''}><span><b>${m}</b> min</span></label>`).join('');
  const p = Se.plan(st.mins);
  return `<div class="fs-setup"><button type="button" class="fs-x" data-s="quit" aria-label="Close">✕</button>
    <p class="fs-eyebrow">Focus session</p><h1>One loop. Any subject.</h1>
    <p class="fs-lede">Recall, learn, practise, explain, close. The same five steps work for SQL today, a research paper tomorrow, and anything after that. Learn the loop, not just the lesson.</p>
    <ol class="fs-loop">${p.stages.map((s, i) => `<li style="--i:${i}"><b>${i + 1} ${h(s.name)}</b><span>${mmss(s.secs)}</span><small>${h(s.why)}</small></li>`).join('')}</ol>
    <fieldset class="fs-goals"><legend>What are you preparing?</legend>${goals}</fieldset>
    <fieldset class="fs-lens"><legend>How long?</legend>${lens}<small>Short and daily beats long and rare. 5 minutes still counts.</small></fieldset>
    <div class="fs-row"><label class="fs-check"><input type="checkbox" name="full"${st.full ? ' checked' : ''}><span>Full screen, screen kept awake</span></label><label class="fs-check"><input type="checkbox" name="voice"${st.voice ? ' checked' : ''}><span>Read the lesson aloud</span></label></div>
    <button type="button" class="btn primary fs-go" data-s="start">Start ${st.mins}-minute session</button></div>`;
}
function head() {
  const pills = st.plan.stages.map((s, i) => `<li class="fs-stage${i === st.stage ? ' on' : i < st.stage ? ' done' : ''}"><span>${i + 1} ${h(s.name)}</span><i></i></li>`).join('');
  return `<header class="fs-head"><ol class="fs-stages">${pills}</ol><div class="fs-clocks"><span class="fs-clock" data-clock aria-label="Time left in this step">${mmss(st.plan.stages[st.stage].secs)}</span><span class="fs-total muted small"><span data-total>${mmss(st.plan.total)}</span> left</span><button type="button" class="fs-x" data-s="early" aria-label="End the session">✕</button></div></header>`;
}
function run() {
  const s = Se.STAGES[st.stage];
  const body = { recall, learn, practise, explain, close }[s.id]();
  return `${head()}<main class="fs-body" style="view-transition-name: fs-body"><p class="fs-why"><b>${h(s.name)}.</b> ${h(s.why)}</p><p class="fs-timeup" role="status" hidden></p>${body}</main>`;
}

function recall() {
  const it = st.recall[st.ri], k = it.concept, r = st.rec[st.ri];
  const opts = r.shown ? `<div class="fs-opts">${k.o.map((o, i) => `<button type="button" class="fs-opt-b${r.picked == null ? '' : i === k.a ? ' right' : i === r.picked ? ' wrong' : ''}" data-s="pick" data-i="${i}"${r.picked == null ? '' : ' disabled'}>${h(o)}</button>`).join('')}</div>` : '';
  const fb = r.picked == null ? '' : `<p class="fs-fb ${r.picked === k.a ? 'good' : 'bad'}" role="status"><b>${r.picked === k.a ? 'Right.' : 'Not this time.'}</b> ${h(k.why)}${it.kind === 'recall' ? ` <span class="muted">${r.picked === k.a ? 'It comes back later, further out each time it sticks.' : 'It comes back tomorrow.'}</span>` : ''}</p>`;
  const nextBtn = r.picked == null ? '' : st.ri < st.recall.length - 1 ? `<button type="button" class="btn primary" data-s="rnext">Next question</button>` : `<button type="button" class="btn primary" data-s="go" data-n="1">On to Learn</button>`;
  return `<section class="fs-card"><p class="fs-eyebrow">${it.kind === 'pretest' ? 'Pre-test: you have not learned this yet. Guess anyway; guessing first makes the lesson stick.' : `Question ${st.ri + 1} of ${st.recall.length} · from “${h(k.t)}”`}</p>
    <h2>${h(k.q)}</h2>
    ${r.shown ? '' : `<label class="fs-area"><span>Your answer, from memory (typing is optional, thinking is not)</span><textarea data-autofocus data-f="typed" rows="2">${h(r.typed)}</textarea></label><button type="button" class="btn primary" data-s="show">Show the choices</button>`}
    ${r.shown && r.typed ? `<p class="small muted">You wrote: ${h(r.typed)}</p>` : ''}${opts}${fb}<div class="fs-actions">${nextBtn}</div></section>`;
}
function learn() {
  const k = st.learn, mode = MODES.find(m => m.id === st.mode) || MODES[0];
  const deep = Se.deeper(k).map(d => `<a class="fs-deep d-${d.id}" href="${h(d.url)}" target="_blank" rel="noopener"><b>${h(d.name)}</b><span>${h(d.use)}</span><small>${h(d.when)} ↗</small></a>`).join('');
  return `<section class="fs-card"><p class="fs-eyebrow">${h(st.goal.name)} · today’s idea</p><h2>${h(k.t)}</h2>
    <div class="mode-seg" role="group" aria-label="Explanation style">${MODES.map(m => `<button type="button" data-s="mode" data-mode="${m.id}" aria-pressed="${m.id === mode.id}">${h(m.name)}</button>`).join('')}<button type="button" data-s="speak" aria-label="Read aloud">🔊 Read aloud</button></div>
    <p class="fs-text">${h(textFor(k, mode.id))}</p>
    <p class="fs-risk"><b>Why it matters:</b> ${h(k.risk)}</p>
    <h3 class="fs-sub">Go deeper with what you already pay for</h3><div class="fs-deeps">${deep}</div>
    <p class="small muted">In the session, read only the text above. The links are for after: one per day, picked by what you need, not all three.</p>
    <div class="fs-actions"><button type="button" class="btn primary" data-s="go" data-n="2" data-autofocus>Close the text, practise</button></div></section>`;
}
function practise() {
  const t = st.task, k = st.learn;
  if (!t) return `<section class="fs-card"><p class="fs-eyebrow">Practise · work it out</p><h2>If you got “${h(k.t)}” wrong in a real pipeline, what would break?</h2>
    <label class="fs-area"><span>Think of one concrete failure: wrong numbers, a crash, a slow job, a bad decision.</span><textarea data-autofocus data-f="breaks" rows="4">${h(st.breaks)}</textarea></label>
    ${st.breaksShown ? `<p class="fs-fb good"><b>What breaks:</b> ${h(k.risk)}</p><p class="small"><b>Quick check:</b> ${h(k.q)}</p>` : '<button type="button" class="btn" data-s="breaks">Compare with the notes</button>'}
    <div class="fs-actions"><button type="button" class="btn primary" data-s="go" data-n="3">On to Explain</button></div></section>`;
  const tables = Q.TABLES.map(([n, c]) => `<li><b>${n}</b>(${c})</li>`).join('');
  const out = st.out ? (st.out.err ? `<p class="fs-fb bad">${h(st.out.err)}</p>` : `<div class="fs-table"><table><thead><tr>${st.out.cols.map(c => `<th>${h(c)}</th>`).join('')}</tr></thead><tbody>${st.out.rows.slice(0, 30).map(r => `<tr>${r.map(v => `<td>${v == null ? '<i>NULL</i>' : h(v)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="small muted">${st.out.rows.length} row${st.out.rows.length === 1 ? '' : 's'}</p></div>`) : '';
  const hints = t.hints.slice(0, st.hint).map((x, i) => `<li>${h(x)}</li>`).join('');
  return `<section class="fs-card"><p class="fs-eyebrow">Practise · SQL, running in your browser</p><h2>${h(t.title)}</h2><p class="fs-ask">${h(t.ask)}</p>
    <details class="fs-schema" open><summary>Tables</summary><ul>${tables}</ul></details>
    ${st.dbErr ? `<p class="fs-fb bad">${h(st.dbErr)}</p>` : st.dbReady ? '' : '<p class="small muted">Loading SQLite…</p>'}
    <label class="fs-area"><span>Your query <small class="muted">Ctrl + Enter runs it</small></span><textarea class="fs-sql" data-f="sql" data-autofocus rows="7" spellcheck="false" autocapitalize="off" placeholder="SELECT …">${h(st.sql)}</textarea></label>
    <div class="fs-actions left"><button type="button" class="btn" data-s="run"${st.dbReady ? '' : ' disabled'}>Run</button><button type="button" class="btn primary" data-s="check"${st.dbReady ? '' : ' disabled'}>Check</button><button type="button" class="btn ghost" data-s="hint"${st.hint >= t.hints.length ? ' disabled' : ''}>Hint ${st.hint}/${t.hints.length}</button>${st.checks >= 2 && !st.solvedNow ? '<button type="button" class="btn ghost" data-s="sol">Show a solution</button>' : ''}</div>
    ${hints ? `<ol class="fs-hints">${hints}</ol>` : ''}
    ${st.msg ? `<p class="fs-fb ${st.solvedNow ? 'good' : 'bad'}" role="status">${st.msg}</p>` : ''}
    ${st.showSol ? `<pre class="fs-sol">${h(t.sql)}</pre><p class="small"><b>Now close it and type it yourself.</b> Reading a solution feels like knowing; typing it from memory is knowing.</p>` : ''}
    ${out}
    <div class="fs-actions"><button type="button" class="btn ${st.solvedNow ? 'primary' : 'ghost'}" data-s="go" data-n="3">On to Explain</button></div></section>`;
}
function explain() {
  const k = st.learn;
  return `<section class="fs-card"><p class="fs-eyebrow">Explain · the Feynman step</p><h2>Explain “${h(k.t)}” to a friend who does not code.</h2>
    <label class="fs-area"><span>Two or three sentences, no jargon. If you get stuck, that is the gap to revisit.</span><textarea data-autofocus data-f="explain" rows="4">${h(st.explain)}</textarea></label>
    ${st.sayShown ? `<p class="fs-fb good"><b>How you would say it in an interview:</b> ${h(k.say)}</p><label class="fs-check"><input type="checkbox" data-f="explainOk"${st.explainOk ? ' checked' : ''}><span>Mine covers the same key point</span></label>` : '<button type="button" class="btn" data-s="say">Compare with the interview line</button>'}
    <div class="fs-actions"><button type="button" class="btn primary" data-s="go" data-n="4">Close the session</button></div></section>`;
}
function close() {
  const k = st.learn, ok = st.rec.filter((r, i) => st.recall[i].kind === 'recall' && r.picked === st.recall[i].concept.a).length, nRec = st.recall.filter(r => r.kind === 'recall').length;
  const back = st.canExplain ? Se.schedule(api.srs().get(k.id), true, api.today()).due : Se.schedule(null, false, api.today()).due;
  return `<section class="fs-card"><p class="fs-eyebrow">Close · end on purpose</p><h2>What you did</h2>
    <ul class="fs-done"><li><b>Recall</b> ${nRec ? `${ok} of ${nRec} right` : 'pre-test done'}</li><li><b>Learned</b> ${h(k.t)}</li><li><b>Practised</b> ${st.task ? (st.solvedNow ? h(st.task.title) + ', solved' : h(st.task.title) + ', not yet') : 'what breaks'}</li><li><b>Explained</b> ${st.explain.trim() ? 'in your own words' : 'skipped'}</li></ul>
    <label class="fs-area"><span>What was hardest today? (one line)</span><input data-f="hard" value="${h(st.hard)}" maxlength="140" data-autofocus></label>
    <label class="fs-area"><span>First step next time (one line, so starting is easy)</span><input data-f="next" value="${h(st.next)}" maxlength="140"></label>
    <label class="fs-check"><input type="checkbox" data-f="canExplain"${st.canExplain ? ' checked' : ''}><span>I can explain “${h(k.t)}” without looking</span></label>
    <p class="fs-sched">“${h(k.t)}” comes back for recall on <b>${h(back)}</b>. Each time you get it right, the gap grows: 1, 3, 7, 14, 30 days.</p>
    <div class="fs-actions"><button type="button" class="btn primary" data-s="finish">Finish and save</button></div></section>`;
}
function ended() {
  return `<div class="fs-setup fs-end"><p class="fs-eyebrow">Session saved</p><h1>Done. That is the whole loop.</h1><p class="fs-lede">${h(st.line)}</p>
    <ol class="fs-loop small">${Se.STAGES.map((s, i) => `<li style="--i:${i}"><b>${i + 1} ${h(s.name)}</b></li>`).join('')}</ol>
    <p>Use the same five steps on anything: a paper, a framework, a new job. Tomorrow’s session starts with what is due.</p>
    <button type="button" class="btn primary fs-go" data-s="quit" data-autofocus>Back to Dinachari</button></div>`;
}

/* ------------------------------------------------------------------ input */
function onChange(e) {
  const t = e.target;
  if (st.screen === 'setup') {
    if (t.name === 'goal') st.goal = t.value; else if (t.name === 'mins') { st.mins = +t.value; draw(); $(`input[name="mins"][value="${st.mins}"]`).focus(); }
    else if (t.name === 'full') st.full = t.checked; else if (t.name === 'voice') st.voice = t.checked;
    return;
  }
  const f = t.dataset.f; if (!f) return;
  if (f === 'typed') st.rec[st.ri].typed = t.value; else if (t.type === 'checkbox') st[f] = t.checked; else st[f] = t.value;
}
function keep() { el.querySelectorAll('[data-f]').forEach(t => { const f = t.dataset.f; if (f === 'typed') st.rec[st.ri].typed = t.value; else if (t.type === 'checkbox') st[f] = t.checked; else st[f] = t.value; }); }
function speak(text) {
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-IN'; u.rate = 1.05; speechSynthesis.speak(u); } catch { api.toast('Read-aloud is not available in this browser.'); }
}
function sqlRun() {
  keep();
  try { st.out = Q.run(db, st.sql); return st.out; }
  catch (e) { st.out = { err: String(e.message || e).replace(/^SQLITE_\w+: sqlite3 result code \d+: /, '') }; return null; }
}
function onClick(e) {
  const b = e.target.closest('[data-s]'); if (!b || b.disabled) return;
  const a = b.dataset.s;
  if (st && st.screen === 'run') keep();
  if (a === 'quit') return shut();
  if (a === 'start') return start();
  if (a === 'early') { if (Se.STAGES[st.stage].id === 'close') return finish(); return go(4); }
  if (a === 'go') { go(+b.dataset.n); if (+b.dataset.n === 1 && st.voice) speak(textFor(st.learn, st.mode)); return; }
  const r = st.rec && st.rec[st.ri];
  if (a === 'show') { r.shown = true; draw(); const o = $('.fs-opt-b'); if (o) o.focus(); return; }
  if (a === 'pick') {
    const it = st.recall[st.ri]; r.picked = +b.dataset.i; const ok = r.picked === it.concept.a;
    if (it.kind === 'recall') api.setSrs(it.concept.id, Se.schedule(api.srs().get(it.concept.id), ok, api.today()));
    api.buzz(ok ? 20 : [10, 40, 10]); draw(); const n = $('.fs-actions .btn'); if (n) n.focus(); return;
  }
  if (a === 'rnext') { st.ri++; draw(); const t = $('textarea'); if (t) t.focus(); return; }
  if (a === 'mode') { st.mode = b.dataset.mode; api.setMode(st.mode); draw(); if (st.voice) speak(textFor(st.learn, st.mode)); return; }
  if (a === 'speak') return speak(textFor(st.learn, st.mode));
  if (a === 'breaks') { st.breaksShown = true; return draw(); }
  if (a === 'say') { st.sayShown = true; return draw(); }
  if (a === 'hint') { st.hint = Math.min(st.hint + 1, st.task.hints.length); return draw(); }
  if (a === 'sol') { st.showSol = true; st.sql = ''; return draw(); }
  if (a === 'run') { sqlRun(); st.msg = ''; return draw(); }
  if (a === 'check') {
    const got = sqlRun(); st.checks++;
    if (got) {
      const c = Q.compare(got, Q.run(db, st.task.sql), !!st.task.ordered);
      st.solvedNow = c.ok;
      st.msg = c.ok ? `<b>Correct.</b> ${st.showSol ? 'Typed from memory after seeing it: that counts.' : st.hint ? `With ${st.hint} hint${st.hint > 1 ? 's' : ''}.` : 'No hints. That is the real thing.'}` : `<b>Not yet.</b> ${h(c.why)}`;
      if (c.ok) { api.setSolved(st.task.id); api.buzz(30); }
    } else st.msg = '<b>Not yet.</b> The query did not run; read the error below.';
    return draw();
  }
  if (a === 'finish') return finish();
}
function onKey(e) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('.fs-sql')) { e.preventDefault(); onClick({ target: $('[data-s="run"]') }); setTimeout(() => { const t = $('.fs-sql'); if (t) { t.focus(); t.selectionStart = t.selectionEnd = t.value.length; } }, 0); }
  if (e.key === 'Escape' && st && st.screen === 'setup') shut();
}
function finish() {
  keep();
  const k = st.learn, today = api.today();
  if (st.canExplain) api.setLearned(k.id);
  const prev = api.srs().get(k.id);
  api.setSrs(k.id, st.canExplain ? Se.schedule(prev, true, today) : Se.schedule(null, false, today));
  const rec = { at: Date.now(), goal: st.goal.id, mins: st.plan.total / 60, concept: k.id, title: k.t,
    recall: st.rec.filter((_, i) => st.recall[i].kind === 'recall').map((r, i) => r.picked === st.recall.filter(x => x.kind === 'recall')[i].concept.a),
    practice: st.task ? (st.solvedNow ? 'solved ' : 'tried ') + st.task.title : '', explain: st.explain.slice(0, 1000), hard: st.hard.slice(0, 140), nextStep: st.next.slice(0, 140),
    usedMin: Math.round((Date.now() - st.t0) / 60000) };
  api.saveSession(rec);
  clearInterval(tickT); tickT = null;
  if (wake) { wake.release().catch(() => {}); wake = null; }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  st.screen = 'end'; st.line = Se.summary(rec) + ` · ${rec.usedMin} min used.`;
  api.chime(2); swap(draw);
}
