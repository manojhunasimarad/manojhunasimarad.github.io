// One navigation for the whole site. The learning desk (studio.html) and the practice app
// (index.html) used to have their own menus; this module draws the same header on both:
// six sections, the tabs of the section you are in, search (Ctrl+K or /), a bottom bar on phones,
// and the study-clock timer, which keeps running whichever page is open.
// The map and the matching rules are plain data and functions, tested in tools/nav.test.mjs.
import { KINDS, startTimer, advance, skipPhase, remaining, breakTip, recallTip, mmss } from './clock-core.mjs';
import { mountCoach, logRound, logFocus, prefillLog } from './coach.mjs';
import { mountRail } from './rail.mjs';

// Targets: "s:" is the learning desk (opens instantly, no Python), "p:" the practice app.
// Visible tabs were cut from 27 to 14 (audit D02): duplicates are merged, and pages that are now reached from
// another page are "hidden" tabs. A hidden tab keeps its match rules, so every old link still lands in the
// right section, and its "parent" is the visible tab that lights up.
export const SECTIONS = [
  { id: 'today', name: 'Today', key: 't', icon: 'sun', tabs: [
    { name: 'Today', to: 's:#today', match: ['s:today'] },
    { name: 'A2Z DSA tracker', to: 's:#dsa', match: ['s:dsa'], hidden: true, parent: 'Today' },
    { name: 'Study clock', to: 's:#clock', match: ['s:clock'] },
    { name: 'Practice picks', to: 'p:#/', match: ['p:/'], hidden: true, parent: 'Today' },
    { name: 'Focus log', to: 'p:#/focus', match: ['p:/focus'], hidden: true, parent: 'Study clock' }] },
  { id: 'learn', name: 'Learn', key: 'l', icon: 'book', tabs: [
    { name: 'Lessons', to: 's:#library', match: ['s:library', 's:lesson/'] },
    { name: 'Lessons with exercises', to: 'p:#/learn', match: ['p:/learn', 'p:/lesson/'], hidden: true, parent: 'Lessons' },
    { name: 'Books & papers', to: 'p:#/read', match: ['p:/read', 'p:/paper/', 'p:/ask'] },
    { name: 'Reading lists', to: 'p:#/lists/build', match: ['p:/lists/'] },
    { name: 'Ask your sources', to: 's:#lab', match: ['s:lab'] }] },
  { id: 'practice', name: 'Practice', key: 'p', icon: 'code', tabs: [
    { name: 'Exercises', to: 'p:#/practice/python', match: ['p:/practice/', 'p:/ex/', 'p:/review/', 's:cpp/'] },
    { name: 'Build', to: 's:#build', match: ['s:build'] },
    { name: 'Projects', to: 's:#projects', match: ['s:projects'] },
    { name: 'Resume projects', to: 'p:#/projects', match: ['p:/projects', 'p:/project/'], hidden: true, parent: 'Projects' },
    { name: 'ETL project', to: 'p:#/etl?goal=whole', match: ['p:/etl'] },
    { name: 'ETL step guide', to: 's:#etl', match: ['s:etl', 's:etl/'], hidden: true, parent: 'ETL project' },
    { name: 'Check what you know', to: 'p:#/etl/check', match: ['p:/etl/check'], hidden: true, parent: 'ETL project' },
    { name: 'Mock interview', to: 'p:#/mock', match: ['p:/mock'] }] },
  { id: 'review', name: 'Review', key: 'r', icon: 'loop', tabs: [
    { name: 'Recall cards', to: 'p:#/recall', match: ['p:/recall'] },
    { name: 'Quiz', to: 'p:#/quiz', match: ['p:/quiz', 'p:/quiz/'] },
    { name: 'Topic tests', to: 's:#quiz', match: ['s:quiz'], hidden: true, parent: 'Quiz' }] },
  { id: 'progress', name: 'Progress', key: 'g', icon: 'chart', tabs: [
    { name: 'Progress & reviews', to: 's:#progress', match: ['s:progress'] },
    { name: 'Daily map', to: 's:#map', match: ['s:map'] },
    { name: 'Learning map', to: 's:#roadmap', match: ['s:roadmap', 's:topic/'] },
    { name: 'Skill map', to: 'p:#/map', match: ['p:/map', 'p:/skill/', 'p:/roles'], hidden: true, parent: 'Learning map' },
    { name: 'Format experiment', to: 's:#me', match: ['s:me'], hidden: true, parent: 'Progress & reviews' },
    { name: 'Certificates', to: 'p:#/certs', match: ['p:/certs'], hidden: true, parent: 'Progress & reviews' },
    { name: 'Notebook', to: 's:#notebook', match: ['s:notebook'] }] },
  { id: 'settings', name: 'Settings', key: 's', icon: 'gear', hidden: true, tabs: [
    { name: 'Setup, sync & offline', to: 's:#setup', match: ['s:setup'] },
    { name: 'Practice settings', to: 'p:#/settings', match: ['p:/settings'] }] }
];
export const ALL_TABS = SECTIONS.flatMap(s => s.tabs.map(t => ({ ...t, section: s.id, sectionName: s.name })));

