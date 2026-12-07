// Journey: the screen. The rules are in journey.mjs; this file only draws, and brings it to life once
// it is on screen (mount): the map draws itself in, numbers count up, the timeline rises as you scroll.
// Motion plays once per visit and never when the system asks for reduced motion.

import * as J from './journey.mjs';
import { esc as h } from './core.mjs';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const STATUS = { done: 'Proven', learning: 'Started', ready: 'Ready now', locked: 'Not yet' };
const chip = (n, cls = '') => `<button type="button" class="j-chip l-${J.laneKey(n.group)} s-x ${cls}" data-act="jnode" data-id="${h(n.id)}">${h(J.short(n))}</button>`;
const ring = (label, got, of, k) => `<div class="j-ring k-${k}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="r-bg" cx="22" cy="22" r="18"/><circle class="r-fg" cx="22" cy="22" r="18" pathLength="100" style="--p:${pct(got, of)}"/></svg>
  <p><b data-count="${got}">${got}</b><span>of ${of}</span></p><p class="j-ring-l">${label}</p></div>`;

/* ------------------------------------------------------------------ today: the small card */
export function todayCard(x) {
  const m = x.j;
  if (!m) return `<section class="block b-journey"><header class="block-h"><h2>Your journey</h2></header><p class="muted">${x.jerr ? 'The learning map could not load. Open LLM From Zero once while online.' : 'Loading your map…'}</p></section>`;
  const n = m.next;
  return `<section class="block b-journey"><header class="block-h"><h2>Chapter ${m.chapter.n}: ${h(m.chapter.name)}</h2><span class="count">${m.done.size} of ${m.nodes.length} proven</span></header>
    ${n ? `<p class="j-next-line"><span class="j-dot l-${J.laneKey(n.group)}"></span><b>Next: ${h(n.title)}</b></p><p class="small">${h(m.why)}</p>` : `<p>${h(m.why)}</p>`}
    ${m.due.length ? `<p class="small"><b>${m.due.length} idea${m.due.length > 1 ? 's' : ''}</b> due for recall: two minutes each, before anything new.</p>` : ''}
    <div class="row-actions wrap"><button type="button" class="btn primary small" data-act="session">▶ Focus session</button><button type="button" class="btn small" data-act="tab" data-tab="journey">Open the journey</button>${n ? `<a class="btn ghost small" href="${h(J.topicHref(n.id))}">Prove it</a>` : ''}</div></section>`;
}

/* ------------------------------------------------------------------ the page */
export function journey(x) {
  const m = x.j;
  if (!m) return `<div class="page journey"><h1 class="page-h">Journey</h1><section class="block"><p>${x.jerr ? 'The learning map could not load: ' + h(x.jerr) + '. Open LLM From Zero once while online and try again.' : 'Drawing your map…'}</p></section></div>`;
  return `<div class="page journey${x.jAnim ? ' j-anim' : ''}">${hero(m)}${moves(m)}${map(m, x)}${line(m)}${builds(m, x)}${research(x)}${roles(m)}</div>`;
}

function hero(m) {
  const s = m.stages;
  return `<section class="j-hero" aria-labelledby="j-h1">
    <p class="j-eyebrow">Chapter ${m.chapter.n} of 5 · ${h(m.chapter.name)}</p>
    <h1 id="j-h1">Learn it. Build it. Show it.</h1>
    <p class="j-lede">You were an embedded engineer who went back to learn machine learning properly. Four projects are built. The work now is to own them: prove every idea they rest on, rebuild the core with your own hands, and show the numbers so someone else can check them.</p>
    <div class="j-rings">${ring('ideas proven', s.learn.got, s.learn.of, 'learn')}${ring('build steps', s.build.got, s.build.of, 'build')}${ring('things shown', s.show.got, s.show.of, 'show')}</div>
    <div class="row-actions wrap j-cta"><button type="button" class="btn primary" data-act="session">▶ Start a focus session</button><button type="button" class="btn" data-act="tab" data-tab="research">Research desk</button><button type="button" class="btn" data-act="tab" data-tab="rlog">Research log</button><span class="small muted">Key: F</span></div>
  </section>`;
}

