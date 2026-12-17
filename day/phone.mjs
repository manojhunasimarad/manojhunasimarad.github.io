// Dinachari: the plan for the Android app (android/), which rings with the app closed and the phone locked.
// The phone keeps repeating rules (so alarms ring for weeks even if Dinachari isn't opened), one-off moments
// (Kitchen prep, cooking timers), and each day's words: the morning briefing, today's cleaning steps, tomorrow's
// food. The app reads it with window.DinachariNative.sync(JSON). Pure: tested in day/tests/phone.test.mjs.

import * as C from './core.mjs';
import { jobsOn, cleanWords, joinAnd } from './clean.mjs';

const { fromMin, toMin } = C;
const ALL = [0, 1, 2, 3, 4, 5, 6];

/** Meals with at least one dish, as "Lunch: chicken pulao". */
function mealLine(day) {
  if (!day) return [];
  return (day.meals || []).filter(m => m.dishes && m.dishes.length).map(m => `${m.name}: ${m.dishes.map(d => d.title).join(' and ')}`);
}
const leaveMinute = r => toMin(r.workStart) - r.commute;

/**
 * input: {
 *   now, today, st (settings, normalised), top3Of(date) → [{t, done}],
 *   mealsOn(date) → Kitchen's day or null, kitchenUsed (bool), prep: Kitchen prep tasks, tonight: Kitchen's
 *   "tonight" text, timers, cleanRecs: [{d, j}], kitchenJobs(date) → [{id, t, s, how}],
 *   nextStudy: text, sleepOpen (bool), reviewed (bool)
 * }
 */
export function buildPlan(input) {
  const { now = Date.now(), today, st } = input;
  const r = st.routine, p = st.phone, rules = [], once = [], days = {};
  const top3Of = input.top3Of || (() => []), mealsOn = input.mealsOn || (() => null), kitchenJobs = input.kitchenJobs || (() => []);
  const prep = (input.prep || []).filter(t => !t.done);

  /* ---------- the repeating rules */
  rules.push({ id: 'wake', kind: 'wake', time: r.wake, days: ALL, title: 'Wake up', mission: 'wake' });
  if (p.leave && r.office.length && r.commute) {
    const at = leaveMinute(r);
    rules.push({ id: 'leave', kind: 'leave', time: fromMin(at - 10), days: r.office, title: 'Leave for the office',
      say: `Leave in 10 minutes, by ${fromMin(at)}. Laptop, charger, ID card, lunch box and water bottle.` });
  }
  if (p.clean) {
    rules.push({ id: 'clean', kind: 'clean', time: p.cleanAt, days: [1, 2, 3, 4, 5], title: 'Cleaning', say: 'Open Dinachari for today’s cleaning.' });
    rules.push({ id: 'clean-we', kind: 'clean', time: p.cleanWeekendAt, days: [0, 6], title: 'Cleaning', say: 'Open Dinachari for today’s cleaning.' });
  }
  if (p.mealPrep) rules.push({ id: 'mealprep', kind: 'mealprep', time: p.mealPrepAt, days: ALL, title: 'Food for tomorrow',
    say: 'Plan tomorrow’s meals in Kitchen and start any soaking tonight.' });
  if (st.tradeAt) rules.push({ id: 'trade', kind: 'trade', time: st.tradeAt, days: ALL, title: 'Trading practice', say: `${st.tradeMins} minutes in Dalal Dojo, on paper.` });
  if (st.remind.review) rules.push({ id: 'review', kind: 'review', time: fromMin(C.reviewMinute(st)), days: ALL, title: 'Review the day',
    say: 'Two minutes in Dinachari: one win, one thing to fix, and tomorrow’s three.' });
  if (st.remind.bedtime) {
    if (st.windDown) rules.push({ id: 'winddown', kind: 'winddown', time: fromMin(C.bedMinute(r) - st.windDown), days: ALL, title: 'Wind down',
      say: `Lights out at ${r.sleep}. Screens away, brush your teeth, and get tomorrow ready.` });
    rules.push({ id: 'bed', kind: 'bed', time: r.sleep, days: ALL, title: 'Lights out', say: 'Phone on charge, away from the bed.' });
  }

  /* ---------- each day's words, for a week */
  for (let i = 0; i < 7; i++) {
    const d = C.addDays(today, i), next = C.addDays(d, 1), day = {}, kind = C.dayKind(r, d);
    const cleanList = jobsOn(d, input.cleanRecs || [], p.cleanOff), kjobs = i < 2 ? kitchenJobs(d) : [];
    const clean = cleanWords(cleanList, kjobs);

    // the morning briefing
    const parts = [];
    parts.push(kind === 'office' ? `Office day: leave by ${fromMin(leaveMinute(r))}.` : kind === 'home' ? `Work from home, from ${r.workStart}.` : 'A day off.');
    if (st.fastDays.includes(C.weekday(d))) parts.push('Fast day: you eat in the evening.');
    const three = top3Of(d).filter(t => !t.done).map(t => t.t);
    if (three.length) parts.push(`${three.length === 1 ? 'Your one thing' : `Your ${three.length} things`} for today: ${joinAnd(three)}.`);
    const meals = mealLine(mealsOn(d));
    if (meals.length) parts.push(meals.join('. ') + '.');
    const soak = prep.filter(t => t.start && C.ymd(new Date(t.start)) === d).map(t => C.shortPrep(t.what));
    if (soak.length) parts.push(`Kitchen prep today: ${joinAnd(soak)}.`);
    if (clean) parts.push(`Cleaning at ${C.isWeekend(d) ? p.cleanWeekendAt : p.cleanAt}: ${joinAnd(cleanList.filter(x => !x.done).map(x => x.job.t.toLowerCase()).concat(kjobs.map(k => (k.s || k.t.split(':')[0]).toLowerCase())))}.`);
    if (i === 0 && input.nextStudy) parts.push(`Study next: ${input.nextStudy}.`);
    parts.push('Lights on, curtains open, and a glass of water.');
    day.brief = parts.join(' ');

    // cleaning: the jobs and their steps; nothing left, no reminder
    if (p.clean) {
      const words = clean ? { say: clean.say, steps: clean.steps } : { skip: true };
      day.clean = words;
      day['clean-we'] = words;
    }

    // tomorrow's food, said the evening before
    if (p.mealPrep && i === 0) {
      const t = mealLine(mealsOn(next)), cut = C.atMinute(next, 12 * 60);
      const tonight = prep.filter(x => (x.start || x.by) && (x.start || x.by) < cut);
      const steps = tonight.map(x => x.what);
      if (input.tonight) steps.push(String(input.tonight));
      let say;
      if (!input.kitchenUsed) say = 'Plan tomorrow’s food in Kitchen From Zero now: two minutes, and you know what to soak tonight.';
      else if (!t.length) say = 'Nothing is planned for tomorrow yet. Open Kitchen and plan tomorrow’s meals now, so you know what to soak tonight.';
      else say = `Tomorrow: ${t.join('. ')}.` + (tonight.length ? ` Tonight: ${joinAnd(tonight.map(x => C.shortPrep(x.what)))}.` : ' Nothing to soak tonight.');
      day.mealprep = steps.length ? { say, steps } : { say };
    }

    // wind-down: what tomorrow needs
    if (st.remind.bedtime && st.windDown) {
      const tk = C.dayKind(r, next);
      day.winddown = { say: `Lights out at ${r.sleep}. Your alarm is at ${r.wake}. ` + (tk === 'office' ? 'Tomorrow is an office day: pack the bag tonight.' : 'Screens away and brush your teeth.') };
    }
    // the review is done, or bedtime already logged: no need to ring today
    if (i === 0 && input.reviewed) day.review = { skip: true };
    if (i === 0 && input.sleepOpen) { day.bed = { skip: true }; day.winddown = { skip: true }; }
    days[d] = day;
  }

  /* ---------- one-off moments */
  if (st.remind.prep) for (const t of prep) {
    if (!t.start || t.start <= now || t.start > now + 48 * 36e5) continue;
    once.push({ id: 'prep:' + t.key, kind: 'prep', at: t.start, title: 'Kitchen prep', say: t.what });
  }
  for (const t of input.timers || []) {
    if (t.up || t.paused) continue;
    const end = C.timerEnd(t);
    if (!end || end <= now) continue;
    const what = t.dish || t.label || 'Your timer';
    once.push({ id: 'timer:' + t.id, kind: 'timer', at: end, title: what, say: `${what} is done.` });
  }

  return {
    v: 1, name: p.name, rules, once, days,
    opts: { wakeTask: p.wakeTask, snooze: p.snooze, check: p.check, voice: p.voice, bedCharge: p.bedCharge }
  };
}