// "s:today" for studio.html#today, "p:/recall" for index.html#/recall. Hashes without a value mean the home of each page.
export function where(page, hash) {
  const h = String(hash || '').replace(/^#/, '');
  return page === 'studio' ? 's:' + (h || 'today') : 'p:' + (h || '/');
}
// Which section and tab a place belongs to. A rule ending in "/" is a prefix; any other rule matches
// the whole path, or the path followed by a "?query". The longest matching rule wins.
export function locate(place) {
  let best = null;
  for (const t of ALL_TABS) for (const rule of t.match) {
    if (rule.slice(0, 2) !== place.slice(0, 2)) continue;
    const r = rule.slice(2), path = place.slice(2);
    const ok = r.endsWith('/') && r !== '/' ? path.startsWith(r) : path === r || path.startsWith(r + '?');
    if (ok && (!best || rule.length > best.rule.length)) best = { tab: t, rule };
  }
  return best ? { section: best.tab.section, tab: best.tab } : null;
}
export function isFocusedPractice(place) { return /^p:\/ex\/[\w-]+(?:\?.*)?$/.test(place); }
const DAILY_STUDIO_ROUTES = new Set(['#today', '#map', '#build', '#dsa']);
// Keep the focused daily desk and the full legacy tools reachable through one navigation.
export function href(to, page, pathname = typeof location === 'undefined' ? '' : location.pathname) {
  const target = to.startsWith('s:') ? 'studio' : 'practice', hash = to.slice(2);
  const destination = target === 'studio'
    ? (DAILY_STUDIO_ROUTES.has(hash) ? 'studio.html' : 'studio-legacy.html')
    : 'index.html';
  if (!pathname) return target === page ? hash : destination + hash;
  const current = pathname.split('/').pop();
  const currentDocument = current === 'studio.html' ? 'studio.html'
    : current === 'studio-legacy.html' ? 'studio-legacy.html'
      : page === 'studio' ? 'studio-legacy.html' : 'index.html';
  return destination === currentDocument ? hash : destination + hash;
}

/* ------------------------------------------------------------------ the page part */
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7"/>',
  code: '<path d="m8 8-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
  loop: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'
};
const icon = (name, cls = 'sh-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const TIMER_KEY = 'lfz-clock-timer', RECENT_KEY = 'lfz-nav-recent';

function mount() {
  const body = document.body, page = body.dataset.page === 'studio' ? 'studio' : 'practice';
  const header = document.getElementById('site-header');
  if (!header) return;
  const keep = [...header.querySelectorAll('[data-keep]')];   // the practice app's focus timer lives here
  // The visible label doubles as the accessible name; on narrow headers CSS hides it visually only (audit B05).
  const sectionLink = (s, cls) => `<a class="${cls}" data-sec="${s.id}" href="${esc(href(s.tabs[0].to, page))}">${icon(s.icon)}<span class="sh-label">${esc(s.name)}</span></a>`;
  const main = SECTIONS.filter(s => !s.hidden);
  header.innerHTML = `<div class="sh-top">
      <a class="sh-brand" href="${esc(href('s:#today', page))}" aria-label="LLM From Zero, home"><span class="sh-mark" aria-hidden="true">L/Z</span><span class="sh-name">LLM From Zero</span></a>
      <nav class="sh-sections" aria-label="Main">${main.map(s => sectionLink(s, 'sh-sec')).join('')}</nav>
      <div class="sh-tools"><button type="button" class="sh-now" id="sh-now" aria-label="What should I do now?">${icon('compass')}<span>What now?</span></button><span class="sh-keep"></span><a class="sh-timer" id="sh-timer" href="${esc(href('s:#clock', page))}" hidden></a>
        <button type="button" class="sh-search" id="sh-search" aria-label="Search the site (Ctrl+K)">${icon('search')}<span class="sh-search-label">Search</span><kbd>Ctrl K</kbd></button>
        <button type="button" class="theme-toggle sh-icon-btn" data-theme-toggle>◐</button>
        <a class="sh-icon-btn" data-sec="settings" href="${esc(href('s:#setup', page))}" aria-label="Settings, sync and offline">${icon('gear')}</a><a class="sh-apps" href="../apps.html">All apps</a></div>
    </div><nav class="sh-tabs" id="sh-tabs" aria-label="In this section"></nav>`;
  const slot = header.querySelector('.sh-keep'); keep.forEach(k => slot.append(k));
  header.classList.add('site-header');
  const bottom = document.createElement('nav');
  bottom.className = 'sh-bottom'; bottom.setAttribute('aria-label', 'Main');
  bottom.innerHTML = main.map(s => sectionLink(s, 'sh-bsec')).join('');
  body.append(bottom);
  if (window.lfzTheme) window.lfzTheme.apply();

  let lastPlace = '';
  function update() {
    const place = where(page, location.hash), hit = locate(place);
    body.classList.toggle('focus-session', isFocusedPractice(place));
    const sec = hit ? SECTIONS.find(s => s.id === hit.section) : null;
    document.querySelectorAll('[data-sec]').forEach(a => { if (sec && a.dataset.sec === sec.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const tabs = document.getElementById('sh-tabs');
    const shown = hit && hit.tab.hidden ? sec.tabs.find(t => t.name === hit.tab.parent) : hit?.tab;
    tabs.innerHTML = sec ? `<span class="sh-crumb">${esc(sec.name)}</span>` + sec.tabs.filter(t => !t.hidden).map(t => `<a href="${esc(href(t.to, page))}"${shown && shown.to === t.to ? ' aria-current="page"' : ''}>${esc(t.name)}</a>`).join('') : '';
    const cur = tabs.querySelector('[aria-current]'); if (cur && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = cur.offsetLeft - 24;
    if (place !== lastPlace) { lastPlace = place; setTimeout(() => remember(place, hit), 900); }
    langBar(page, place);
  }
  // Deep pages (a lesson, an exercise, a topic, a paper) are remembered for "Continue" in search and on the Study clock.
  function remember(place, hit) {
    if (place !== where(page, location.hash) || !/^(s:(lesson|topic)\/|p:\/(ex|lesson|paper|review)\/|p:\/etl\?)/.test(place)) return;
    const h1 = document.querySelector('main h1, #view h1, #screen h1'), label = (h1 && h1.textContent.trim()) || place;
    // Never remember an error or loading screen as the place to continue from.
    if (document.querySelector('#boot h1') || /could not (start|load)|^loading\b|not found/i.test(label)) return;
    const to = place.startsWith('s:') ? 's:#' + place.slice(2) : 'p:#' + place.slice(2);
    const list = read(RECENT_KEY, []).filter(r => r.to !== to);
    list.unshift({ to, label: label.slice(0, 90), section: hit ? hit.tab.name : '', at: Date.now() });
    write(RECENT_KEY, list.slice(0, 6));
  }
  window.addEventListener('hashchange', update);
  update();
  routeAnnouncer();
  fileButtons();
  // The practice app's own code marks its old menu; nothing else here needs it.
  palette(page);
  timer(page);
  shortcuts(page);
  try { mountCoach({ page, href, where, TIMER_KEY, RECENT_KEY, signal }); } catch (e) { console.error('What now guide did not start', e); }
  mountRail({ page, href, where }).catch(e => console.error('Progress bar did not start', e));
  const setH = () => document.documentElement.style.setProperty('--bar-h', header.offsetHeight + 'px');
  if (window.ResizeObserver) new ResizeObserver(setH).observe(header); setH();
}

/* ------------------------------------------------------------------ the chosen language, on exercise pages */
// The practice app runs Python. When the learner chose C++, its exercise pages say whether a C++ version
// exists and link to it, or say why the exercise is Python only (audit Phase 4: never an empty promise).
let cppIndex = null;
function langBar(page, place) {
  let bar = document.getElementById('sh-langbar');
  const m = /^p:\/ex\/([\w-]+)/.exec(place);
  const lang = (() => { try { return JSON.parse(localStorage.getItem('lfz-lang-v1')); } catch { return null; } })();
  if (!m || page !== 'practice' || lang !== 'cpp') { if (bar) bar.hidden = true; return; }
  const id = m[1];
  (cppIndex ? Promise.resolve(cppIndex) : fetch('content/cpp.json').then(r => r.ok ? r.json() : null).then(d => (cppIndex = d)).catch(() => null)).then(d => {
    if (!d || where(page, location.hash) !== place) return;
    if (!bar) { bar = document.createElement('p'); bar.id = 'sh-langbar'; bar.className = 'sh-langbar'; bar.setAttribute('role', 'note'); document.getElementById('site-header').after(bar); }
    const has = !!d.exercises[id], why = d.coverage.exercises[id]?.reason;
    bar.innerHTML = has ? `You chose C++. <a href="${esc(href('s:#cpp/' + id, page))}">Open the C++ version of this exercise</a> · the Python version below runs here in the browser.`
      : `You chose C++. This exercise is Python only${why ? ': ' + esc(why) : '.'}`;
    bar.hidden = false;
  });
}

/* ------------------------------------------------------------------ file pickers you can reach by keyboard */
// Import buttons are <label class="button">Text<input type="file" hidden></label>: a hidden input is not in
// the tab order, so keyboard users could not open them. Each such label becomes a focusable button that
// opens the picker with Enter or Space. Found again whenever a view is redrawn.
function fileButtons() {
  const fix = root => root.querySelectorAll && root.querySelectorAll('label:has(> input[type="file"][hidden])').forEach(l => {
    if (l.dataset.fileButton) return;
    l.dataset.fileButton = '1'; l.tabIndex = 0; l.setAttribute('role', 'button');
  });
  fix(document);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) fix(n.parentElement || n); }))).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('keydown', e => {
    const l = e.target.closest && e.target.closest('label[data-file-button]');
    if (!l || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); l.querySelector('input[type="file"]')?.click();
  });
}