function moves(m) {
  const n = m.next;
  const b = m.builds.find(z => z.bt.some(v => !v)), bi = b ? b.bt.findIndex(v => !v) : -1;
  const s = m.builds.find(z => z.repo && z.st.some(v => !v)) || m.builds.find(z => z.st.some(v => !v)), si = s ? s.st.findIndex(v => !v) : -1;
  const card = (k, step, title, body, act) => `<article class="j-move k-${k}"><p class="j-step">${step}</p><h3>${title}</h3><p class="small">${body}</p><div class="row-actions">${act}</div></article>`;
  return `<section class="j-sec" aria-labelledby="j-moves"><header class="j-sec-h"><h2 id="j-moves">Today’s three moves</h2><p class="small muted">One of each, about forty minutes in all. Do them in order: recall warms up memory, building makes it stick, showing makes it count.</p></header>
    ${m.due.length ? `<p class="j-due"><b>${m.due.length} idea${m.due.length > 1 ? 's are' : ' is'} due for recall</b> (${m.due.slice(0, 3).map(d => h(J.short(d))).join(', ')}${m.due.length > 3 ? '…' : ''}). Answer from memory first, then check. <a href="/llm-from-zero/index.html#/recall">Recall now</a></p>` : ''}
    <div class="j-moves">
      ${card('learn', '1 · Learn', n ? h(n.title) : 'All proven', n ? h(m.why) + (J.BRIDGES[n.id] ? ` <span class="j-bridge-inline">${h(J.BRIDGES[n.id])}</span>` : '') : h(m.why),
        n ? `<a class="btn primary small" href="${h(J.topicHref(n.id))}">Prove it</a><button type="button" class="btn ghost small" data-act="jnode" data-id="${h(n.id)}">See on the map</button>` : '')}
      ${card('build', '2 · Build', b ? h(b.build[bi]) : 'Every build step ticked', b ? `For the ${h(b.title)}. Do it without AI help first; ask only when stuck for ten minutes.` : 'Start the next project on the map.',
        b ? `<label class="j-tick"><input type="checkbox" name="jt-${h(b.id)}:b${bi}" data-act="jtick" data-id="${h(b.id)}:b${bi}"><span>Done</span></label>` : '')}
      ${card('show', '3 · Show', s ? h(s.show[si]) : 'Everything shown', s ? `For the ${h(s.title)}. If a stranger cannot check it, it does not count yet.` : 'Write one post about what you learned.',
        s ? `<label class="j-tick"><input type="checkbox" name="jt-${h(s.id)}:s${si}" data-act="jtick" data-id="${h(s.id)}:s${si}"><span>Done</span></label>${s.repo ? `<a class="btn ghost small" href="${h(s.repo)}" target="_blank" rel="noopener">Open repo</a>` : ''}` : '')}
    </div>
    ${m.quick.length ? `<p class="small j-quick"><b>Quick wins, you already know part of these:</b> ${m.quick.map(q => chip(q)).join(' ')} <span class="muted">Your LTTS, KPIT, Philips and trading practice cover a lot of each. Proving one takes minutes and frees everything that waits on it.</span></p>` : ''}
  </section>`;
}

