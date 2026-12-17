// Dinachari: when the plan and your days disagree, it asks instead of guessing. Each question comes from what
// actually happened lately (when you got up, when you got home, which blocks didn't happen), offers a few concrete
// changes, and is not asked again for a week once answered. Answers change the plan's settings, nothing else.
// Pure: tested in day/tests/plan.test.mjs.

import * as C from './core.mjs';
import { normPlan } from './plan.mjs';

const { toMin, fromMin } = C;
const median = xs => { const a = [...xs].sort((p, q) => p - q); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
const round15 = m => Math.round(m / 15) * 15;

/**
 * input: { today, st, wakes: [{d, min}] (when you got up, on work days), homes: [{d, min}] (when you got home, on
 * office days), misses: [{d, b, title, ideal, kind}] (blocks skipped or never started), over: minutes today's plan
 * doesn't fit by, answered: {id: date answered} }
 * → [{ id, title, text, options: [{ label, patch?: {plan?, routine?}, done }] }], the most useful first.
 */
export function doubts({ today, st, wakes = [], homes = [], misses = [], over = 0, answered = {} }) {
  const r = st.routine, pl = normPlan(st.plan), out = [];
  const fresh = id => !answered[id] || answered[id] <= C.addDays(today, -7);
  const week = d => d > C.addDays(today, -8) && d <= today;

  // getting home later than planned on office days
  const plannedHome = toMin(pl.officeLeave) + pl.homeCommute;
  const lateHomes = homes.filter(h => h.d > C.addDays(today, -10) && h.d <= today && h.min - plannedHome >= 20);
  if (lateHomes.length >= 3 && fresh('late-home')) {
    const m = round15(median(lateHomes.map(h => h.min))), earlier = toMin(pl.officeLeave) - 30;
    out.push({ id: 'late-home', title: 'Getting home later than planned',
      text: `On ${lateHomes.length} office days you got home around ${fromMin(m)}, not ${fromMin(plannedHome)}. Every evening then starts late and the plan keeps shrinking.`,
      options: [
        { label: `Plan evenings from ${fromMin(m)}`, patch: { plan: { homeCommute: Math.max(10, m - toMin(pl.officeLeave)) } }, done: `Evenings now start at ${fromMin(m)}.` },
        { label: `Leave the office at ${fromMin(earlier)} to beat the traffic`, patch: { plan: { officeLeave: fromMin(earlier) } }, done: `Leaving at ${fromMin(earlier)} on office days.` },
        { label: 'Keep it as it is', done: 'Keeping the plan.' }
      ] });
  }

  // getting up late on work days
  const wake0 = toMin(r.wake), lateWakes = wakes.filter(w => week(w.d) && w.min - wake0 >= 20);
  if (lateWakes.length >= 3 && fresh('late-wake')) {
    const m = round15(median(lateWakes.map(w => w.min))), sleep = toMin(r.sleep) - 30;
    out.push({ id: 'late-wake', title: 'Mornings are slipping',
      text: `${lateWakes.length} work days this week you got up around ${fromMin(m)} instead of ${r.wake}. A plan you can’t keep teaches you to ignore it.`,
      options: [
        { label: `Lights out 30 minutes earlier (${fromMin(sleep)})`, patch: { routine: { sleep: fromMin(sleep) } }, done: `Lights out at ${fromMin(sleep)} from tonight.` },
        { label: `Make ${fromMin(m)} the wake-up`, patch: { routine: { wake: fromMin(m) } }, done: `Wake-up at ${fromMin(m)} from tomorrow.` },
        { label: `Keep ${r.wake}: I’ll try again`, done: `Keeping ${r.wake}. The phone stays strict.` }
      ] });
  }

  // a block that keeps not happening
  const byBlock = {};
  for (const m of misses) if (week(m.d)) (byBlock[m.b] || (byBlock[m.b] = [])).push(m);
  for (const [b, list] of Object.entries(byBlock).sort((a, z) => z[1].length - a[1].length)) {
    if (list.length < 3 || !fresh('miss:' + b) || pl.blockOff[b]) continue;
    const m = list[list.length - 1], short = Math.max(20, Math.round((m.ideal || 40) / 2 / 5) * 5);
    out.push({ id: 'miss:' + b, title: `${m.title || 'A block'} keeps not happening`,
      text: `It didn’t happen ${list.length} times this week. Smaller and done beats big and skipped.`,
      options: [
        { label: `Make it ${short} minutes`, patch: { plan: { blockMins: { ...pl.blockMins, [b]: short } } }, done: `${m.title}: ${short} minutes from now on.` },
        { label: 'Turn it off for now', patch: { plan: { blockOff: { ...pl.blockOff, [b]: true } } }, done: `${m.title} is off. Turn it back on in Settings when you’re ready.` },
        { label: 'Keep it', done: 'Keeping it.' }
      ] });
    break;                                            // one block at a time
  }

  // today doesn't fit
  if (over >= 15 && fresh('over')) {
    out.push({ id: 'over', title: 'Today doesn’t fit',
      text: `About ${over} minutes too much for the time there is.`,
      options: [
        pl.intensity !== 'steady' ? { label: 'A lighter week: Steady', patch: { plan: { intensity: 'steady', chosen: true } }, done: 'Steady for now: less study, every day.' } : null,
        pl.move ? { label: 'No morning workout for now', patch: { plan: { move: false } }, done: 'Workout off; walk after lunch instead.' } : null,
        { label: 'Keep it', done: 'Keeping it.' }
      ].filter(Boolean) });
  }
  return out;
}

/** Settings after an answer: plan and routine fields merged in. */
export function applyAnswer(st, patch = {}) {
  return { ...st, plan: { ...(st.plan || {}), ...(patch.plan || {}) }, routine: { ...st.routine, ...(patch.routine || {}) } };
}