/* ------------------------------------------------------------------ route changes, announced */
// Both pages render routes into one container. After each in-page navigation: name the page in the tab
// title, announce it politely, and move focus to the main region when focus would otherwise be lost
// (left on the body or on the nav link that was just used). Studio already focuses #main; the practice
// app did not, and neither set the title.
function routeAnnouncer() {
  // Skip link that never touches the hash (the practice app's router would treat #view as a route).
  document.addEventListener('click', e => { const k = e.target.closest && e.target.closest('a[data-skip], a.skip'); if (!k) return; e.preventDefault(); const r = document.getElementById('main') || document.getElementById('view'); if (r) { r.focus(); r.scrollIntoView(); } });
  const live = document.createElement('div');
  live.id = 'sh-announce'; live.className = 'visually-hidden'; live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true');
  document.body.append(live);
  const region = () => document.getElementById('main') || document.getElementById('view');
  const heading = () => (document.querySelector('#screen h1, #view h1, main h1')?.textContent || '').trim().replace(/\s+/g, ' ');
  let last = heading(), timer = 0;
  const name = h => h ? h.slice(0, 80) + ' · LLM From Zero' : 'LLM From Zero';
  if (last) document.title = name(last);
  window.addEventListener('hashchange', () => {
    clearInterval(timer);
    const before = last, started = Date.now();
    timer = setInterval(() => {
      const h = heading(), waited = Date.now() - started;
      if (!h || (h === before && waited < 700)) { if (waited > 4000) clearInterval(timer); return; }
      clearInterval(timer); last = h;
      document.title = name(h); live.textContent = '';
      setTimeout(() => { live.textContent = h; }, 50);
      const a = document.activeElement, r = region();
      if (r && (!a || a === document.body || !a.isConnected || a.closest('#site-header, .sh-bottom'))) r.focus({ preventScroll: true });
    }, 100);
  });
}

