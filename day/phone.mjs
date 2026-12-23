// Dinachari: the plan for the Android app (android/), which rings with the app closed and the phone locked.
// The phone keeps repeating rules (so alarms ring for weeks even if Dinachari isn't opened), one-off moments
// (Kitchen prep, cooking timers), and each day's words: the morning briefing, today's cleaning steps, tomorrow's
// food. The app reads it with window.DinachariNative.sync(JSON). Pure: tested in day/tests/phone.test.mjs.

import * as C from './core.mjs';
import { jobsOn, cleanWords, joinAnd } from './clean.mjs';
import { blockReminders, normPlan } from './plan.mjs';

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
  const r = st.routine, p = st.phone, rules = [], once = [], days = {}, pl0 = normPlan(st.plan);
  const top3Of = input.top3Of || (() => []), mealsOn = input.mealsOn || (() => null), kitchenJobs = input.kitchenJobs || (() => []);
  const prep = (input.prep || []).filter(t => !t.done);
  const pl = normPlan(st.plan), dayPlans = pl.on ? (input.dayPlans || []) : [];
  const planned = Object.fromEntries(dayPlans.map(d => [d.plan.date, d]));

  /* ---------- the repeating rules */
  // weekends (days off work) start later when the plan says so
  const lie = pl0.on && toMin(pl0.weekendWake) > toMin(r.wake) && r.workdays.length && r.workdays.length < 7;
  rules.push({ id: 'wake', kind: 'wake', time: r.wake, days: lie ? r.workdays : ALL, title: 'Wake up', mission: 'wake' });
  if (lie) rules.push({ id: 'wake-we', kind: 'wake', time: pl0.weekendWake, days: ALL.filter(d => !r.workdays.includes(d)), title: 'Wake up', mission: 'wake' });
  if (p.leave && r.office.length && r.commute) {
    const at = leaveMinute(r);
    rules.push({ id: 'leave', kind: 'leave', time: fromMin(at - 10), days: r.office, title: 'Leave for the office',
      say: `Leave in 10 minutes, by ${fromMin(at)}. Laptop, charger, ID card, lunch box and water bottle.` });
  }
  if (p.clean && !dayPlans.length) {
    rules.push({ id: 'clean', kind: 'clean', time: p.cleanAt, days: [1, 2, 3, 4, 5], title: 'Cleaning', say: 'Open Dinachari for today’s cleaning.' });
    rules.push({ id: 'clean-we', kind: 'clean', time: p.cleanWeekendAt, days: [0, 6], title: 'Cleaning', say: 'Open Dinachari for today’s cleaning.' });
  }
  // Leaving the office: arms the ride log home (silent; on office days).
  if (dayPlans.length && r.office.length && p.rideLog) rules.push({ id: 'ridehome', kind: 'ridehome', time: pl.officeLeave, days: r.office, title: 'Leaving the office?', say: 'The ride home gets logged when you set off.' });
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
    const d = C.addDays(today, i), next = C.addDays(d, 1), day = {}, dpK = planned[d] && planned[d].plan.kind, kind = dpK && dpK !== 'rest' ? dpK : C.dayKind(r, d);
    const holiday = normPlan(st.plan).holidays.includes(d);
    const cleanList = jobsOn(d, input.cleanRecs || [], p.cleanOff), kjobs = i < 2 ? kitchenJobs(d) : [];
    const clean = cleanWords(cleanList, kjobs);

    // the morning briefing
    const parts = [];
    parts.push(holiday ? 'A holiday: no office today.' : kind === 'office' ? `Office day: leave by ${fromMin(leaveMinute(r))}.` : kind === 'home' ? `Work from home, from ${r.workStart}.` : 'A day off.');
    if (st.fastDays.includes(C.weekday(d))) parts.push('Fast day: you eat in the evening.');
    const three = top3Of(d).filter(t => !t.done).map(t => t.t);
    if (three.length) parts.push(`${three.length === 1 ? 'Your one thing' : `Your ${three.length} things`} for today: ${joinAnd(three)}.`);
    const meals = mealLine(mealsOn(d));
    if (meals.length) parts.push(meals.join('. ') + '.');
    const soak = prep.filter(t => t.start && C.ymd(new Date(t.start)) === d).map(t => C.shortPrep(t.what));
    if (soak.length) parts.push(`Kitchen prep today: ${joinAnd(soak)}.`);
    const dp = planned[d] && planned[d].plan, cb = dp && dp.blocks.find(b => b.kind === 'clean' && b.mins > 0);
    if (dp && dp.kind === 'rest') parts.push('A day off from the plan: no study owed today.');
    if (dp && dp.studyTotal) parts.push(`Study today: ${Math.round(dp.studyTotal / 6) / 10} hours, the first block at ${fromMin(dp.blocks.find(b => b.kind === 'study' && b.mins > 0).start)}.`);
    if (kind === 'office' && input.commute) parts.push(input.commute);
    if (clean && (!dp || cb)) parts.push(`Cleaning at ${cb ? fromMin(cb.start) : C.isWeekend(d) ? p.cleanWeekendAt : p.cleanAt}: ${joinAnd(cleanList.filter(x => !x.done).map(x => x.job.t.toLowerCase()).concat(kjobs.map(k => (k.s || k.t.split(':')[0]).toLowerCase())))}.`);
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
    // the day plan: when you should be home, and the late versions the phone applies when it happens
    if (planned[d]) {
      const dp2 = planned[d];
      if (dp2.plan.home != null) day.home = dp2.plan.home;
      if (dp2.late && dp2.late.length) day.late = dp2.late;
      if (dp2.lateHome && dp2.lateHome.length) day.lateHome = dp2.lateHome;
      if (dp2.plan.kind === 'rest') for (const id of ['leave', 'mealprep', 'review', 'trade', 'ridehome']) day[id] = { skip: true };
      if (dp2.plan.sleepIn) { day.wake = { time: fromMin(dp2.plan.wake0) }; day['wake-we'] = { time: fromMin(dp2.plan.wake0) }; }
      else if (holiday && dp2.plan.wake0 !== toMin(r.wake)) day.wake = { time: fromMin(dp2.plan.wake0) };   // a weekday holiday: the weekend wake-up
    }
    days[d] = day;
  }
  for (const dp of dayPlans) for (const rem of blockReminders(dp.plan)) if (rem.at > now) once.push(rem);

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
    opts: { wakeTask: p.wakeTask, snooze: p.snooze, check: p.check, voice: p.voice, bedCharge: p.bedCharge, rideLog: p.rideLog }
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
  if (s.v2) checks.push(
    { id: 'background', optional: true, ok: s.bgLocation === true, name: 'Location: allow all the time', how: 'For the ride log to start by itself when you leave. Without it, tap “Log the ride” on the reminder.' },
    { id: 'usage', optional: true, ok: s.usage === true, name: 'Usage access', how: 'To show reels and YouTube time next to study time. Dinachari only reads it.' });
  return { ...s, checks, oem, allOk: checks.filter(c => !c.optional).every(c => c.ok) };
}

/** What the phone saw since last time, turned into sleep-log changes: [{type: 'wake'|'bed'|'missed', at}]. */
export function eventsToLog(json) {
  let a = [];
  try { a = JSON.parse(json || '[]'); } catch {}
  return (Array.isArray(a) ? a : []).filter(e => e && Number.isFinite(e.at) && ['wake', 'bed', 'missed', 'focus', 'focus-missed', 'focus-stopped', 'ride', 'late'].includes(e.k))
    .map(e => ({ ...e, type: e.k, how: e.how || '' }));
}