/* ------------------------------------------------------------------ the map */
function map(m, x) {
  const L = x.jlayout, focus = m.focus, next = m.next && m.next.id;
  const vis = id => !m.visible || m.visible.has(id);
  const rel = id => !focus ? '' : id === focus ? ' is-focus' : m.ups.has(id) ? ' is-up' : m.downs.has(id) ? ' is-down' : ' is-dim';
  const edges = m.nodes.flatMap(n => n.needs.filter(p => L.pos.has(p)).map(p => {
    const a = L.pos.get(p), b = L.pos.get(n.id), mx = (a.x + b.x) / 2;
    let cls = m.done.has(p) && m.done.has(n.id) ? ' e-done' : '';
    if (focus) cls += (n.id === focus || m.ups.has(n.id)) && (m.ups.has(p)) ? ' e-up' : (p === focus || m.downs.has(p)) && m.downs.has(n.id) ? ' e-down' : ' e-dim';
    if (!vis(p) || !vis(n.id)) cls += ' e-off';
    return `<path class="e${cls}" pathLength="1" style="--d:${a.depth}" d="M${a.x + 10},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x - 10},${b.y}"/>`;
  })).join('');
  const nodes = m.nodes.map(n => {
    const p = L.pos.get(n.id), st = m.status.get(n.id);
    const cls = `n s-${st} l-${J.laneKey(n.group)}${rel(n.id)}${n.id === next ? ' is-next' : ''}${vis(n.id) ? '' : ' is-off'}${J.BRIDGES[n.id] ? ' has-bridge' : ''}`;
    return `<g class="${cls}" transform="translate(${p.x},${p.y})" data-act="jnode" data-id="${h(n.id)}" data-x="${p.x}" tabindex="0" role="button" aria-label="${h(n.title)}: ${STATUS[st]}" style="--d:${p.depth}"><g class="n-in">
      ${n.id === next ? '<circle class="ripple" r="11"/><circle class="ripple r2" r="11"/>' : ''}<circle class="halo" r="15"/><circle class="dot" r="9"/>${st === 'done' ? '<path class="tick" d="M-4 0l3 3 5-6"/>' : ''}${J.BRIDGES[n.id] && st !== 'done' ? '<circle class="bridge" cx="7" cy="-7" r="3"/>' : ''}
      <text x="15" y="4">${h(J.short(n))}</text>${n.id === next ? '<text class="here" x="-6" y="-17">you are here</text>' : ''}</g></g>`;
  }).join('');
  const tracks = [{ id: 'all', title: 'Everything' }, ...m.tracks.filter(t => t.id !== 'all')].map(t => `<button type="button" class="chip-btn${m.track === t.id ? ' on' : ''}" data-act="jtrack" data-track="${h(t.id)}" aria-pressed="${m.track === t.id}">${h(t.title.replace(/^Project: /, ''))}</button>`).join('');
  const legend = J.LANES.map(l => `<span><i class="j-dot l-${l.k}"></i>${h(l.short)}</span>`).join('');
  return `<section class="j-sec" id="j-map" aria-labelledby="j-map-h"><header class="j-sec-h"><h2 id="j-map-h">How everything connects</h2>
    <p class="small muted">Every idea, left to right in the order you can learn them. Tap one to light up what it is built on <span class="j-key up">behind it</span> and what it unlocks <span class="j-key down">ahead of it</span>. A small dot means your past work already gives you a head start.</p></header>
    <div class="j-tracks" role="group" aria-label="Show a path">${tracks}</div>
    <div class="j-scroll" id="j-scroll"><svg class="j-svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="group" aria-label="Map of ${m.nodes.length} ideas"><g class="edges">${edges}</g><g class="nodes">${nodes}</g></svg></div>
    <div class="j-legend small">${legend}<span><i class="j-st s-done"></i>proven</span><span><i class="j-st s-ready"></i>ready</span><span><i class="j-st s-locked"></i>not yet</span></div>
    ${panel(m)}</section>`;
}