/* ------------------------------------------------------------------ search (Ctrl+K) */
// A native modal <dialog> (audit B06): showModal() makes the rest of the page inert, keeps Tab inside the
// dialog and gives Escape for free; we add a visible label and Close button and put focus back on the
// control that opened it.
let openPalette = () => {};
export const SHORTCUTS_KEY = 'lfz-shortcuts';
export const shortcutsOn = () => read(SHORTCUTS_KEY, true) !== false;
function palette(page) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sh-palette'; dlg.setAttribute('aria-labelledby', 'sh-pal-title');
  const keysHelp = () => shortcutsOn()
    ? `<span><kbd>g</kbd> then <kbd>t</kbd> <kbd>l</kbd> <kbd>p</kbd> <kbd>r</kbd> <kbd>j</kbd> <kbd>g</kbd> jumps to a section</span><button type="button" class="sh-pal-keys" data-keys="off">Turn off single-key shortcuts</button>`
    : `<span>Single-key shortcuts are off. Ctrl+K still opens search.</span><button type="button" class="sh-pal-keys" data-keys="on">Turn them on</button>`;
  dlg.innerHTML = `<div class="sh-pal-box"><h2 id="sh-pal-title" class="visually-hidden">Search the site</h2>
    <div class="sh-pal-in">${icon('search')}<label for="sh-q" class="visually-hidden">Search lessons, topics and pages</label><input id="sh-q" type="search" role="combobox" aria-expanded="true" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Search lessons, topics and pages…" aria-controls="sh-res"><button type="button" class="sh-pal-close" aria-label="Close search">Close <kbd aria-hidden="true">Esc</kbd></button></div>
    <ul id="sh-res" role="listbox" aria-label="Results"></ul>
    <p class="sh-pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span class="sh-pal-keyhelp">${keysHelp()}</span></p></div>`;
  document.body.append(dlg);
  const q = dlg.querySelector('#sh-q'), res = dlg.querySelector('#sh-res');
  let items = null, shown = [], sel = 0, opener = null;
  const commands = [
    { label: 'What should I do now?', kind: 'Guide', run: () => window.lfzCoach?.open(1) },
    { label: 'Continue where I left off', kind: 'Guide', run: () => { const r = read(RECENT_KEY, [])[0]; location.href = href(r ? r.to : 's:#today', page); } },
    { label: 'Show the start choices again (goal and language)', kind: 'Guide', run: () => { location.href = href('s:#today?start', page); } },
    { label: 'Take the guided tour of the site', kind: 'Guide', run: () => window.lfzCoach?.tour(0) },
    { label: 'Start a Learn session with a timer', kind: 'Study clock', run: () => go('s:#clock', 'learn') },
    { label: 'Start a Use session (exercise or project)', kind: 'Study clock', run: () => go('s:#clock', 'use') },
    { label: 'Start a 15-minute Recall session', kind: 'Study clock', run: () => go('s:#clock', 'recall') },
    { label: 'Switch light / dark', kind: 'Setting', run: () => document.querySelector('[data-theme-toggle]')?.click() }
  ];
  function go(to, kind) { if (kind) { write(TIMER_KEY, startTimer(kind)); window.dispatchEvent(new Event('lfz-clock')); } location.href = href(to, page); }
  async function load() {
    if (items) return items;
    items = ALL_TABS.map(t => ({ label: t.name, kind: t.sectionName, to: t.to }));
    try {
      const [course, studio, graph, ex] = await Promise.all(['content/lessons.json', 'content/studio.json', 'content/learning-graph.json', 'content/exercises.json'].map(p => fetch(p).then(r => r.ok ? r.json() : null).catch(() => null)));
      if (graph) for (const n of graph.nodes || []) items.push({ label: n.title, kind: 'Topic', to: 's:#topic/' + n.id });
      if (studio) for (const e of studio.episodes || []) items.push({ label: e.title, kind: 'Audio briefing', to: 's:#lesson/' + e.id });
      if (course) for (const l of course.lessons || []) items.push({ label: l.title, kind: 'Lesson', to: 's:#lesson/' + l.id });
      if (ex) for (const e of ex.exercises || []) items.push({ label: e.title, kind: 'Exercise', to: 'p:#/ex/' + e.id });
    } catch {}
    return items;
  }
  const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^\w\s]/g, ' ');
  function score(label, query) {
    const l = norm(label), words = norm(query).split(/\s+/).filter(Boolean);
    let s = 0;
    for (const w of words) { const i = l.indexOf(w); if (i < 0) return -1; s += i === 0 ? 3 : /\s/.test(l[i - 1]) ? 2 : 1; }
    return s - l.length / 200;
  }
  async function draw() {
    const all = await load(), text = q.value.trim();
    if (!text) {
      const recent = read(RECENT_KEY, []).map(r => ({ label: r.label, kind: 'Continue · ' + (r.section || ''), to: r.to }));
      shown = [...recent, ...commands, ...ALL_TABS.filter(t => t.section !== 'settings' && !t.hidden).map(t => ({ label: t.name, kind: t.sectionName, to: t.to }))].slice(0, 14);
    } else shown = [...commands, ...all].map(x => ({ x, s: score(x.label + ' ' + x.kind, text) })).filter(o => o.s >= 0).sort((a, b) => b.s - a.s).slice(0, 14).map(o => o.x);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    res.innerHTML = shown.length ? shown.map((x, i) => `<li role="option" id="sh-o${i}" aria-selected="${i === sel}" data-i="${i}"><span class="sh-o-label">${esc(x.label)}</span><span class="sh-o-kind">${esc(x.kind)}</span></li>`).join('')
      : '<li class="sh-none" role="option" aria-disabled="true">Nothing matches. Try one word, such as "spark", "attention" or "sql".</li>';
    if (shown.length) q.setAttribute('aria-activedescendant', 'sh-o' + sel); else q.removeAttribute('aria-activedescendant');
  }
  function choose(i) { const x = shown[i]; if (!x) return; close(); if (x.run) x.run(); else location.href = href(x.to, page); }
  function close() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', () => { document.body.classList.remove('sh-modal'); const o = opener; opener = null; if (o && o.isConnected && typeof o.focus === 'function') o.focus(); });
  openPalette = () => {
    if (dlg.open) return;
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.getElementById('sh-search');
    document.body.classList.add('sh-modal'); q.value = ''; sel = 0; draw();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    q.focus();
  };
  q.addEventListener('input', () => { sel = 0; draw(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); document.getElementById('sh-o' + sel)?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
  });
  res.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) choose(+li.dataset.i); });
  dlg.addEventListener('click', e => {
    if (e.target === dlg) close();   // a click on the dimmed backdrop
    if (e.target.closest('.sh-pal-close')) close();
    const k = e.target.closest('[data-keys]');
    if (k) { write(SHORTCUTS_KEY, k.dataset.keys === 'on'); dlg.querySelector('.sh-pal-keyhelp').innerHTML = keysHelp(); dlg.querySelector('[data-keys]').focus(); }
  });
  // Browsers without showModal(): keep Escape working from anywhere.
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dlg.open) { e.preventDefault(); close(); } });
  document.getElementById('sh-search').addEventListener('click', () => openPalette());
}

