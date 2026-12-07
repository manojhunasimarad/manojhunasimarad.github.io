// Research log: a record of every guided research session, kept as data in day/research-log.json and drawn here.
// A new session is a new object in that file; nothing here changes. The page shows, newest day first, each
// session's phases and steps (what you did, the feedback, the corrections), terms learned, claims (verified or
// not), sources, notes, the learning-style profile, parked questions, the daily habit and the open next step.
// Read only: nothing is written to day.v1.

import { esc as h } from './core.mjs';

export const SRC = '/day/research-log.json';
export const ROLES = ['anchor', 'backup', 'to read', 'guide', 'tool'];
export const KINDS = ['strength', 'pattern', 'watch'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

let cache = null, loading = null;
export const loaded = () => cache;
export function load(fetchFn = globalThis.fetch) {
  if (cache) return Promise.resolve(cache);
  if (!loading) loading = fetchFn(SRC).then(r => { if (!r.ok) throw new Error(SRC + ' ' + r.status); return r.json(); })
    .then(d => (cache = d))
    .catch(e => { loading = null; throw e; });
  return loading;
}

/* ------------------------------------------------------------------ the rules */
const list = v => (v == null ? [] : Array.isArray(v) ? v : [v]).filter(s => String(s).trim());
const str = v => typeof v === 'string' && v.trim().length > 0;

/** Problems with the data file, as readable lines; [] when it is fine. The tests run this on the real file. */
export function check(d) {
  const out = [];
  if (!d || !Array.isArray(d.sessions)) return ['"sessions" must be a list'];
  const ids = new Set();
  d.sessions.forEach((s, i) => {
    const at = `session ${i + 1}${s && s.id ? ` (${s.id})` : ''}`;
    if (!s || typeof s !== 'object') { out.push(`${at}: not an object`); return; }
    if (!str(s.id)) out.push(`${at}: needs an "id"`); else if (ids.has(s.id)) out.push(`${at}: the id is used twice`); else ids.add(s.id);
    if (!YMD.test(s.date || '')) out.push(`${at}: "date" must be YYYY-MM-DD`);
    if (!str(s.topic)) out.push(`${at}: needs a "topic"`);
    if (!Array.isArray(s.phases)) out.push(`${at}: "phases" must be a list`);
    (s.phases || []).forEach((p, j) => {
      if (!str(p.name)) out.push(`${at}, phase ${j + 1}: needs a "name"`);
      if (!Array.isArray(p.steps)) out.push(`${at}, phase ${j + 1}: "steps" must be a list`);
      (p.steps || []).forEach((st, k) => { if (!str(st.title)) out.push(`${at}, phase ${j + 1}, step ${k + 1}: needs a "title"`); });
    });
    (s.terms || []).forEach((t, j) => { if (!str(t.term)) out.push(`${at}, term ${j + 1}: needs a "term"`); });
    (s.claims || []).forEach((c, j) => {
      if (!str(c.text)) out.push(`${at}, claim ${j + 1}: needs a "text"`);
      if (!['verified', 'unverified'].includes(c.status)) out.push(`${at}, claim ${j + 1}: "status" must be verified or unverified`);
    });
    (s.sources || []).forEach((r, j) => {
      if (!str(r.title)) out.push(`${at}, source ${j + 1}: needs a "title"`);
      if (r.role && !ROLES.includes(r.role)) out.push(`${at}, source ${j + 1}: "role" must be one of ${ROLES.join(', ')}`);
      if (r.url && !/^https:\/\//.test(r.url)) out.push(`${at}, source ${j + 1}: "url" must start with https://`);
    });
    (s.habits || []).forEach((r, j) => { if (r.url && !/^https:\/\//.test(r.url)) out.push(`${at}, habit ${j + 1}: "url" must start with https://`); });
    ((s.profile && s.profile.items) || []).forEach((r, j) => { if (r.kind && !KINDS.includes(r.kind)) out.push(`${at}, profile ${j + 1}: "kind" must be one of ${KINDS.join(', ')}`); });
  });
  return out;
}

/** Sessions newest first (by date, then session number), grouped by day. */
export function byDay(d) {
  const ss = [...((d && d.sessions) || [])].sort((a, b) => (a.date === b.date ? (b.n || 0) - (a.n || 0) : a.date < b.date ? 1 : -1));
  const days = [];
  for (const s of ss) { const last = days[days.length - 1]; if (last && last.date === s.date) last.sessions.push(s); else days.push({ date: s.date, sessions: [s] }); }
  return days;
}
export function counts(s) {
  const steps = (s.phases || []).flatMap(p => p.steps || []);
  return {
    steps: steps.length,
    corrections: steps.filter(st => str(st.correction)).length,
    terms: (s.terms || []).length,
    sources: (s.sources || []).filter(r => r.role !== 'tool').length,
    unverified: (s.claims || []).filter(c => c.status === 'unverified').length,
    verified: (s.claims || []).filter(c => c.status === 'verified').length
  };
}
const sum = (ss, k) => ss.reduce((n, s) => n + counts(s)[k], 0);

/* ------------------------------------------------------------------ the screen */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function longDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number), dt = new Date(y, m - 1, d);
  return `${DAYS[dt.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const bullets = (v, cls = 'rl-list') => { const xs = list(v); return xs.length > 1 ? `<ul class="${cls}">${xs.map(t => `<li>${h(t)}</li>`).join('')}</ul>` : xs.length ? `<p>${h(xs[0])}</p>` : ''; };
const ext = (url, text) => `<a href="${h(url)}" target="_blank" rel="noopener">${text}</a>`;
const fold = (key, title, count, body, open = false) => body ? `<details class="rl-fold" data-key="${h(key)}"${open ? ' open' : ''}><summary><b>${title}</b>${count !== '' ? `<span class="count">${count}</span>` : ''}</summary>${body}</details>` : '';

export function view(x) {
  const d = x.rlog;
  const head = `<h1 class="page-h">Research log</h1>`;
  if (!d) {
    return `<div class="page rlog">${head}<section class="block"><p>${x.rlogErr ? `Could not open the log (${h(x.rlogErr)}). It needs one visit while online, then it works offline.` : 'Opening the log…'}</p>
      ${x.rlogErr ? '<div class="row-actions"><button type="button" class="btn" data-act="rlog-retry">Try again</button></div>' : ''}</section></div>`;
  }
  const days = byDay(d), all = days.flatMap(g => g.sessions), latest = all[0];
  if (!latest) return `<div class="page rlog">${head}<section class="block"><p class="muted">No sessions yet. Add one to day/research-log.json.</p></section></div>`;
  const nx = list(latest.next);
  const top = `<section class="block rl-now-block"><header class="block-h"><h2>Where you are</h2><button type="button" class="btn small" data-act="tab" data-tab="research">Research desk</button></header>
      <p class="small muted">Last session: ${h(longDate(latest.date))}, session ${h(latest.n || 1)}. ${h(latest.topic)}</p>
      ${nx.length ? `<div class="r-now rl-next"><b>Next step</b>${bullets(nx, 'rl-list')}</div>` : ''}
      <ul class="rl-stats">
        <li><b>${all.length}</b><span>${all.length === 1 ? 'session' : 'sessions'}</span></li>
        <li><b>${sum(all, 'steps')}</b><span>steps</span></li>
        <li><b>${sum(all, 'corrections')}</b><span>corrections</span></li>
        <li><b>${sum(all, 'terms')}</b><span>terms</span></li>
        <li><b>${sum(all, 'sources')}</b><span>sources</span></li>
        <li><b>${sum(all, 'unverified')}</b><span>claims to check</span></li>
      </ul></section>`;
  const body = days.map((g, gi) => `<section class="rl-day" aria-labelledby="rl-d-${h(g.date)}">
      <header class="rl-day-h"><h2 id="rl-d-${h(g.date)}">${h(longDate(g.date))}</h2><span class="small muted">${plural(g.sessions.length, 'session')} · ${plural(sum(g.sessions, 'steps'), 'step')} · ${plural(sum(g.sessions, 'corrections'), 'correction')} · ${plural(sum(g.sessions, 'terms'), 'term')}</span></header>
      ${g.sessions.map((s, si) => session(s, gi === 0 && si === 0)).join('')}</section>`).join('');
  return `<div class="page rlog">${head}
    <p class="rl-lede">Every guided research session, step by step: what you did, what was corrected, what you learned, and what comes next. One record per session, newest first.</p>
    ${top}${body}</div>`;
}

function session(s, isLatest) {
  const c = counts(s), key = 'rl:' + s.id;
  const phases = (s.phases || []).map((p, i) => fold(`${key}:p${i}`, h(p.name), plural((p.steps || []).length, 'step'),
    `${p.note ? `<p class="small muted">${h(p.note)}</p>` : ''}<ol class="rl-steps">${(p.steps || []).map(step).join('')}</ol>${p.result ? `<p class="rl-result"><b>Result:</b> ${h(p.result)}</p>` : ''}`, isLatest && i === 0)).join('');
  const terms = (s.terms || []).length ? `<dl class="rl-terms">${s.terms.map(t => `<div><dt>${h(t.term)}</dt>${t.meaning ? `<dd>${h(t.meaning)}</dd>` : ''}</div>`).join('')}</dl>` : '';
  const claimRows = st => (s.claims || []).filter(cl => cl.status === st).map(cl => `<li><span class="tag ${st === 'verified' ? 'good' : 'warn'}">${st === 'verified' ? 'Verified' : 'Unverified'}</span> ${h(cl.text)}${cl.from || cl.check ? `<span class="small muted rl-sub">${h([cl.from, cl.check].filter(Boolean).join(' · '))}</span>` : ''}</li>`).join('');
  const claims = (s.claims || []).length ? `${c.unverified ? `<h4 class="sub-h">To check</h4><ul class="rl-claims">${claimRows('unverified')}</ul>` : ''}${c.verified ? `<h4 class="sub-h">Checked</h4><ul class="rl-claims">${claimRows('verified')}</ul>` : ''}` : '';
  const sources = (s.sources || []).length ? `<ul class="rl-sources">${s.sources.map(source).join('')}</ul>` : '';
  const notes = (s.notes || []).map(n => `<h4 class="sub-h">${h(n.title)}</h4>${bullets(n.items)}`).join('');
  const pr = s.profile, profile = pr && (pr.items || []).length ? `${pr.status ? `<p class="small muted">${h(pr.status)}</p>` : ''}<ol class="rl-profile">${pr.items.map(it => `<li>${h(it.text)}${it.kind && it.kind !== 'pattern' ? ` <span class="tag ${it.kind === 'strength' ? 'good' : 'warn'}">${it.kind === 'strength' ? 'strength' : 'watch'}</span>` : ''}</li>`).join('')}</ol>${pr.check ? `<p class="small">${h(pr.check)}</p>` : ''}` : '';
  const parked = list(s.parked).length ? bullets(s.parked) : '';
  const habits = (s.habits || []).map(hb => `<p class="small">${h(hb.text)}${hb.url ? ` ${ext(hb.url, 'Open')}` : ''}</p>`).join('');
  const nx = list(s.next);
  return `<article class="block rl-session" id="rl-${h(s.id)}">
    <header class="rl-session-h"><div><p class="rl-eyebrow">Session ${h(s.n || 1)}${s.with ? ` · with ${h(s.with)}` : ''}</p><h3>${h(s.topic)}</h3>
      ${s.source || s.mode ? `<p class="small muted">${h([s.source, s.mode].filter(Boolean).join('. '))}</p>` : ''}</div></header>
    ${nx.length ? `<div class="r-now rl-next"><b>Next step${nx.length > 1 ? 's' : ''}</b>${bullets(nx)}</div>` : ''}
    ${phases}
    ${fold(key + ':terms', 'Terms learned', c.terms, terms)}
    ${fold(key + ':claims', 'Claims', `${c.verified} verified · ${c.unverified} unverified`, claims)}
    ${fold(key + ':sources', 'Sources', (s.sources || []).length, sources)}
    ${fold(key + ':notes', 'Notes', (s.notes || []).length, notes)}
    ${fold(key + ':profile', 'Learning-style profile', (pr && pr.items || []).length, profile)}
    ${fold(key + ':parked', 'Parked questions', list(s.parked).length, parked)}
    ${fold(key + ':habit', 'Daily habit', '', habits)}
  </article>`;
}

function step(st) {
  const terms = list(st.terms);
  return `<li class="rl-step"><span class="r-num">${h(st.n ?? '•')}</span><div>
    <b class="rl-step-t">${h(st.title)}</b>
    ${list(st.did).length ? `<div class="rl-part"><span class="rl-label">What I did</span>${bullets(st.did)}</div>` : ''}
    ${list(st.feedback).length ? `<div class="rl-part"><span class="rl-label">Feedback</span>${bullets(st.feedback)}</div>` : ''}
    ${str(st.correction) ? `<div class="rl-part rl-fix"><span class="rl-label">Correction</span><p>${h(st.correction)}</p></div>` : ''}
    ${terms.length ? `<p class="rl-chips">${terms.map(t => `<span class="chip">${h(t)}</span>`).join('')}</p>` : ''}
  </div></li>`;
}

function source(r) {
  const meta = [r.authors, r.year, r.venue, r.id].filter(Boolean).join(' · ');
  return `<li><span class="tag">${h(r.role || 'source')}</span> <b>${r.url ? ext(r.url, h(r.title)) : h(r.title)}</b>
    ${meta ? `<span class="small muted rl-sub">${h(meta)}</span>` : ''}${r.cited ? `<span class="small rl-sub">${h(r.cited)}</span>` : ''}${r.note ? `<span class="small rl-sub">${h(r.note)}</span>` : ''}</li>`;
}