function panel(m) {
  const n = m.ix.byId.get(m.focus || (m.next && m.next.id));
  if (!n) return '';
  const st = m.status.get(n.id), needs = n.needs.map(id => m.ix.byId.get(id)).filter(Boolean), kids = (m.ix.kids.get(n.id) || []).map(id => m.ix.byId.get(id));
  const missing = needs.filter(p => !m.done.has(p.id));
  const inBuilds = m.builds.filter(b => J.closure(m.ix, [b.target]).has(n.id));
  return `<article class="j-panel l-${J.laneKey(n.group)}" aria-live="polite">
    <header><p class="j-eyebrow">${h(n.group)} · ${n.hours} h · ${h(n.difficulty || '')} · <span class="tag s-${st}">${STATUS[st]}</span></p><h3>${h(n.title)}</h3>
      ${m.focus ? '<button type="button" class="icon-btn" data-act="jnode" data-id="" aria-label="Clear the selection">✕</button>' : ''}</header>
    <p>${h(n.summary)}</p>
    ${J.BRIDGES[n.id] ? `<p class="j-bridge"><b>You already know part of this.</b> ${h(J.BRIDGES[n.id])}</p>` : ''}
    <div class="j-links">
      <div><p class="j-lab">Built on</p>${needs.length ? needs.map(p => chip(p, m.done.has(p.id) ? 'ok' : '')).join(' ') : '<span class="muted small">Nothing: a starting point.</span>'}</div>
      <div><p class="j-lab">Unlocks</p>${kids.length ? kids.map(k => chip(k)).join(' ') : '<span class="muted small">A destination: it unlocks a job, not another topic.</span>'}</div>
      ${inBuilds.length ? `<div><p class="j-lab">Used in your projects</p>${inBuilds.map(b => `<span class="chip">${h(b.title)}</span>`).join(' ')}</div>` : ''}
    </div>
    ${missing.length ? `<p class="small muted">Before this: prove ${missing.map(p => h(J.short(p))).join(', ')}.</p>` : ''}
    ${n.question ? `<details class="j-think"><summary><b>Think first:</b> ${h(n.question)} <span class="muted small">Answer in your head, then open.</span></summary><p>${h(n.answer || '')}</p></details>` : ''}
    ${n.project ? `<p class="small"><b>Build it:</b> ${h(n.project)}</p>` : ''}
    <div class="row-actions"><a class="btn primary small" href="${h(J.topicHref(n.id))}">${st === 'done' ? 'Review it' : 'Learn and prove it'}</a>${n.source ? `<a class="btn ghost small" href="${h(n.source)}" target="_blank" rel="noopener">Source</a>` : ''}</div>
  </article>`;
}

/* ------------------------------------------------------------------ the main timeline */
function line(m) {
  const tie = ids => ids.map(id => m.ix.byId.get(id)).filter(Boolean).map(n => chip(n, m.done.has(n.id) ? 'ok' : '')).join(' ');
  const item = (kind, when, title, body, extra = '') => `<li class="t-item t-${kind}"><span class="t-dot" aria-hidden="true"></span><p class="t-when">${when}</p><h3>${title}</h3><p class="small">${body}</p>${extra}</li>`;
  const past = J.PAST.map(p => item('past', h(p.when), h(p.title), h(p.text), `<p class="t-ties"><span class="j-lab">Head start on</span> ${tie(p.ties)}</p>`)).join('');
  const built = [...m.builds].filter(b => b.when !== 'Next').reverse().map(b => item('built', h(b.when), `Built: ${h(b.title)}`, h(b.pitch),
    `<p class="t-ties">${meterLine('Ideas behind it', b.learn.got, b.learn.of)}</p>`)).join('');
  const now = item('now', 'Now', m.next ? `Proving: ${h(m.next.title)}` : 'Everything on the map is proven', h(m.why) + ' Alongside, the Philips internship keeps the work honest: real data, real checks.',
    m.next ? `<div class="row-actions"><a class="btn primary small" href="${h(J.topicHref(m.next.id))}">Prove it</a></div>` : '');
  const soon = m.ready.filter(n => !m.next || n.id !== m.next.id).slice(0, 3);
  const nextItem = soon.length ? item('next', 'Next', 'Then these, in this order', 'Each needs only what you have already proven. The order puts first what opens the most doors.', `<p class="t-ties">${soon.map(n => chip(n)).join(' ')}</p>`) : '';
  const caps = m.builds.filter(b => !b.proven).sort((a, b) => b.learn.got / b.learn.of - a.learn.got / a.learn.of);
  const capItems = caps.map(b => item('future', 'Milestone', `${b.when === 'Next' ? 'Build' : 'Own'}: ${h(b.title)}`, b.when === 'Next' ? h(b.pitch) : `Prove the capstone: explain every decision, number and limit of the ${h(b.title)}.`,
    `<p class="t-ties">${meterLine('Ready', b.learn.got, b.learn.of)}${b.nextIdea ? ` <span class="j-lab">next idea</span> ${chip(b.nextIdea)}` : ''}</p>`)).join('');
  const main = m.roles.find(r => r.main) || m.roles[0];
  const dest = main ? item('dest', 'Destination', h(main.name), h(main.what), `<p class="small"><b>What you bring:</b> ${h(main.brings)}</p><p class="t-ties">${meterLine('Ready', main.got, main.of)}</p>`) : '';
  const nowAt = J.PAST.length + m.builds.filter(b => b.when !== 'Next').length;
  return `<section class="j-sec" aria-labelledby="j-line-h"><header class="j-sec-h"><h2 id="j-line-h">The main timeline</h2><p class="small muted">Where you came from, what you built, where you are, and where it goes. Every chip opens that idea on the map.</p></header>
    <ol class="t-line" style="--now:${nowAt}">${past}${built}${now}${nextItem}${capItems}${dest}</ol></section>`;
}
const meterLine = (label, got, of) => `<span class="j-meter"><span class="j-lab">${label}</span><span class="bar"><i style="--w:${pct(got, of)}%"></i></span><b>${got}/${of}</b></span>`;

