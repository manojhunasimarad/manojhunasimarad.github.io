import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {DEFAULTS, KINDS, BODY, RECALL, normalise, buildWeek, weekMinutes, nowAndNext, alarmList, weekIcs, startTimer, remaining, advance, pauseTimer, resumeTimer, skipPhase, finishFocusSession, focusSummary, breakTip, toMin, fromMin} from '../clock-core.mjs';
import {SECTIONS, ALL_TABS, where, locate, href, isFocusedPractice} from '../site-nav.mjs';
import {sumToTrace} from '../exercise-core.mjs';
import {FOCUS_LOG_KEY, logFocus} from '../coach.mjs';
const root = new URL('../', import.meta.url);

test('Every place in both apps belongs to exactly the section you would expect', () => {
  const cases = {
    's:': 'today', 's:today': 'today', 's:clock': 'today', 'p:/': 'today', 'p:/focus': 'today',
    's:library': 'learn', 's:lesson/py-01': 'learn', 'p:/learn': 'learn', 'p:/lesson/py-01': 'learn', 'p:/read': 'learn', 'p:/read?x=1': 'learn', 'p:/paper/0a1b': 'learn', 'p:/ask': 'learn', 'p:/lists/build': 'learn', 's:lab': 'learn',
    'p:/practice/python': 'practice', 'p:/ex/py-1': 'practice', 'p:/review/py-1': 'practice', 'p:/mock': 'practice', 's:build': 'practice',
    'p:/recall': 'review', 'p:/recall?id=3': 'review', 'p:/quiz': 'review', 'p:/quiz/run': 'review', 's:quiz': 'review',
    'p:/etl': 'practice', 'p:/etl?goal=whole': 'practice', 'p:/etl/check': 'practice', 'p:/etl/check?t=x': 'practice', 's:projects': 'practice', 's:notebook': 'progress',
    's:progress': 'progress', 's:map': 'progress', 's:roadmap': 'progress', 's:topic/python': 'progress', 's:topic/python?review': 'progress', 'p:/map': 'progress', 'p:/skill/x': 'progress', 'p:/roles': 'progress', 'p:/certs': 'progress',
    's:setup': 'settings', 'p:/settings': 'settings'
  };
  for (const [place, section] of Object.entries(cases)) {
    const p = place === 's:' ? where('studio', '') : place;
    assert.equal(locate(p)?.section, section, place);
  }
  assert.equal(locate('p:/etl/check').tab.name, 'Check what you know');
  assert.equal(locate('p:/etl?goal=whole').tab.name, 'ETL project');
  assert.equal(locate('p:/nowhere'), null);
});

test('Every tab target resolves back to its own tab, and links stay on the same page when they can', () => {
  for (const t of ALL_TABS) {
    const page = t.to.startsWith('s:') ? 'studio' : 'practice';
    assert.equal(locate(where(page, t.to.slice(2))).tab.to, t.to, t.name);
  }
  assert.equal(href('s:#today', 'studio'), '#today');
  assert.equal(href('p:#/recall', 'studio'), 'index.html#/recall');
  assert.equal(href('s:#clock', 'practice'), 'studio-legacy.html#clock');
  assert.equal(href('s:#build', 'practice', '/llm-from-zero/index.html'), 'studio.html#build');
  assert.equal(href('s:#clock', 'studio', '/llm-from-zero/studio.html'), 'studio-legacy.html#clock');
  assert.equal(href('s:#build', 'studio', '/llm-from-zero/studio-legacy.html'), 'studio.html#build');
  assert.equal(SECTIONS.filter(s => !s.hidden).length, 5, 'five bottom tabs at most, like other learning apps');
  assert.equal(new Set(SECTIONS.map(s => s.key)).size, SECTIONS.length);
});