// Keyboard sequences, kept pure for tests. "g" starts a sequence; the next key picks a section, and
// "g" again means Progress (audit B08: a second g used to restart the sequence instead).
export function sequenceStep(pending, key, now, windowMs = 1200) {
  if (pending != null && now - pending < windowMs) {
    const s = SECTIONS.find(x => x.key === key && !x.hidden);
    return { pending: null, go: s ? s.id : null };
  }
  return key === 'g' ? { pending: now, go: null } : { pending: null, go: null };
}
function shortcuts(page) {
  let g = null;
  document.addEventListener('keydown', e => {
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable], .cm-editor, .CodeMirror');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog.sh-palette')?.open) return;
    // Single-character shortcuts can be switched off (WCAG 2.1.4), from the search dialog's footer.
    if (!shortcutsOn()) { g = null; return; }
    if (e.key === '/') { e.preventDefault(); openPalette(); return; }
    const step = sequenceStep(g, e.key, Date.now());
    g = step.pending;
    if (step.go) { const s = SECTIONS.find(x => x.id === step.go); location.href = href(s.tabs[0].to, page); }
  });
}

/* ------------------------------------------------------------------ the study-clock timer, on every page */
export function beep(times = 2, freq = 660) {
  try {
    const C = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = C.createOscillator(), g = C.createGain(), t = C.currentTime + i * 0.42;
      o.frequency.value = freq; o.connect(g); g.connect(C.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.start(t); o.stop(t + 0.36);
    }
    setTimeout(() => C.close(), 2200);
  } catch {}
}
function signal(title, text) {
  beep(2);
  try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch {}
  try { if (read('lfz-clock-notify', false) && 'Notification' in window && Notification.permission === 'granted') new Notification(title, { body: text, tag: 'lfz-clock', icon: 'icons/icon-192.png' }); } catch {}
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible' && read('lfz-clock-awake', true)) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
function prompt(html, actions = []) {
  let p = document.getElementById('sh-prompt');
  if (!p) { p = document.createElement('div'); p.id = 'sh-prompt'; p.className = 'sh-prompt'; p.setAttribute('role', 'alertdialog'); p.setAttribute('aria-live', 'assertive'); document.body.append(p); }
  if (!html) { p.hidden = true; return; }
  p.innerHTML = html + '<div class="coach-act">' + actions.map((a, i) => `<button type="button" data-a="${i}">${esc(a.label)}</button>`).join('') + '<button type="button" class="sh-prompt-close' + (actions.length ? ' quiet' : '') + '">OK</button></div>'; p.hidden = false;
  p.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { p.hidden = true; actions[+b.dataset.a].run(); });
  p.querySelector('.sh-prompt-close').onclick = () => { p.hidden = true; };
  (p.querySelector('[data-a]') || p.querySelector('.sh-prompt-close')).focus({ preventScroll: true });
}
export function timerEventHtml(event, st, now = new Date()) {
  if (event === 'work-done') { const b = breakTip(st.round, now), r = recallTip(st.round, now);
    return `<p class="sh-prompt-kicker">Round ${st.round - 0} of ${st.rounds} done · ${Math.round(st.rest / 60)}-minute break</p><h2>${esc(r.title)}, then move</h2><p>${esc(r.how)}</p><p><strong>${esc(b.title)}.</strong> ${esc(b.how)}</p>`; }
  if (event === 'break-done') return `<p class="sh-prompt-kicker">Break over · round ${st.round} of ${st.rounds}</p><h2>Back to it</h2><p>Sit down, read the one line you wrote, and carry on.</p>`;
  if (event === 'done') { const r = recallTip(9, now);
    return `<p class="sh-prompt-kicker">Session finished · ${st.rounds * Math.round(st.work / 60)} min</p><h2>${esc(r.title)}</h2><p>${esc(r.how)}</p><p>Then log it on Today with one line: where do you pick up next time?</p>`; }
  return '';
}
function timer(page) {
  const pill = document.getElementById('sh-timer');
  function draw() {
    const st = read(TIMER_KEY, null);
    document.body.classList.toggle('sh-clock-on', !!st);
    if (!st) { pill.hidden = true; keepAwake(false); if (document.title.includes(' · Study clock')) document.title = document.title.replace(/^.*? · Study clock · /, ''); return; }
    const left = remaining(st), rest = st.phase === 'break';
    pill.hidden = false; pill.className = 'sh-timer ' + (rest ? 'rest' : KINDS[st.kind].colour);
    pill.innerHTML = `${icon('clock')}<span>${st.paused ? 'Paused · ' : ''}${rest ? 'Break' : esc(KINDS[st.kind].name)}</span><b>${mmss(left)}</b>`;
    pill.setAttribute('aria-label', `${rest ? 'Break' : KINDS[st.kind].name} timer${st.paused ? ', paused' : ''}, ${mmss(left)} left. Open the study clock.`);
    keepAwake(!st.paused);
  }
  function tick() {
    const st = read(TIMER_KEY, null);
    if (st) {
      const at = st.skipAt || Date.now();
      const { state, event } = st.skip ? skipPhase(st, at) : advance(st, at);
      if (event) {
        write(TIMER_KEY, state);
        if (event === 'work-done' || event === 'done') logRound(st);
        if (event === 'done' || event === 'expired') logFocus(st, at, event === 'done' ? 'completed' : 'expired');
        if (event !== 'expired') {
          const title = event === 'work-done' ? 'Break time: move' : event === 'break-done' ? 'Break over' : 'Session finished';
          signal(title, event === 'work-done' ? breakTip(st.round).title + ' — ' + recallTip(st.round).title : 'Study clock');
          const acts = event === 'done' ? [
            { label: 'Log it on Today', run: () => { prefillLog(st); const here = page === 'studio' && location.hash === '#today'; location.href = href('s:#today', page); if (here) window.dispatchEvent(new HashChangeEvent('hashchange')); } },
            { label: 'What next?', run: () => window.lfzCoach?.open() }] : [];
          prompt(timerEventHtml(event, event === 'break-done' ? state : st), acts);
        }
        window.dispatchEvent(new Event('lfz-clock'));
      }
    }
    draw();
  }
  window.addEventListener('lfz-clock', draw);
  window.addEventListener('storage', e => { if (e.key === TIMER_KEY) draw(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tick(); } });
  setInterval(tick, 1000); tick();
}

if (typeof document !== 'undefined' && document.body) mount();
else if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', mount);
