// Dinachari: the day as time blocks, fitted to the time you actually have.
//
// Each kind of day (office, work from home, weekend, a day off) is a sequence of blocks with an ideal length, a
// minimum and a priority. The blocks are fitted between fixed anchors: wake-up and leaving for the office, then
// getting home and lights out. Late (woke at 06:40, home at 18:10), the same fitting runs from the real time:
// the workout goes first, then short things shrink, study shrinks last; study that doesn't fit moves to the night
// block (up to 30 minutes, taken from free time) and the rest to Saturday's catch-up. The phone gets the plan and
// a few "late" versions of the morning and evening, so it can say what changed the moment the alarm stops.
// Pure: tested in day/tests/plan.test.mjs.

import * as C from './core.mjs';
import { tracksFor, INTENSITY, TRACKS } from './goals.mjs';
import { jobsOn, joinAnd } from './clean.mjs';
import { foodFor, BODY } from './care.mjs';

const { toMin, fromMin } = C;

export const DEFAULT_PLAN = Object.freeze({ on: true, intensity: 'push', officeLeave: '16:00', homeCommute: 80, weekendWake: '07:00', move: true, moveMins: 20,
  read: true, readMins: 25, free: 45, a2zBase: 0, a2zPerWeek: 20, blockMins: {}, blockOff: {},
  morningCook: [1, 4, 0],   // mornings you cook with your friends: office days and Sunday; work-from-home mornings stay for DSA
  lateEatOut: true,         // home late: study stays, no cooking, eat out
  holidays: ['2026-12-25'], // office holidays: planned like a weekend day
  rideAudio: true });       // a lecture or podcast on the ride (helmet speaker)