test('exercise sessions can hide global navigation and visualize the accumulator accurately', () => {
  assert.equal(isFocusedPractice('p:/ex/py-sumto'), true);
  assert.equal(isFocusedPractice('p:/practice/python'), false);
  assert.deepEqual(sumToTrace(4).map(step => step.total), [0, 1, 3, 6, 10]);
  assert.deepEqual(sumToTrace(0).map(step => step.total), [0]);
  assert.deepEqual(sumToTrace(-5).map(step => step.total), [0]);
  assert.throws(() => sumToTrace(13), /12 or less/);
});

test('both app shells use one colour system and keep browser chrome in sync', async () => {
  const [studio, practice, theme, practiceCss] = await Promise.all([
    'studio.html', 'index.html', 'theme.js', 'style.css'].map(file => fs.readFile(new URL(file, root), 'utf8')));
  for (const page of [studio, practice]) {
    assert.match(page, /theme\.js/);
    assert.match(page, /site\.css/);
  }
  assert.doesNotMatch(studio, /<html[^>]*data-theme=/);
  assert.doesNotMatch(practiceCss, /^:root(?:\[data-theme="dark"\])?\s*\{/m);

  const attrs = {}, listeners = {}, button = {setAttribute() {}};
  const meta = {setAttribute(name, value) { this[name] = value; }};
  const storage = {value: 'light', getItem() { return this.value; }, setItem(_key, value) { this.value = value; },
    removeItem() { this.value = null; }};
  const document = {
    documentElement: {setAttribute(name, value) { attrs[name] = value; }},
    querySelector: () => meta, querySelectorAll: () => [button],
    addEventListener(name, callback) { listeners[name] = callback; }
  };
  const window = {matchMedia: () => ({matches: false, addEventListener() {}}), addEventListener() {}};
  vm.runInNewContext(theme, {window, document, localStorage: storage});
  assert.equal(attrs['data-theme'], 'light');
  assert.equal(meta.content, '#f6f7f9');
  listeners.click({target: {closest: () => button}});
  assert.equal(attrs['data-theme'], 'dark');
  assert.equal(meta.content, '#0f141a');
});

test('Every practice-app route has a home in the navigation', async () => {
  const app = await fs.readFile(new URL('app.js', root), 'utf8');
  const routes = [...app.matchAll(/\[\/\^\\\/\??([^$]*)\$\/, (\w+), "(\w+)"\]/g)].map(m => m[1]);
  assert(routes.length > 15);
  const sample = r => '/' + r.replace(/\\\//g, '/').replace(/\(\?:\\\?\(\.\*\)\)\?/, '').replace(/\(\[\\w-\]\+\)|\(\\w\+\)|\(\[0-9a-f\]\+\)/, 'x1').replace(/^\//, '');
  for (const r of routes) { const path = sample(r).replace(/^\/\//, '/'); assert(locate('p:' + (path === '/' ? '/' : path)), 'no section for ' + path); }
});

test('Root files used by the pages are served by both local servers and saved for offline', async () => {
  const read = f => fs.readFile(new URL(f, root), 'utf8');
  const [studio, index, serve, server, config] = await Promise.all(['studio.html', 'index.html', 'tools/serve.mjs', 'py/server.py', 'config.js'].map(read));
  const ctx = { self: {} }; vm.runInNewContext(config, ctx);
  const files = new Set([...(studio + index).matchAll(/(?:src|href)="([\w.-]+\.(?:m?js|css))"/g)].map(m => m[1]));
  const queue = [...files].filter(f => f.endsWith('.mjs'));
  while (queue.length) {   // follow imports of the modules
    const f = queue.pop(), text = await read(f);
    for (const m of text.matchAll(/(?:from|import\()\s*['"]\.\/([\w.-]+\.mjs)['"]/g)) if (!files.has(m[1])) { files.add(m[1]); queue.push(m[1]); }
  }
  for (const f of files) {
    if (['config.js', 'boot.js'].includes(f)) continue;   // web-only start-up files; the native server swaps them for app.js
    assert(serve.includes(`'${f}'`), 'tools/serve.mjs does not serve ' + f);
    assert(server.includes(`"${f}"`), 'py/server.py does not serve ' + f);
    assert(ctx.self.LFZ_CONFIG.precache.includes(f), 'config.js precache misses ' + f);
  }
});

test('The week follows the routine: learn in the morning, recall before sleep, nothing overlaps work or sleep', () => {
  const week = buildWeek(DEFAULTS);
  assert(week.length >= 20);
  for (let d = 0; d < 7; d++) {
    const day = week.filter(b => b.day === d);
    assert(day.some(b => b.kind === 'recall' && b.end <= DEFAULTS.sleep), 'recall before sleep on ' + d);
    for (let i = 1; i < day.length; i++) assert(toMin(day[i].start) >= toMin(day[i - 1].start) + day[i - 1].mins, 'overlap on day ' + d);
    for (const b of day) {
      assert(toMin(b.start) >= toMin(DEFAULTS.wake) && toMin(b.start) + b.mins <= toMin(DEFAULTS.sleep), `${b.title} outside the waking day`);
      if (DEFAULTS.workdays.includes(d) && b.kind !== 'listen' && b.kind !== 'review') assert(toMin(b.start) + b.mins <= toMin(DEFAULTS.workStart) || toMin(b.start) >= toMin(DEFAULTS.workEnd), `${b.title} during work`);
    }
  }
  assert(week.some(b => b.day === 1 && b.kind === 'listen'), 'office days have a commute listen');
  assert(!week.some(b => b.day === 3 && b.kind === 'listen'), 'home days have no commute');
  const mins = weekMinutes(week); assert(mins > 600 && mins < 1200, String(mins));
  assert(week.every(b => KINDS[b.kind] && b.body.every(id => BODY.some(x => x.id === id) || RECALL.some(x => x.id === id))));
});

test('Odd routines do not break the week', () => {
  const late = buildWeek({ wake: '08:30', sleep: '00:30', workStart: '10:00', workEnd: '19:00', commute: 0, workdays: [1, 2, 3, 4, 5, 6], office: [] });
  assert(late.every(b => /^\d\d:\d\d$/.test(b.start) && b.mins > 0));
  assert(late.some(b => b.kind === 'recall'));
  const junk = normalise({ wake: 'x', commute: '-5', workdays: [9, 'a', 2], office: [2, 3] });
  assert.equal(junk.wake, DEFAULTS.wake); assert.equal(junk.commute, 0); assert.deepEqual(junk.workdays, [2]); assert.deepEqual(junk.office, [2]);
  assert.equal(fromMin(1500), '01:00');
});

test('Now and next find the right block, also across midnight and the week end', () => {
  const week = buildWeek(DEFAULTS);
  const mon = new Date(2026, 10, 23, 6, 45);   // a Monday
  assert.equal(nowAndNext(week, mon).current.kind, 'learn');
  const night = new Date(2026, 10, 23, 23, 0), nn = nowAndNext(week, night);
  assert.equal(nn.current, null); assert.equal(nn.next.day, 2); assert(nn.minsToNext > 0 && nn.minsToNext < 1440);
  const sat = new Date(2026, 10, 28, 23, 50); assert.equal(nowAndNext(week, sat).next.day, 0);
});

test('Calendar file: valid lines, weekly repeats, two alarms each, folded at 75 octets', () => {
  const week = buildWeek(DEFAULTS), ics = weekIcs(week, { now: new Date(2026, 10, 25, 6, 0), base: 'https://example.org/llm-from-zero/studio.html', resolve: l => href(l, 'x') });
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR'); assert.equal(lines.at(-2), 'END:VCALENDAR');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, week.length);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, week.length * 2);
  assert.equal((ics.match(/RRULE:FREQ=WEEKLY;BYDAY=(MO|TU|WE|TH|FR|SA|SU)\r\n/g) || []).length, week.length);
  for (const l of lines) assert(new TextEncoder().encode(l).length <= 75, l);
  assert(ics.includes('index.html#/recall'));
  assert(!/[^\\][,;](?=[^\r\n]*\r\n)/.test(lines.filter(l => l.startsWith('SUMMARY:')).join('\r\n') + '\r\n'), 'unescaped , or ; in a summary');
  const uids = lines.filter(l => l.startsWith('UID:')); assert.equal(new Set(uids).size, uids.length);
  const al = alarmList(week); assert(al.length < week.length); assert(al.every(a => a.dayText));
});

test('Timer: rounds, breaks, end, and a long gap ends quietly', () => {
  const t0 = 1_000_000;
  let st = startTimer('learn', { now: t0 });
  assert.equal(remaining(st, t0), 25 * 60);
  assert.equal(advance(st, t0 + 1000).event, null);
  let r = advance(st, t0 + 25 * 60e3); assert.equal(r.event, 'work-done'); assert.equal(r.state.phase, 'break');
  r = advance(r.state, t0 + 30 * 60e3 + 5); assert.equal(r.event, 'break-done'); assert.equal(r.state.round, 2);
  r = advance(r.state, t0 + 56 * 60e3); assert.equal(r.event, 'done'); assert.equal(r.state, null);
  assert.equal(advance(startTimer('recall', { now: t0 }), t0 + 15 * 60e3).event, 'done');
  assert.equal(advance(startTimer('use', { now: t0 }), t0 + 5 * 3600e3).event, 'expired');
  assert(BODY.includes(breakTip(1, new Date(2026, 0, 5))));
});

test('Focus tracking excludes manual pauses and records the longest uninterrupted stretch', () => {
  const start = 1_000_000;
  let timer = startTimer('learn', { plan: [10, 0, 1], now: start });
  timer = pauseTimer(timer, start + 3 * 60_000);
  assert.equal(remaining(timer, start + 30 * 60_000), 7 * 60);
  assert.deepEqual(timer.focus.interruptions, [start + 3 * 60_000]);
  assert.equal(timer.focus.focusedSeconds, 180);
  const resumedAt = start + 10 * 60_000;
  timer = resumeTimer(timer, resumedAt);
  assert.equal(remaining(timer, resumedAt), 7 * 60);
  const endedAt = resumedAt + 7 * 60_000;
  const log = finishFocusSession(timer, endedAt, 'completed');
  assert.equal(log.focusedSeconds, 600);
  assert.equal(log.longestSeconds, 420);
  assert.equal(log.interruptions.length, 1);
  assert.equal(focusSummary([log], endedAt).focusedSeconds, 600);
});

test('Planned breaks are not interruptions, and a skipped work round counts actual elapsed time', () => {
  const start = 5_000;
  let timer = startTimer('learn', { plan: [1, 1, 2], now: start });
  let next = advance(timer, start + 60_000);
  assert.equal(next.event, 'work-done');
  timer = pauseTimer(next.state, start + 90_000);
  assert.equal(timer.focus.interruptions.length, 0);
  timer = resumeTimer(timer, start + 120_000);
  next = advance(timer, start + 150_000);
  assert.equal(next.event, 'break-done');
  const secondRound = next.state;
  next = advance(secondRound, start + 210_000);
  assert.equal(next.event, 'done');
  const completed = finishFocusSession(secondRound, start + 210_000, 'completed');
  assert.equal(completed.focusedSeconds, 120);
  assert.equal(completed.longestSeconds, 60);
  assert.equal(completed.interruptions.length, 0);

  const short = startTimer('learn', { plan: [10, 0, 1], now: start });
  assert.equal(skipPhase(short, start + 75_000).event, 'done');
  assert.equal(finishFocusSession(short, start + 75_000).focusedSeconds, 75);
});

test('Focus sessions persist locally once, including manual interruptions', () => {
  const original = globalThis.localStorage, values = new Map();
  globalThis.localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  try {
    const start = 50_000, timer = pauseTimer(startTimer('use', { plan: [5, 0, 1], now: start }), start + 90_000);
    logFocus(timer, start + 90_000, 'paused');
    logFocus(timer, start + 120_000, 'stopped');
    logFocus(timer, start + 120_000, 'stopped');
    const saved = JSON.parse(values.get(FOCUS_LOG_KEY));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].focusedSeconds, 90);
    assert.equal(saved[0].interruptions.length, 1);
    assert.equal(saved[0].outcome, 'stopped');
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});

test('Focus controls have touch-sized targets and reflow on phones', async () => {
  const css = await fs.readFile(new URL('site.css', root), 'utf8');
  assert.match(css, /\.ck-now-act button\s*\{[^}]*min-height:\s*44px/);
  assert.match(css, /@media \(max-width: 720px\) \{[\s\S]*?\.ck-now-act \{ width: 100%; \}/);
});

// Audit B02: Today offered 10/20/40/60 minutes but always started 2 × 25 min; a topic button said one round
// but asked for two. One calculation now drives the label, the timer and the total.
import {budgetPlan, describePlan, BUDGETS} from '../clock-core.mjs';
test('Every study budget starts a plan whose total, including breaks, is exactly the budget', () => {
  const expected = { 10: [10, 0, 1], 20: [20, 0, 1], 40: [17, 6, 2], 60: [27, 6, 2] };
  for (const m of BUDGETS) {
    const p = budgetPlan(m);
    assert.deepEqual(p.plan, expected[m], `${m} min`);
    assert.equal(p.total, m, `${m} min total`);
    assert.equal(p.workTotal + p.rest * (p.rounds - 1), p.total);
    assert.doesNotMatch(p.label, /25/, `${m} min label must not promise 25-minute rounds`);
    // the timer started from that plan runs for exactly the promised time
    let st = startTimer('learn', { plan: p.plan, now: 0 }), t = 0, guard = 0;
    while (st && guard++ < 10) { t += (st.phase === 'work' ? st.work : st.rest) * 1000; st = advance(st, t).state; }
    assert.equal(t / 60000, m, `${m} min timer length`);
  }
  assert.equal(budgetPlan(40).label, '2 × 17 min with 6-min break · 40 min total');
  assert.equal(budgetPlan(20).label, '20 min');
});
test('Recall plans fit the budget and never exceed 15 minutes', () => {
  for (const m of BUDGETS) { const p = budgetPlan(m, 'recall'); assert.equal(p.rounds, 1); assert.equal(p.work, Math.min(15, m)); assert.ok(p.total <= m); }
});
test('describePlan counts breaks only between rounds', () => {
  assert.equal(describePlan([25, 5, 2]).total, 55);
  assert.equal(describePlan([25, 5, 3]).total, 85);
  assert.equal(describePlan([15, 5, 1]).total, 15);
  assert.equal(describePlan([25, 5, 3]).label, '3 × 25 min with 5-min breaks · 85 min total');
});

// Audit B08: "g then g" was advertised for Progress but the second g restarted the sequence.
import {sequenceStep} from '../site-nav.mjs';
test('Keyboard sequences: g then any section key, including g for Progress, within the time window', () => {
  for (const s of SECTIONS.filter(x => !x.hidden)) {
    const first = sequenceStep(null, 'g', 1000);
    assert.equal(first.go, null); assert.equal(first.pending, 1000);
    assert.equal(sequenceStep(first.pending, s.key, 1500).go, s.id, `g then ${s.key}`);
  }
  assert.equal(sequenceStep(sequenceStep(null, 'g', 0).pending, 'g', 500).go, 'progress', 'g g at time 0 still works');
  assert.equal(sequenceStep(1000, 'l', 3000).go, null, 'too slow: no jump');
  assert.equal(sequenceStep(null, 'l', 10).go, null, 'a lone section key does nothing');
  assert.equal(sequenceStep(1000, 'x', 1100).pending, null, 'an unknown key ends the sequence');
});
