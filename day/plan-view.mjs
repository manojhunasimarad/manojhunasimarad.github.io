// Dinachari: the screens for the day plan, the three goals, food and supplies, body care, rides and phone use.
// Markup only; app.mjs gathers x and handles every data-act and data-form.

import * as C from './core.mjs';
import { TRACKS, A2Z_STEPS, A2Z_TOTAL, JOB_WEEKLY, INTENSITY } from './goals.mjs';
import { GRADES } from './revise.mjs';
import { advice } from './commute.mjs';
import { BODY } from './care.mjs';
import { href } from './sources.mjs';

const h = C.esc;
const { fromMin, fmtDur, fmtDate } = C;
const attrs = o => Object.entries(o || {}).map(([k, v]) => v == null || v === false ? '' : ` data-${k}="${h(v)}"`).join('');
const btn = (label, act, data = {}, cls = 'btn') => `<button type="button" class="${cls}" data-act="${act}"${attrs(data)}>${label}</button>`;
const block = (kind, title, body, extra = '', id = '') => `<section class="block${kind ? ' b-' + kind : ''}"${id ? ` id="${id}"` : ''}><header class="block-h"><h2>${title}</h2>${extra}</header>${body}</section>`;
const sheet = (title, body, actions) => `<header class="sheet-h"><h2>${title}</h2><button class="icon-btn" value="cancel" formnovalidate aria-label="Close">✕</button></header><div class="sheet-body">${body}</div><footer class="sheet-f">${actions}</footer>`;
const save = (form, label = 'Save') => `<button class="btn primary" value="save" data-form="${form}">${label}</button>`;
const go = (label, to, cls = 'btn') => `<a class="${cls}" href="${h(href(to))}" data-app="${h(to)}">${label}</a>`;
const KIND_ICON = { study: '📘', move: '🏃', care: '🚿', meal: '🍽️', leave: '🎒', ride: '🛵', work: '💼', fresh: '💧', cook: '🍳', clean: '🧹', free: '🎉', review: '📝', read: '📖', order: '🛒' };
const dur = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`;
const dayName = d => C.DAY_NAMES[C.weekday(d)];

/* ================================================================== Today: the plan */
export function planCard(x) {
  const p = x.plan;
  if (!p || !x.planOn) return '';
  const m = x.minute, live = p.blocks.filter(b => b.mins > 0 || b.skipped);
  const nextId = (live.find(b => !b.skipped && b.start > m) || {}).id;
  const lateNote = x.lateToday ? `<p class="note">${h(x.lateToday)}</p>` : '';
  const row = b => {
    const past = !b.skipped && b.end <= m, now = !b.skipped && b.start <= m && m < b.end;
    const canSkip = !b.fixedTime && ['study', 'move', 'clean', 'read', 'free', 'cook', 'order'].includes(b.kind) && !past;
    const study = b.kind === 'study';
    const act = study && !past && !b.skipped ? (x.native ? btn(now ? 'Start: phone face down' : 'Start', 'focus-start', { id: b.id }, now ? 'btn primary small' : 'btn small')
      : btn('Done', 'focus-log', { id: b.id }, 'btn small'))
      : (b.id === 'batch' || b.id === 'cook-am') && !past && !b.skipped ? go('🎙 Cook with me', 'kitchen:cookalong', now ? 'btn primary small' : 'btn small') : '';
    const steps = b.steps && b.steps.length ? `<details class="clean-how"><summary>How</summary><ol>${b.steps.map(s => `<li>${h(s)}</li>`).join('')}</ol>${x.native ? btn('Guide me, step by step', 'plan-guide', { id: b.id }, 'btn ghost small') : ''}</details>` : '';
    return `<li class="pb pb-${b.kind}${past ? ' past' : ''}${now ? ' now' : ''}${b.skipped ? ' skipped' : ''}">
      <span class="pb-time">${b.skipped ? '—' : fromMin(b.start)}</span>
      <span class="pb-main"><b>${KIND_ICON[b.kind] || '•'} ${h(b.title)}</b> <span class="muted small">${b.skipped ? 'skipped' : dur(b.mins)}${b.catchUp ? ` · includes ${b.catchUp} min catch-up` : ''}${b.carried ? ` · ${b.carried} min moved from the morning` : ''}</span>
      ${b.note && (now || b.id === nextId) ? `<span class="small muted">${h(b.note)}</span>` : ''}${steps}</span>
      <span class="pb-act">${act}${canSkip || b.skipped ? btn(b.skipped ? 'Undo' : 'Skip', 'plan-skip', { id: b.id }, 'linkish small') : ''}</span></li>`;
  };
  const owe = x.ledger.owe;
  const studyLine = p.kind === 'rest' ? 'A day off: no study owed, streaks safe.'
    : `Study today: ${dur(p.studyTotal)} (${Object.entries(p.studyMins).map(([t, v]) => `${TRACKS[t].short} ${v}`).join(', ')}).${owe >= 15 ? ` This week you owe ${dur(owe)}: Saturday’s first block takes up to an hour of it.` : ''}`;
  const home = p.kind === 'office' && !x.homeLogged && m >= C.toMin(x.st.routine.workStart) + 60 ? btn('I’m home', 'plan-home', {}, 'btn small') : '';
  const actions = p.kind === 'rest' ? btn('Back to the plan', 'plan-off-undo', {}, 'btn small')
    : `${btn('Running late', 'plan-late', {}, 'btn small')}${home}${btn('Day off', 'plan-off', {}, 'btn ghost small')}`;
  const ramp = x.rampUntil ? `<p class="small muted">Week one runs Steady, to build the habit before the hours; Push starts ${h(fmtDate(x.rampUntil))}.</p>` : '';
  return `${doubtCards(x)}<section class="block b-plan" id="plan"><header class="block-h"><h2>Your day</h2><span class="count">${h(p.kind === 'office' ? 'Office' : p.kind === 'home' ? 'Home' : p.kind === 'rest' ? 'Day off' : 'Weekend')}</span></header>
    ${lateNote}<p class="small">${h(studyLine)}</p>${ramp}
    <ol class="plan-list">${live.map(row).join('')}</ol>
    <div class="row-actions wrap">${actions}</div></section>`;
}

/* the plan asks when your days disagree with it */
function doubtCards(x) {
  const q = (x.doubts || [])[0];
  if (!q) return '';
  return `<section class="block b-ask" id="ask"><header class="block-h"><h2>${h(q.title)}</h2><span class="count">A question</span></header>
    <p>${h(q.text)}</p><div class="row-actions wrap">${q.options.map((o, i) => btn(h(o.label), 'doubt', { id: q.id, i }, i === 0 ? 'btn primary small' : 'btn small')).join('')}</div></section>`;
}

/* ================================================================== goals */
export function goalsCard(x, full = false) {
  const g = x.goals, a = g.a2z, dueN = g.revise.length;
  const dsa = `<div class="goal"><p class="kv"><span><b>DSA</b> A2Z</span><span class="bar"><i style="--w:${a.pct}%"></i></span><b>${a.solved}/${A2Z_TOTAL}</b></p>
    <p class="small muted">${a.week} this week (target ${a.perWeek}) · ${a.own ? 'your pace' : 'at the target pace'} ${a.pace}/week → done by <b>${a.finish ? h(fmtDate(a.finish)) : '—'}</b> · now: ${h(a.step.t)}</p>
    <div class="row-actions">${btn('Log a solved problem', 'dsa-log', {}, 'btn small')}${dueN ? btn(`Revise ${dueN} due`, 'dsa-revise', {}, 'btn primary small') : '<span class="small muted">No revisions due.</span>'}</div></div>`;
  const job = `<div class="goal"><p class="kv"><span><b>GenAI job</b> this week</span></p><ul class="job-acts">${JOB_WEEKLY.map(j => {
    const n = g.job[j.id] || 0;
    return `<li class="${n >= j.n ? 'done' : ''}">${btn(`+1`, 'job-tick', { a: j.id }, 'btn small')}<span>${h(j.t)}</span><b>${n}/${j.n}</b></li>`; }).join('')}</ul>
    <p class="small muted">Study blocks for this goal: LLM From Zero, ML and statistics, SQL, GenAI system design. O’Reilly and Udemy have no way to share your progress, so open them in the block, phone face down; time in their apps shows under Phone use.</p></div>`;
  const next = g.paper.find(s => !s.done);
  const paper = `<div class="goal"><p class="kv"><span><b>FL paper</b></span><b>${g.paper.filter(s => s.done).length}/${g.paper.length}</b></p>
    ${next ? `<p class="small">Next: <b>${h(next.t)}</b> <span class="muted">(target ${h(fmtDate(next.due))})</span> ${btn('Done', 'paper-done', { id: next.id }, 'btn small')}</p>` : '<p class="small">All milestones done. Submit and celebrate.</p>'}
    ${full ? `<ol class="paper-steps">${g.paper.map(s => `<li class="${s.done ? 'done' : ''}">${h(s.t)} <span class="muted small">${s.done ? 'done ' + h(fmtDate(s.done)) : 'by ' + h(fmtDate(s.due))}</span>${s.done ? ' ' + btn('Undo', 'paper-done', { id: s.id }, 'linkish small') : ''}</li>`).join('')}</ol>` : ''}</div>`;
  const led = x.ledger;
  const week = `<div class="goal"><p class="kv"><span><b>Study this week</b></span><b>${dur(led.done)} of ${dur(led.planned)} so far</b></p>
    <p class="small muted">${led.tracks.map(t => `${TRACKS[t.track].short}: ${t.done}/${t.planned} min`).join(' · ')}. Counted from the face-down timer${x.native ? '' : ' (in the Android app) or “Done” on a block'} and LLM From Zero’s rounds.</p></div>`;
  return block('study', full ? 'Your three goals' : 'Goals', `${dsa}${job}${paper}${week}`, full ? '' : `<a class="linkish" href="#learn" data-act="tab" data-tab="learn">All</a>`, full ? 'goals' : '');
}

export function sheetDsa(x) {
  const last = x.goals.a2z.step.id;
  return sheet('Log a solved problem', `<label>Step<select name="step">${A2Z_STEPS.map(s => `<option value="${s.id}"${s.id === last ? ' selected' : ''}>${s.n}. ${h(s.t)}</option>`).join('')}</select></label>
    <label>Problem<input name="name" maxlength="80" placeholder="e.g. Two sum, Kadane’s algorithm" required></label>
    <label>Link (optional)<input name="link" type="url" maxlength="300" placeholder="https://takeuforward.org/…"></label>
    <fieldset><legend>How did it go?</legend><span class="seg">${GRADES.map((g, i) => `<label><input type="radio" name="grade" value="${g.id}"${i === 2 ? ' checked' : ''}><span>${h(g.name)}</span></label>`).join('')}</span>
    <span class="hint">This decides when it comes back for revision: sooner if it was hard.</span></fieldset>
    <label>Minutes<input name="mins" type="number" min="1" max="300" inputmode="numeric" placeholder="25"></label>`, save('dsa', 'Log it'));
}
export function sheetRevise(x) {
  const list = x.goals.revise.slice(0, 12);
  return sheet(`Revise: ${list.length} due`, `<p class="hint">Re-solve each from a blank file, without looking. Then rate it honestly.</p><ul class="revise">${list.map(r => `<li><b>${h(r.name)}</b> <span class="muted small">${h((A2Z_STEPS.find(s => s.id === r.step) || {}).t || '')}${r.link ? ` · <a href="${h(r.link)}" target="_blank" rel="noopener">open</a>` : ''}</span>
    <span class="row-actions">${GRADES.map(g => btn(h(g.name), 'dsa-grade', { id: r.id, grade: g.id }, 'btn small')).join('')}</span></li>`).join('')}</ul>`, '');
}
export function sheetLate(x) {
  const p = x.plan, evening = p && p.home != null && x.minute >= p.home - 30;
  return sheet('Running late', `<p>${evening ? 'Home later than planned? Pick how late, and the evening re-plans itself.' : 'Woke up late, or the morning slipped? Pick how late, and the rest re-plans itself.'} The workout goes first, study shrinks last, and lost study moves to tonight or Saturday.</p>
    <input type="hidden" name="where" value="${evening ? 'home' : 'up'}"><span class="seg">${[15, 30, 45, 60, 90].map((n, i) => `<label><input type="radio" name="mins" value="${n}"${i === 1 ? ' checked' : ''}><span>${n} min</span></label>`).join('')}</span>`, save('late', 'Re-plan'));
}
export function sheetOff(x) {
  return sheet('Take today off', `<p>For the days you genuinely can’t: no study is owed for today and no streak breaks. Alarms for study, cleaning and reminders stop for today; the wake-up stays unless you change it.</p>
    <span class="seg">${['Not well', 'Travel', 'Festival or family', 'Exam or deadline', 'Rest day'].map((r, i) => `<label><input type="radio" name="reason" value="${h(r)}"${i === 4 ? ' checked' : ''}><span>${h(r)}</span></label>`).join('')}</span>
    <label class="toggle"><input type="checkbox" name="sleepIn"> Sleep in tomorrow too: wake-up at ${h(fromMin(C.toMin(x.st.routine.wake) + 90))}</label>`, save('off', 'Take the day off'));
}

/* ================================================================== Cook: batch cooking, orders, supplies */
export function foodBlocks(x) {
  const f = x.food, week = f.week.filter(d => d.batch || d.order);
  const rows = week.map(d => `<li><span class="m-time">${h(dayName(d.date))}</span><span>${d.batch ? `<b>Batch cook</b> ${d.batch.at != null ? 'at ' + fromMin(d.batch.at) : 'in the evening'}, ${dur(d.batch.mins)}` : ''}${d.batch && d.order ? '<br>' : ''}${d.order ? `<b>${h(d.order.title)}</b> at ${fromMin(d.order.at)}` : ''}</span></li>`).join('');
  const due = x.supplies.filter(s => s.due);
  const batch = `<ul class="mini-list">${rows}</ul><p class="small muted">Other days: reheat the batch food and make rotis or rice fresh, 30 minutes. Pick the batch dishes in Kitchen (batch mode); one person cooks, one chops, one washes up.</p>
    <details class="clean-how"><summary>How to batch cook</summary><ol>${(x.food.steps || []).map(s => `<li>${h(s)}</li>`).join('')}</ol></details>
    <div class="row-actions wrap">${btn('Share the order list', 'order-share', {}, 'btn small')}<a class="btn ghost small" href="/Kitchen/#shop" data-app="kitchen:shop">Kitchen’s list</a></div>
    ${due.length ? `<p class="small">Add to the next order: <b>${due.map(s => h(s.t)).join(', ')}</b>.</p>` : ''}`;
  const sup = `<ul class="supplies">${x.supplies.map(s => `<li class="${s.due ? 'due' : ''}"><span><b>${h(s.t)}</b><span class="small muted">${s.last ? `bought ${h(fmtDate(s.last))} · lasts ${s.learned ? 'you' : 'about'} ${s.lasts} days · ${s.due ? '<b>order now</b>' : 'runs out ' + h(fmtDate(s.runsOut))}` : 'tap when you buy it, and Dinachari learns when it runs out'}</span></span>${btn('Bought', 'supply-bought', { item: s.id }, 'btn small')}</li>`).join('')}</ul>`;
  return block('cook', 'Batch cooking and orders', batch) + block('', 'Supplies: what to reorder when', sup, `<span class="count">${due.length} due</span>`);
}

/* ================================================================== Me: body care, rides, phone use */
export function bodyBlock(x) {
  const jobs = x.bodyJobs;
  const daily = `<ul class="mini-list"><li><span class="m-time">Bath</span><span>${h(BODY.bath)}</span></li><li><span class="m-time">Leaving</span><span>${h(BODY.leave)}</span></li><li><span class="m-time">Home</span><span>${h(BODY.home)}</span></li><li><span class="m-time">Night</span><span>${h(BODY.night)}</span></li></ul>`;
  const due = jobs.length ? `<h3 class="sub-h">This weekend</h3><ul class="prep clean">${jobs.map(j => `<li class="clean-row${j.done ? ' done' : ''}"><label><input type="checkbox" data-act="body-done" data-id="${h(j.id)}"${j.done ? ' checked' : ''}><span><b>${h(j.t)}</b><span class="small">${h(j.how)}</span></span></label></li>`).join('')}</ul>` : '<p class="small muted">Nails, helmet liner, scooter checks and the rest come up on weekends when they are due.</p>';
  return block('', 'Body and scooter', daily + due);
}

export function ridesBlock(x) {
  const r = x.rides;
  if (!x.native && !r.list.length) return block('', 'Rides', `<p>The Android app logs your scooter rides between home and the office and learns the quickest time to leave and the quickest road, from your own rides.</p>`);
  const st = x.rideStatus || {};
  const control = x.native ? `<div class="row-actions wrap">${st.on ? `${st.recording ? `<span class="tag good">Logging · ${(st.dist / 1000).toFixed(1)} km</span>` : '<span class="tag">Waiting for you to set off</span>'} ${btn('Stop', 'ride-stop', {}, 'btn small')}`
    : `${btn('Log a ride to the office', 'ride-start', { dir: 'office' }, 'btn small')}${btn('Log a ride home', 'ride-start', { dir: 'home' }, 'btn small')}`}
    ${btn('I’m at home: save this spot', 'place-set', { name: 'home' }, 'btn ghost small')}${btn('I’m at the office: save this spot', 'place-set', { name: 'office' }, 'btn ghost small')}</div>` : '';
  const perm = x.phone && x.phone.v2 && !x.phone.bgLocation ? `<p class="note">Rides log by themselves when location is set to <b>Allow all the time</b>; otherwise tap “Log the ride” on the leave reminder. ${btn('Allow', 'phone-fix', { what: 'background' }, 'btn small')}</p>` : '';
  const dirBlock = (a, label) => {
    if (!a) return '';
    const routes = a.routes.length ? `<table class="tbl"><thead><tr><th>Route</th><th>Rides</th><th>Usually</th><th>8 in 10 within</th><th>km</th></tr></thead><tbody>${a.routes.map(rt => `<tr><th scope="row"><button type="button" class="linkish" data-act="route-name" data-id="${h(rt.id)}">${h(rt.name)}</button></th><td>${rt.n}</td><td>${rt.median} min</td><td>${rt.p80} min</td><td>${rt.km}</td></tr>`).join('')}</tbody></table>` : '';
    const wins = a.windows.filter(w => w.n >= 1);
    const chart = a.points.length ? scatter(a.points, a.routes) : '';
    return `<h3 class="sub-h">${label}</h3><p>${h(advice(a))}</p>${chart}${routes}${wins.length ? `<p class="small muted">By time of leaving: ${wins.map(w => `${w.label} ${w.median} min (${w.n})`).join(' · ')}</p>` : ''}`;
  };
  const map = r.list.length ? routeMap(r.list) : '';
  return block('', 'Rides: best time and road', `${control}${perm}${dirBlock(r.office, 'To the office')}${dirBlock(r.home, 'Home')}${map}
    ${r.list.length ? `<div class="row-actions wrap">${btn('Download all rides (CSV)', 'rides-csv', {}, 'btn ghost small')}${x.native ? btn('Download the last ride (GPX)', 'ride-gpx', {}, 'btn ghost small') : ''}</div>` : ''}
    <p class="small muted">${r.list.length} ride${r.list.length === 1 ? '' : 's'} logged. Rides stay on your phone and in your own Dinachari sync.</p>`, `<span class="count">${r.list.length}</span>`, 'rides');
}
const COLORS = ['#3b6fd8', '#d8843b', '#2f9e6e', '#b04bb6', '#c43c3c'];
function scatter(points, routes) {
  const W = 320, H = 150, P = 28, xs = points.map(p => p.depart), ys = points.map(p => p.mins);
  const x0 = Math.min(...xs) - 10, x1 = Math.max(...xs) + 10, y0 = 0, y1 = Math.max(...ys) + 10;
  const sx = v => P + (v - x0) / (x1 - x0 || 1) * (W - P - 8), sy = v => H - 18 - (v - y0) / (y1 - y0 || 1) * (H - 30);
  const ci = Object.fromEntries(routes.map((r, i) => [r.id, COLORS[i % COLORS.length]]));
  const ticks = [x0 + 10, (x0 + x1) / 2, x1 - 10].map(v => Math.round(v / 15) * 15);
  return `<svg class="ride-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Minutes on the road by time of leaving"><line x1="${P}" y1="${H - 18}" x2="${W - 4}" y2="${H - 18}" stroke="currentColor" opacity=".3"/>
    ${ticks.map(t => `<text x="${sx(t)}" y="${H - 4}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".7">${fromMin(t)}</text>`).join('')}
    <text x="2" y="${sy(y1 - 10) + 4}" font-size="10" fill="currentColor" opacity=".7">${y1 - 10}m</text>
    ${points.map(p => `<circle cx="${sx(p.depart).toFixed(1)}" cy="${sy(p.mins).toFixed(1)}" r="4" fill="${ci[p.route] || '#888'}" opacity=".85"><title>${fromMin(p.depart)}: ${p.mins} min</title></circle>`).join('')}</svg>
    <p class="legend small">${routes.map((r, i) => `<span><i style="background:${COLORS[i % COLORS.length]}"></i>${h(r.name)}</span>`).join(' ')}</p>`;
}
function routeMap(list) {
  const pts = list.flatMap(r => r.line || []);
  if (pts.length < 2) return '';
  const la = pts.map(p => p[0]), lo = pts.map(p => p[1]);
  const a0 = Math.min(...la), a1 = Math.max(...la), o0 = Math.min(...lo), o1 = Math.max(...lo);
  const k = Math.cos((a0 + a1) / 2 * Math.PI / 180), W = 320, H = Math.max(160, Math.min(320, Math.round(W * (a1 - a0) / ((o1 - o0) * k || 1))));
  const sx = v => 8 + (v - o0) / ((o1 - o0) || 1) * (W - 16), sy = v => H - 8 - (v - a0) / ((a1 - a0) || 1) * (H - 16);
  const ids = [...new Set(list.map(r => r.route))];
  return `<svg class="ride-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your routes">${list.map(r => `<polyline fill="none" stroke="${COLORS[ids.indexOf(r.route) % COLORS.length]}" stroke-width="2.5" stroke-linejoin="round" opacity=".55" points="${(r.line || []).map(p => `${sx(p[1]).toFixed(1)},${sy(p[0]).toFixed(1)}`).join(' ')}"/>`).join('')}</svg>`;
}

const REELS = { 'com.instagram.android': 'Instagram', 'com.google.android.youtube': 'YouTube', 'com.facebook.katana': 'Facebook', 'com.snapchat.android': 'Snapchat',
  'com.twitter.android': 'X', 'in.mohalla.video': 'Moj', 'in.mohalla.sharechat': 'ShareChat', 'com.eterno.shortvideos': 'Josh', 'com.netflix.mediaclient': 'Netflix',
  'in.startv.hotstar': 'Hotstar', 'com.amazon.avod.thirdpartyclient': 'Prime Video', 'com.reddit.frontpage': 'Reddit', 'com.jio.media.ondemand': 'JioCinema', 'com.zhiliaoapp.musically': 'TikTok' };
const LEARN = { 'com.safariflow.queue': 'O’Reilly', 'com.udemy.android': 'Udemy', 'org.coursera.android': 'Coursera', 'com.leetcode.app': 'LeetCode',
  'com.google.android.apps.books': 'Play Books', 'com.amazon.kindle': 'Kindle', 'com.duolingo': 'Duolingo', 'com.linkedin.android.learning': 'LinkedIn Learning' };
export function classifyUsage(u) {
  const apps = Object.entries((u && u.apps) || {}).filter(([p]) => !p.startsWith('io.github.manojhunasimarad'));
  const pick = map => apps.filter(([p]) => map[p]).map(([p, ms]) => ({ name: map[p], mins: Math.round(ms / 60000) })).filter(a => a.mins > 0).sort((a, b) => b.mins - a.mins);
  const reels = pick(REELS), learn = pick(LEARN);
  const other = Math.round(apps.filter(([p]) => !REELS[p] && !LEARN[p]).reduce((n, [, ms]) => n + ms, 0) / 60000);
  return { reels, learn, reelsMins: reels.reduce((n, a) => n + a.mins, 0), learnMins: learn.reduce((n, a) => n + a.mins, 0), other,
    unlocks: (u && u.unlocks) || 0, screen: Math.round(((u && u.screen) || 0) / 60000) };
}
export function phoneUseBlock(x) {
  if (!x.native) return '';
  if (!x.phone || !x.phone.usage) return block('', 'Phone use', `<p>See how long reels and video take each day, next to your study time. Android keeps this record already; Dinachari only reads it, and it stays on your phone.</p><div class="row-actions">${btn('Allow usage access', 'phone-fix', { what: 'usage' }, 'btn primary small')}</div><p class="hint">In the list that opens, pick Dinachari and turn on “Permit usage access”.</p>`);
  const t = x.usageToday;
  if (!t) return block('', 'Phone use', `<p class="muted">Reading today’s use… ${btn('Refresh', 'usage-refresh', {}, 'btn small')}</p>`);
  const days = x.usageWeek || [];
  const bars = days.length ? `<ol class="use-bars">${days.map(d => { const max = Math.max(60, ...days.map(z => Math.max(z.reels, z.study))); return `<li title="${h(dayName(d.date))}: reels and video ${d.reels} min, study ${d.study} min"><span class="ub reel" style="--h:${Math.round(100 * d.reels / max)}%"></span><span class="ub study" style="--h:${Math.round(100 * d.study / max)}%"></span><span class="ub-l">${h(dayName(d.date)[0])}</span></li>`; }).join('')}</ol><p class="legend small"><span><i class="reel"></i>Reels and video</span> <span><i class="study"></i>Study (face-down timer)</span></p>` : '';
  const list = arr => arr.length ? arr.map(a => `${h(a.name)} ${a.mins} min`).join(' · ') : 'none';
  return block('', 'Phone use today', `<dl class="facts"><div><dt>Reels and video</dt><dd>${dur(t.reelsMins)}</dd></div><div><dt>Study</dt><dd>${dur(x.studyToday)}</dd></div><div><dt>Unlocks</dt><dd>${t.unlocks}</dd></div><div><dt>Screen on</dt><dd>${dur(t.screen)}</dd></div></dl>
    <p class="small">Reels and video: ${list(t.reels)}.</p><p class="small">Learning apps: ${list(t.learn)}.</p>${bars}
    <p class="small muted">${t.reelsMins > x.studyToday ? 'More reels than study today. The next block starts with the phone face down.' : 'Study is ahead of reels today. Keep it there.'}</p>`, btn('Refresh', 'usage-refresh', {}, 'btn ghost small'));
}

/* ================================================================== Settings */
export function planSettings(x) {
  const p = x.planSt, f = x.foodSt, r = x.st.routine;
  const dayOpts = sel => C.DAY_NAMES.map((n, i) => `<option value="${i}"${sel === i ? ' selected' : ''}>${n}</option>`).join('');
  const batch = f.batch.map((b, i) => `<div class="fgrid"><label>Batch cook ${i + 1}<select name="batchDay${i}">${dayOpts(b.day)}</select></label><label>At (empty: the evening slot)<input type="time" name="batchAt${i}" value="${h(b.at)}"></label><label>Minutes<input type="number" name="batchMins${i}" min="30" max="240" value="${b.mins}"></label></div>`).join('');
  return `<form class="form" data-form="plan">
    <label class="toggle"><input type="checkbox" name="on"${p.on ? ' checked' : ''}> Plan my day in blocks, and re-plan when I’m late</label>
    <fieldset><legend>Study intensity</legend><span class="seg">${Object.entries(INTENSITY).map(([k, v]) => `<label><input type="radio" name="intensity" value="${k}"${p.intensity === k ? ' checked' : ''}><span>${v.name}: ${v.am + v.pm + v.night} min on weekdays</span></label>`).join('')}</span>
      <span class="hint">Mornings: DSA. After work: the GenAI job track. Nights: the FL paper (Mon, Wed, Fri) or DSA revision (Tue, Thu). Weekends: three longer blocks.</span></fieldset>
    <div class="fgrid"><label>Leave the office at (office days)<input type="time" name="officeLeave" value="${h(p.officeLeave)}"></label>
      <label>Ride home, minutes${x.homeCommuteLearned ? ` (your rides say ${x.homeCommute})` : ''}<input type="number" name="homeCommute" min="10" max="180" value="${p.homeCommute}"></label>
      <label>Weekend wake-up<input type="time" name="weekendWake" value="${h(p.weekendWake)}"></label>
      <fieldset><legend>Mornings you cook with your friends</legend><span class="day-boxes">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" name="morningCook" value="${d}"${p.morningCook.includes(d) ? ' checked' : ''}><span>${C.DAY_NAMES[d].slice(0, 3)}</span></label>`).join('')}</span>
        <span class="hint">Not on your fast day. Other mornings keep the long DSA block.</span></fieldset>
      <label>Free time each evening (min)<input type="number" name="free" min="15" max="120" value="${p.free}"></label></div>
    <div class="fgrid"><label>Holidays (dates, comma separated)<input name="holidays" value="${h(p.holidays.join(', '))}" placeholder="2026-12-25, 2027-01-01" spellcheck="false"></label>
      <label class="toggle"><input type="checkbox" name="rideAudio"${p.rideAudio ? ' checked' : ''}> A lecture or podcast on the ride (helmet speaker, never earphones)</label></div>
    <div class="fgrid"><label class="toggle"><input type="checkbox" name="move"${p.move ? ' checked' : ''}> Morning workout</label><label>Minutes<input type="number" name="moveMins" min="5" max="60" value="${p.moveMins}"></label>
      <label class="toggle"><input type="checkbox" name="read"${p.read ? ' checked' : ''}> Read a book before bed</label><label>Minutes<input type="number" name="readMins" min="10" max="60" value="${p.readMins}"></label></div>
    <fieldset><legend>Striver A2Z</legend><div class="fgrid"><label>Already solved before Dinachari<input type="number" name="a2zBase" min="0" max="${A2Z_TOTAL}" value="${p.a2zBase}"></label><label>Problems a week<input type="number" name="a2zPerWeek" min="3" max="70" value="${p.a2zPerWeek}"></label></div></fieldset>
    <fieldset><legend>Food</legend>${batch}
      <div class="fgrid"><label>Weekly order<select name="bigDay">${dayOpts(f.orderBig.day)}</select></label><label>At<input type="time" name="bigAt" value="${h(f.orderBig.at || '10:00')}"></label>
      <label>Top-up order<select name="topDay">${dayOpts(f.orderTop.day)}</select></label><label>At<input type="time" name="topAt" value="${h(f.orderTop.at || '19:30')}"></label></div></fieldset>
    <p class="hint">Wake-up ${h(r.wake)}, lights out ${h(r.sleep)}, work ${h(r.workStart)}–${h(r.workEnd)} and the commute come from Your routine above.</p>
    <div class="row-actions"><button class="btn primary" type="submit">Save the plan</button></div></form>`;
}