/** The phone's own report (DinachariNative.status()), with words for each thing it may need. */
export function readStatus(json) {
  let s = {};
  try { s = JSON.parse(json || '{}') || {}; } catch {}
  const oem = /xiaomi|redmi|poco|oppo|realme|vivo|iqoo|oneplus|huawei|honor|tecno|infinix|itel|samsung|motorola|asus|nothing/i.test(s.maker || '') ? s.maker : '';
  const checks = [
    { id: 'notif', ok: s.notif !== false, name: 'Notifications', how: 'Allow notifications, or alarms can’t show on the lock screen.' },
    { id: 'exact', ok: s.exact !== false, name: 'Alarms on time', how: 'Allow “Alarms and reminders” for Dinachari.' },
    { id: 'fullscreen', ok: s.fullScreen !== false, name: 'Full-screen alarm', how: 'Allow full-screen notifications, so the alarm opens over the lock screen.' },
    { id: 'battery', ok: s.battery === true, name: 'Battery: no restrictions', how: 'Let Dinachari run without battery limits, so the phone never stops an alarm.' }
  ];
  return { ...s, checks, oem, allOk: checks.every(c => c.ok) };
}

/** What the phone saw since last time, turned into sleep-log changes: [{type: 'wake'|'bed'|'missed', at}]. */
export function eventsToLog(json) {
  let a = [];
  try { a = JSON.parse(json || '[]'); } catch {}
  return (Array.isArray(a) ? a : []).filter(e => e && Number.isFinite(e.at) && ['wake', 'bed', 'missed'].includes(e.k)).map(e => ({ type: e.k, at: e.at, how: e.how || '' }));
}