/* ------------------------------------------------------------------ learn → build → show, per project */
function builds(m, x) {
  const ticks = (b, kind) => b[kind === 'b' ? 'build' : 'show'].map((t, i) => `<li><label><input type="checkbox" name="jt-${h(b.id)}:${kind}${i}" data-act="jtick" data-id="${h(b.id)}:${kind}${i}"${b[kind === 'b' ? 'bt' : 'st'][i] ? ' checked' : ''}><span>${h(t)}</span></label></li>`).join('');
  const cards = m.builds.map(b => {
    const lp = pct(b.learn.got, b.learn.of), bp = pct(b.bt.filter(Boolean).length, b.bt.length), sp = pct(b.st.filter(Boolean).length, b.st.length);
    const deck = b.deck && x.learnDeck ? `<details class="j-deck" data-key="jdeck"${x.dopen && x.dopen.has('jdeck') ? ' open' : ''}><summary><b>Concept deck:</b> every idea in this repo, explained three ways, with a quick check each</summary>${x.learnDeck}</details>` : '';
    return `<article class="j-build${b.proven ? ' is-proven' : ''}"><header><h3>${h(b.title)}</h3><span class="muted small">${b.when === 'Next' ? 'Not started' : 'Last worked on ' + h(b.when)}</span></header>
      <p class="small">${h(b.pitch)}</p>
      <ol class="j-stages">
        <li class="k-learn"><p class="j-lab">Learn <b>${lp}%</b></p><span class="bar"><i style="--w:${lp}%"></i></span><p class="small">${b.learn.got} of ${b.learn.of} ideas behind it proven.</p>${b.nextIdea ? `<p class="small">Next: ${chip(b.nextIdea)}</p>` : ''}</li>
        <li class="k-build"><p class="j-lab">Build <b>${bp}%</b></p><span class="bar"><i style="--w:${bp}%"></i></span><ul class="j-ticks">${ticks(b, 'b')}</ul></li>
        <li class="k-show"><p class="j-lab">Show <b>${sp}%</b></p><span class="bar"><i style="--w:${sp}%"></i></span><ul class="j-ticks">${ticks(b, 's')}</ul>${b.repo ? `<a class="small" href="${h(b.repo)}" target="_blank" rel="noopener">${h(b.repo.replace('https://', ''))}</a>` : b.privateRepo ? `<p class="small muted">Code in the private repo ${h(b.privateRepo)}.</p>` : ''}</li>
      </ol>${deck}</article>`;
  }).join('');
  return `<section class="j-sec" aria-labelledby="j-builds-h"><header class="j-sec-h"><h2 id="j-builds-h">Learn → build → show, project by project</h2><p class="small muted">A project counts when you can explain it, rebuild it, and someone else can check it. Ticks here sync with Dinachari.</p></header>${cards}</section>`;
}