export function normPlan(p) {
  const d = { ...DEFAULT_PLAN, ...(p && typeof p === 'object' ? p : {}) };
  d.on = d.on !== false; d.move = d.move !== false; d.read = d.read !== false; d.chosen = d.chosen === true;
  if (!INTENSITY[d.intensity]) d.intensity = 'push';
  if (!Number.isFinite(toMin(d.officeLeave))) d.officeLeave = DEFAULT_PLAN.officeLeave;
  const lim = (v, a, b, def) => Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : def;
  d.moveMins = lim(d.moveMins, 5, 60, 20); d.readMins = lim(d.readMins, 10, 60, 25); d.free = lim(d.free, 15, 120, 45);
  d.a2zBase = lim(d.a2zBase, 0, 474, 0); d.a2zPerWeek = lim(d.a2zPerWeek, 3, 70, 20);
  d.homeCommute = lim(d.homeCommute, 10, 180, 80);
  if (!Number.isFinite(toMin(d.weekendWake))) d.weekendWake = DEFAULT_PLAN.weekendWake;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  d.blockMins = Object.fromEntries(Object.entries(obj(d.blockMins)).filter(([, v]) => Number.isFinite(+v) && +v >= 10 && +v <= 180).map(([k, v]) => [k, Math.round(+v)]));
  d.blockOff = Object.fromEntries(Object.entries(obj(d.blockOff)).filter(([, v]) => v === true));
  d.morningCook = [...new Set((Array.isArray(d.morningCook) ? d.morningCook : DEFAULT_PLAN.morningCook).map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
  d.lateEatOut = d.lateEatOut !== false; d.rideAudio = d.rideAudio !== false;
  d.holidays = [...new Set((Array.isArray(d.holidays) ? d.holidays : DEFAULT_PLAN.holidays).map(String).filter(x => /^\d{4}-\d\d-\d\d$/.test(x)))].sort().slice(-40);
  return d;
}

/* Moving, built up step by step: home bodyweight on office mornings, outside on the other days, and on weekends the
   next step to try (a pool, then a class). Change pl.move or the minutes in Settings. */
export function moveNote(date, kind) {
  const wd = C.weekday(date);
  if (kind === 'office') return 'At home, 3 rounds: 15 squats, 10 push-ups, a 30-second plank, 1 minute of skipping.';
  if (wd === 6) return 'Walk or jog outside for 30 minutes. This weekend’s step: find the nearest swimming pool (timings, fees, a beginners’ slot).';
  if (wd === 0) return 'An easy 30-minute walk. Next step after swimming: look up a jiu-jitsu, boxing or taekwondo class near Marathahalli and book a free trial.';
  return 'Walk or jog outside for 30 minutes, in daylight.';
}
const RIDE_AUDIO = 'A lecture or podcast for the GenAI track, through a helmet speaker at low volume. Never earphones; pause it in heavy traffic or rain.';

/** A block: ideal length, the least it can shrink to (0: it can be dropped), and priority (3 shrinks first). */
const blk = (id, kind, title, ideal, o = {}) => ({ id, kind, title, ideal, min: o.min ?? ideal, max: o.max ?? ideal, prio: o.prio ?? 1, ...o });

/** Fit blocks into [start, end): shrink by priority (3, then 2, then 1) towards each minimum; spare time goes to the
    blocks that can grow (grow: 1 first). over: minutes that still don't fit. */
export function fit(list, start, end) {
  const win = Math.max(0, end - start), bl = list.map(b => ({ ...b, mins: b.ideal }));
  let total = bl.reduce((n, b) => n + b.mins, 0);
  for (const p of [3, 2, 1]) {
    for (const b of bl.filter(x => x.prio === p).reverse()) {
      if (total <= win) break;
      const cut = Math.min(b.mins - b.min, total - win);
      if (cut > 0) { b.mins -= cut; total -= cut; }
    }
  }
  if (total > win) {                       // still too long: study can go too (it becomes catch-up time)
    for (const b of bl.filter(x => x.kind === 'study').reverse()) {
      if (total <= win) break;
      let cut = Math.min(b.mins, total - win);
      if (b.mins - cut < Math.min(b.min, 20)) cut = b.mins;       // a 10-minute study block is not worth having
      b.mins -= cut; total -= cut;
    }
  }
  if (total < win) {                       // a dropped study block left room: give the others back their time
    for (const p of [1, 2, 3]) for (const b of bl.filter(x => x.prio === p && x.mins > 0 && x.mins < x.ideal)) {
      const add = Math.min(b.ideal - b.mins, win - total); b.mins += add; total += add;
    }
  }
  if (total < win) {
    for (const b of bl.filter(x => x.grow && x.mins > 0).sort((a, z) => a.grow - z.grow)) {
      const add = Math.min(b.max - b.mins, win - total);
      if (add > 0) { b.mins += add; total += add; }
    }
  }
  let t = start;
  const blocks = bl.map(b => {
    if (b.mins <= 0) return { ...b, mins: 0, dropped: true, start: t, end: t };
    const o = { ...b, start: t, end: t + b.mins }; t += b.mins; return o;
  });
  return { blocks, over: Math.max(0, total - win), spare: Math.max(0, win - total) };
}

const studyLost = blocks => blocks.filter(b => b.kind === 'study').reduce((n, b) => n + Math.max(0, b.ideal - b.mins), 0);

/**
 * The plan for one date.
 * input: { date, st (settings), wakeAt / homeAt (minutes, when known: the real wake-up and arrival), skips: block
 *   ids, off: {reason} for a day off, cleanRecs, catchUp (Saturday: study minutes owed this week) }
 */
export function dayPlan({ date, st, wakeAt = null, homeAt = null, skips = [], off = null, cleanRecs = [], catchUp = 0, homeCommute = null, intensity = null }) {
  const r = st.routine, pl = normPlan(st.plan), I = INTENSITY[intensity || pl.intensity] || INTENSITY[pl.intensity], wd = C.weekday(date);
  const kind = off ? 'rest' : pl.holidays.includes(date) ? 'off' : C.dayKind(r, date), fast = (st.fastDays || []).includes(wd);
  const holiday = kind === 'off' && pl.holidays.includes(date);
  const W0 = off && off.sleepIn ? toMin(r.wake) + 90 : kind === 'off' ? Math.max(toMin(r.wake), toMin(pl.weekendWake)) : toMin(r.wake);
  const W = wakeAt ?? W0, S = Math.max(C.bedMinute(r), W + 60);
  const ride = homeCommute ?? pl.homeCommute;                 // the evening ride is slower than the morning one
  const ws = toMin(r.workStart), we = toMin(r.workEnd), L = ws - r.commute, leaveOffice = toMin(pl.officeLeave);
  const tr0 = tracksFor(date), tr = kind === 'off' && !Array.isArray(tr0) ? ['paper', 'job', 'dsa'] : tr0;   // a weekday holiday studies like a Saturday
  const food = foodFor(date, st.food, st.fastDays), skip = new Set(skips);
  const cl = jobsOn(date, cleanRecs, (st.phone && st.phone.cleanOff) || {}).filter(j => !j.done);
  const cleanMins = cl.reduce((n, j) => n + j.job.mins, 0);
  const study = (id, track, ideal, o = {}) => blk(id, 'study', TRACKS[track].short, ideal, { track, down: true, note: TRACKS[track].how, ...o });
  // a block you shortened or turned off when Dinachari asked (pl.blockMins, pl.blockOff)
  const own = b => !b ? b : pl.blockOff[b.id] ? null : pl.blockMins[b.id] ? { ...b, ideal: pl.blockMins[b.id], min: Math.min(b.min, pl.blockMins[b.id]), max: Math.max(pl.blockMins[b.id], Math.min(b.max, pl.blockMins[b.id] + 15)) } : b;
  const keep = list => list.map(own).filter(b => b && !skip.has(b.id));
  const skipped = list => list.filter(b => b && skip.has(b.id)).map(b => ({ ...b, mins: 0, skipped: true }));
  const fixedB = (id, k, title, s, e, o = {}) => ({ id, kind: k, title, start: s, end: e, mins: e - s, ideal: e - s, min: e - s, max: e - s, prio: 0, fixedTime: true, ...o });
  const out = [];
  let over = 0, lost = 0;

  const cleanB = cleanMins ? blk('clean', 'clean', 'Clean: ' + cl.map(j => j.job.t.toLowerCase()).join('; '), cleanMins,
    { min: Math.min(10, cleanMins), prio: 2, steps: cl.flatMap(j => j.job.steps), jobs: cl.map(j => j.job.id) }) : null;
  const orderB = food.order ? blk('order', 'order', food.order.title, 15, { min: 10, prio: 1, say: food.order.say, steps: food.order.steps }) : null;

  const batchEve = !!(food.batch && food.batch.at === null), friday = wd === 5, office = kind === 'office';
  const cookAm = !fast && kind !== 'rest' && pl.morningCook.includes(wd);
  // home late and the study would shrink: keep the study, skip the cooking, eat out (pl.lateEatOut)
  const evening = (start, carry, onTimeStart) => {
    const normal = eveningFit(start, carry, false);
    const late = onTimeStart != null && start - onTimeStart >= 15 && pl.lateEatOut && !batchEve;
    // only when the planned study itself would be cut (less extra time is not a reason to skip cooking)
    const res = late && studyLost(normal.res.blocks) > 5 ? eveningFit(start, carry, true) : normal;
    out.push(...res.res.blocks, ...skipped(res.list)); over += res.res.over;
    return { lostEve: studyLost(res.res.blocks), taken: res.take };
  };
  const eveningFit = (start, carry, eatOut) => {
    // after the office: lighter; Friday: one block, then the weekend starts; batch-cook evening: no night block
    const pmIdeal = office ? I.office[0] : batchEve || friday ? Math.min(I.pm, 45) : I.pm, night0 = friday || batchEve ? 0 : office ? I.office[1] : I.night;
    const take = night0 ? Math.min(carry, 30) : 0, nightIdeal = night0 + take;
    const list0 = [{ id: 'study-pm' }, { id: 'study-night' }, { id: 'clean' }, { id: 'read' }];
    const list = [
      // after the office and a long ride: tea and 20 minutes off your feet before anything else
      office ? blk('fresh-pm', 'fresh', 'Tea and rest', 30, { min: 20, prio: 1, note: 'Tea, and 20 minutes off your feet (no reels: they don’t rest you). Then: ' + BODY.home })
        : blk('fresh-pm', 'fresh', 'Freshen up', 10, { min: 10, prio: 1, note: BODY.home }),
      batchEve ? blk('batch', 'cook', 'Batch cook', food.batch.mins, { min: 60, prio: 1, say: food.batch.say, steps: food.batch.steps }) : null,
      batchEve ? blk('dinner', 'meal', 'Dinner with the house: fresh from the batch', 30, { min: 20, prio: 1 }) : null,
      study('study-pm', tr.pm, pmIdeal, { min: eatOut ? pmIdeal : 30, max: pmIdeal + 15, prio: 1 }),
      orderB && food.order.at >= start - 60 ? orderB : null,
      batchEve || fast || eatOut ? null : blk('cook', 'cook', 'Cook: reheat and make rotis', 30, { min: 20, prio: 1, note: 'Reheat the batch food until steaming hot; make rotis or rice fresh.' }),
      batchEve ? null : eatOut ? blk('dinner', 'meal', fast ? 'Fast day: your one meal, eaten out' : 'Eat out tonight: no cooking', 35, { min: 25, prio: 1, eatOut: true,
          note: 'Pick protein and not fried: tandoori or grilled chicken, egg bhurji, dal and rice, or a thali. Tonight’s batch box becomes tomorrow’s lunch.' })
        : fast ? blk('dinner', 'meal', 'Fast day: your one meal, with the house', 40, { min: 25, prio: 1, note: 'From the batch, reheated; fruit or curd with it. Eat slowly.' })
        : blk('dinner', 'meal', 'Dinner with the house', 30, { min: 20, prio: 1, note: 'Then a 10-minute walk outside: it helps digestion and sleep.' }),
      cleanB,
      nightIdeal ? study('study-night', tr.night, nightIdeal, { min: eatOut ? nightIdeal : 15, max: nightIdeal + 30, prio: eatOut ? 1 : 2, grow: 2, carried: take }) : null,
      blk('free', 'free', friday ? 'Friday evening: yours' : 'Free time', Math.max(15, pl.free - take), { min: 15, max: friday || list0.some(b => b && skip.has(b.id)) ? 180 : 75, prio: 3, grow: 1, note: 'Friends, a show, reels if you want. Enjoying it is part of the plan.' }),
      blk('review', 'review', 'Review and plan tomorrow', 15, { min: 5, prio: 1, note: 'One win, one thing to fix, tomorrow’s three; check tomorrow’s food and bag.' }),
      pl.read ? blk('read', 'read', 'Read a book, not for study', pl.readMins, { min: 10, max: pl.readMins + 15, prio: 2, grow: 3, note: 'Phone away. ' + BODY.night }) : null
    ];
    return { res: fit(keep(list), start, S), list, take };
  };

  let carried = 0, H = null;
  if (kind === 'rest') {
    const list = [blk('fresh', 'fresh', 'Freshen up', 15, { min: 10 }), blk('breakfast', 'meal', 'Breakfast', 30, { min: 15 }),
      blk('rest', 'free', `Rest${off.reason ? ': ' + off.reason : ''}`, 120, { min: 30, max: 900, grow: 1, prio: 3, note: 'A day off from the plan: no study owed, no streak broken.' }),
      blk('cook', 'cook', 'Eat something proper', 30, { min: 15 }), blk('dinner', 'meal', 'Dinner', 30, { min: 15 }),
      blk('review', 'review', 'Plan tomorrow', 10, { min: 5 })];
    const res = fit(list, W, S); out.push(...res.blocks);
  } else if (kind === 'off') {
    // weekends: meals at clock times (lunch 13:00, dinner 19:30), study in the morning and afternoon, evenings free
    const we3 = I.we, lunch = Math.max(13 * 60, W + 240), dinner = Math.max(19 * 60 + 30, lunch + 300);
    const morning = [
      blk('fresh', 'fresh', 'Freshen up', 15, { min: 10, note: 'Water, brush, curtains open.' }),
      pl.move ? blk('move', 'move', 'Move', pl.moveMins + 10, { min: 0, prio: 3, note: moveNote(date, 'off') }) : null,
      blk('bath', 'care', 'Bath', 20, { min: 12, prio: 2, note: BODY.bath }),
      cookAm ? blk('breakfast', 'meal', 'Cook breakfast with your friends', 40, { min: 25, prio: 2, note: 'Slow and together: dosa, parathas, egg bhurji. Make extra for the lunch boxes.' })
        : blk('breakfast', 'meal', 'Breakfast', 25, { min: 15, prio: 2 }),
      orderB,
      food.batch ? blk('batch', 'cook', 'Batch cook', food.batch.mins, { min: 60, prio: 1, say: food.batch.say, steps: food.batch.steps }) : null,
      study('study-1', tr[0], we3[0] + Math.min(catchUp, 60), { min: 60, max: we3[0] + 60, prio: 1, grow: 2, catchUp: Math.min(catchUp, 60) }),
      blk('free-am', 'free', 'Your morning', 15, { min: 0, max: 240, prio: 3, grow: 1 })
    ];
    const afternoon = [
      blk('nap', 'free', 'Rest or a 20-minute nap', 30, { min: 0, prio: 3 }),
      holiday ? null : study('study-2', tr[1], we3[1], { min: 45, max: we3[1] + 30, prio: 1, grow: 2 }),     // a festival keeps two blocks, not three
      cleanB,
      study('study-3', tr[2], we3[2], { min: 30, max: we3[2] + 30, prio: 2, grow: 3 }),
      blk('free', 'free', 'Free afternoon', 90, { min: 30, max: 300, prio: 3, grow: 1, note: 'Friends, outside, a film. Enjoying it is part of the plan.' })
    ];
    const evening = [
      blk('cook', 'cook', 'Cook: reheat and make rotis', 30, { min: 20, prio: 1 }),
      blk('dinner', 'meal', 'Dinner with the house', 30, { min: 20, prio: 1 }),
      wd === 0 ? blk('week', 'review', 'Plan the week', 20, { min: 10, prio: 1, note: 'The week’s food, the three goals, anything unusual (travel, deadlines).' }) : null,
      blk('free-eve', 'free', 'Evening with the house', 45, { min: 15, max: 240, prio: 3, grow: 1, note: 'A film, a walk, a call home.' }),
      blk('review', 'review', 'Review and plan tomorrow', 10, { min: 5, prio: 1 }),
      pl.read ? blk('read', 'read', 'Read a book, not for study', pl.readMins, { min: 10, max: pl.readMins + 20, prio: 2, grow: 2, note: 'Phone away. ' + BODY.night }) : null
    ];
    const a = fit(keep(morning), W, lunch), b = fit(keep(afternoon), lunch + 40, dinner - 30), c = fit(keep(evening), dinner - 30, S);
    out.push(...a.blocks, ...skipped(morning), fixedB('lunch', 'meal', 'Lunch with the house', lunch, lunch + 40), ...b.blocks, ...skipped(afternoon), ...c.blocks, ...skipped(evening));
    over += a.over + b.over + c.over;
    lost += studyLost(a.blocks) + studyLost(b.blocks);
  } else {
    const mEnd = office ? L : ws;
    const morning = [
      blk('fresh', 'fresh', 'Freshen up', 15, { min: 10, prio: 1, note: 'Water, brush, curtains open: daylight helps you wake up.' }),
      study('study-am', tr.am, I.am + (office ? 0 : 15), { min: 20, max: I.am + (office ? 15 : 30), prio: 1, grow: 2 }),
      pl.move ? blk('move', 'move', 'Move', pl.moveMins + (office ? 0 : 10), { min: 0, prio: 3, note: moveNote(date, kind) }) : null,
      cookAm ? blk('cook-am', 'cook', 'Cook with your friend: breakfast and the lunch box', 30, { min: 25, prio: 1, note: 'Something quick and fresh: eggs, poha, upma or parathas; the lunch box can come from the batch.' }) : null,
      blk('bath', 'care', 'Bath', 20, { min: 12, prio: 2, note: BODY.bath }),
      blk('breakfast', 'meal', fast ? 'Fast day: pack fruit and water' : cookAm ? (office ? 'Breakfast, then pack the box' : 'Breakfast') : office ? 'Breakfast and pack lunch' : 'Breakfast', fast || cookAm ? 10 : 20,
        { min: 10, prio: 2, note: fast || cookAm ? undefined : 'No cooking this morning: overnight oats made last night (oats, milk or curd, peanut butter, honey, nuts), or a batch box.' }),
      office ? blk('leave', 'leave', 'Ready to leave', 10, { min: 5, prio: 1, note: BODY.leave }) : null
    ];
    let res = fit(keep(morning), W, mEnd);
    if (res.over > 0 && cookAm) {           // too late to cook as well: your friend cooks, you eat at the office
      const i = morning.findIndex(b => b && b.id === 'cook-am');
      morning[i] = null;
      res = fit(keep(morning), W, mEnd);
    }
    out.push(...res.blocks, ...skipped(morning)); over += res.over;
    const lostAm = studyLost(res.blocks) + morning.filter(b => b && b.kind === 'study' && skip.has(b.id)).reduce((n, b) => n + b.ideal, 0);
    if (office) {
      out.push(fixedB('ride', 'ride', 'Ride to the office', L, ws, pl.rideAudio ? { note: RIDE_AUDIO } : {}));
      out.push(fixedB('work', 'work', 'Office', ws, leaveOffice));
      out.push(fixedB('ride-home', 'ride', 'Ride home', leaveOffice, leaveOffice + ride, pl.rideAudio ? { note: RIDE_AUDIO } : {}));
      H = homeAt ?? leaveOffice + ride;
    } else {
      if (ws < 780 && we > 810) {
        out.push(fixedB('work', 'work', 'Work', ws, 780));
        out.push(fixedB('lunch', 'meal', 'Lunch and a 10-minute walk', 780, 810, { note: 'Reheat from the batch; walk after eating.' }));
        out.push(fixedB('work-2', 'work', 'Work', 810, we));
      } else out.push(fixedB('work', 'work', 'Work', ws, we));
      H = homeAt ?? we;
    }
    const e = evening(Math.max(H, mEnd), lostAm, homeAt != null ? Math.max(office ? leaveOffice + ride : we, mEnd) : null);
    carried = e.taken;
    lost += lostAm - e.taken + e.lostEve;
  }
  out.sort((a, b) => a.start - b.start || (a.dropped ? 1 : 0) - (b.dropped ? 1 : 0));
  const studyMins = {};
  for (const b of out) if (b.kind === 'study' && b.mins > 0) studyMins[b.track] = (studyMins[b.track] || 0) + b.mins;
  return { date, kind, fast, sleepIn: !!(off && off.sleepIn), blocks: out, over, lost: Math.max(0, lost), carried, wake: W, wake0: W0, sleep: S, leave: kind === 'office' ? L : null, home: H, studyMins,
    studyTotal: Object.values(studyMins).reduce((a, b) => a + b, 0) };
}

/** The block happening at a minute of the day, and the next one. */
export function nowNext(plan, minute) {
  const live = plan.blocks.filter(b => b.mins > 0);
  return { now: live.find(b => b.start <= minute && minute < b.end) || null, next: live.find(b => b.start > minute) || null };
}

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
/** What changed between the plan and a late version of it, in words the phone can say. */
export function lateWords(base, alt, minutes, where = 'up') {
  const parts = [`You’re ${where === 'up' ? 'up' : 'home'} ${minutes} minutes late, so the plan has changed.`];
  const by = Object.fromEntries(alt.blocks.map(b => [b.id, b])), changes = [];
  let eatOut = false;
  const since = where === 'up' ? alt.wake : alt.home;
  for (const b of base.blocks) {
    if (b.fixedTime || b.dropped || b.skipped || b.kind === 'free' || b.start < (where === 'up' ? base.wake : base.home)) continue;   // less free time is not news
    if (where === 'up' && base.home != null && b.start >= base.home) continue;     // the morning only
    const a = by[b.id];
    if (!a && b.id === 'cook' && alt.blocks.some(x => x.eatOut)) eatOut = true;
    else if (!a && b.id === 'cook-am') changes.push('no cooking this morning: tell your friend');
    else if (!a || a.dropped || a.mins === 0) changes.push(`no ${b.kind === 'study' ? b.title + ' block' : b.title.toLowerCase()}`);
    else {                                    // a cut below the plan, not below the spare minutes it grew into
      const planned = Math.min(b.mins, b.ideal);
      if (a.mins < planned - (b.kind === 'study' ? 9 : 7)) changes.push(`${b.kind === 'study' ? b.title : b.title.toLowerCase()} ${a.mins} minutes instead of ${planned}`);
    }
  }
  if (eatOut) parts.push('No cooking tonight, so your study stays: eat out, and tonight’s batch box becomes tomorrow’s lunch.');
  if (changes.length) parts.push(cap(joinAnd(changes)) + '.');
  if (alt.carried - base.carried >= 5) parts.push(`${alt.carried - base.carried} minutes of study move to tonight’s block.`);
  if (alt.lost - base.lost >= 5) parts.push(`${alt.lost - base.lost} minutes go to Saturday’s catch-up.`);
  if (where === 'up' && alt.kind === 'office') parts.push(alt.over > 0 ? `Even so, you’ll leave about ${alt.over} minutes late: eat breakfast at the office.` : `Leave by ${fromMin(alt.leave)}.`);
  if (since != null && changes.length === 0 && !eatOut && alt.lost - base.lost < 5) return '';      // still fits: nothing to say
  return parts.join(' ');
}

/** Study planned so far this week (Monday to now) against what was done: what you owe, per goal. */
export function weekLedger({ today, minute, plans, done = [], since = '' }) {
  const mon0 = C.addDays(today, -((C.weekday(today) + 6) % 7)), mon = since > mon0 ? since : mon0;   // nothing is owed from before the plan began
  const planned = {}, got = {};
  for (const p of plans) {
    if (p.date < mon || p.date > today || p.kind === 'rest') continue;
    for (const b of p.blocks) if (b.kind === 'study' && b.mins > 0 && (p.date < today || b.end <= minute)) {
      const t = b.track === 'revise' ? 'dsa' : b.track;
      planned[t] = (planned[t] || 0) + b.mins;
    }
  }
  for (const f of done) if (f.d >= mon && f.d <= today) { const t = f.track === 'revise' ? 'dsa' : (f.track || 'job'); got[t] = (got[t] || 0) + (+f.mins || 0); }
  const tracks = ['dsa', 'job', 'paper'].map(t => ({ track: t, planned: planned[t] || 0, done: got[t] || 0, owe: Math.max(0, (planned[t] || 0) - (got[t] || 0)) }));
  return { from: mon, tracks, planned: tracks.reduce((n, t) => n + t.planned, 0), done: tracks.reduce((n, t) => n + t.done, 0), owe: tracks.reduce((n, t) => n + t.owe, 0) };
}

/** The phone's reminders for a plan: each study block (the phone counts it while face down), moving, cooking,
    ordering, cleaning and reading. ids stay the same when the plan shifts, so a late version can move them. */
export function blockReminders(plan) {
  const out = [];
  for (const b of plan.blocks) {
    if (b.mins <= 0 || b.fixedTime || !['study', 'move', 'cook', 'order', 'clean', 'read'].includes(b.kind)) continue;
    if (b.kind === 'cook' && b.id === 'cook') continue;              // daily reheating needs no alarm
    const at = C.atMinute(plan.date, b.start);
    const say = b.kind === 'study' ? `${TRACKS[b.track].name}, ${b.mins} minutes. Put the phone face down to start.${b.carried ? ` That includes ${b.carried} minutes moved from the morning.` : ''}`
      : b.say || `${b.title}, ${b.mins} minutes.${b.note ? ' ' + b.note : ''}`;
    out.push({ id: `block:${plan.date}:${b.id}`, kind: b.kind === 'study' ? 'study' : 'block', at, title: b.kind === 'study' ? `Study: ${b.title}` : b.title, say,
      steps: b.steps || (b.kind === 'study' ? [TRACKS[b.track].how] : undefined), mission: b.kind === 'study' ? 'focus' : '', track: b.track || '', mins: b.mins });
  }
  return out;
}

/** Late versions for the phone: if the wake-up (or getting home) is this many minutes late, these reminders move
    or go, and this is what to say. */
export function lateVariants(input, base, where = 'up') {
  const ids = new Set(blockReminders(base).map(r => r.id));
  return [15, 30, 45, 60, 90].map(m => {
    const alt = dayPlan({ ...input, ...(where === 'up' ? { wakeAt: base.wake0 + m } : { homeAt: base.home + m }) });
    const now = Object.fromEntries(blockReminders(alt).map(r => [r.id, r.at])), moves = {};
    for (const id of ids) { const a = now[id] ?? null; moves[id.split(':').pop()] = a; }
    return { min: m, say: lateWords(base, alt, m, where), moves };
  });
}