/* ------------------------------------------------------------------ research */
function research(x) {
  const ps = x.papers || [];
  return `<section class="j-sec" aria-labelledby="j-res-h"><header class="j-sec-h"><h2 id="j-res-h">Research: federated learning</h2><p class="small muted">Your guide’s direction, with NVIDIA FLARE. Frame, three passes, reproduce, critique, connect, brief: the same process for every paper.</p></header>
    <article class="j-build"><p>${ps.length ? `${ps.length} paper${ps.length > 1 ? 's' : ''} on the desk: ${ps.slice(0, 3).map(p => h(p.f.title.length > 50 ? p.f.title.slice(0, 48) + '…' : p.f.title)).join('; ')}.` : 'No papers on the desk yet. Start with FedAvg (McMahan et al., 2017).'}</p>
    <div class="row-actions"><button type="button" class="btn primary small" data-act="tab" data-tab="research">Open the research desk</button><button type="button" class="btn small" data-act="tab" data-tab="rlog">Research log: every session</button></div></article></section>`;
}

/* ------------------------------------------------------------------ where it can lead */
function roles(m) {
  return `<section class="j-sec" aria-labelledby="j-roles-h"><header class="j-sec-h"><h2 id="j-roles-h">Where it can lead</h2><p class="small muted">Every door the same map opens. Readiness counts the ideas each role leans on hardest, and everything under them.</p></header>
    <div class="j-roles">${m.roles.map(r => `<article class="j-role${r.main ? ' is-main' : ''}"><p class="j-eyebrow">${r.main ? 'Main target' : 'Also open'}</p><h3>${h(r.name)}</h3><p class="small">${h(r.what)}</p>
      <p>${meterLine('Ready', r.got, r.of)}</p>${r.step ? `<p class="small">Closest step: ${chip(r.step)}</p>` : ''}<details><summary class="small">What they ask, and what you bring</summary><p class="small"><b>Titles:</b> ${h(r.titles)}</p><p class="small"><b>You bring:</b> ${h(r.brings)}</p><p class="small"><b>Show them:</b> ${h(r.project)}</p></details></article>`).join('')}</div></section>`;
}

/* ------------------------------------------------------------------ bringing it to life */
let observer = null, centered = null;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function mount(root, { focus, next, animate }) {
  const page = root.querySelector('.journey');
  if (!page) return;
  // Centre the map on the idea in focus (or "you are here") when it changes.
  const want = focus || next, sc = root.querySelector('#j-scroll');
  if (sc && want && centered !== want) {
    const g = sc.querySelector(`[data-id="${CSS.escape(want)}"]`);
    if (g) sc.scrollTo({ left: Math.max(0, +g.dataset.x - sc.clientWidth / 2 + 60), behavior: centered && !still() ? 'smooth' : 'auto' });
    centered = want;
  }
  root.querySelectorAll('.j-svg .n').forEach(g => { g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); } }; });
  if (!animate || still()) { page.querySelectorAll('.t-item').forEach(i => i.classList.add('in')); return; }
  page.querySelectorAll('[data-count]').forEach(el => {
    const to = +el.dataset.count, t0 = performance.now();
    const stepFn = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(stepFn); };
    requestAnimationFrame(stepFn);
  });
  if (observer) observer.disconnect();
  observer = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); observer.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
  page.querySelectorAll('.t-item').forEach((i, k) => { i.style.setProperty('--i', k % 4); if (observer) observer.observe(i); else i.classList.add('in'); });
}
export const resetCentre = () => { centered = null; };
