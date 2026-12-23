process.env.TZ = 'Asia/Kolkata';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.mjs';
import { buildPlan, readStatus, eventsToLog } from '../phone.mjs';
import { jobsOn, cleanWords, lastDone, HOME_JOBS, joinAnd } from '../clean.mjs';

const T = s => new Date(s).getTime();
const st = (phone = {}, extra = {}) => C.normSettings({ ...extra, phone });

test('settings: phone defaults and limits', () => {
  const p = C.normSettings(null).phone;
  assert.equal(p.wakeTask, 'barcode'); assert.equal(p.snooze, 1); assert.equal(p.check, true); assert.equal(p.cleanAt, '19:30');
  const q = C.normPhone({ wakeTask: 'dance', snooze: 9, voice: false, cleanAt: 'soon', cleanOff: { fans: true, x: 'yes' }, name: '  Manoj  ' });
  assert.equal(q.wakeTask, 'barcode'); assert.equal(q.snooze, 2); assert.equal(q.voice, false); assert.equal(q.cleanAt, '19:30');
  assert.deepEqual(q.cleanOff, { fans: true }); assert.equal(q.name, 'Manoj');
});

test('cleaning: one job a day, office days light, monthly jobs one Sunday each', () => {
  // Tue 15 Dec 2026: nothing (office and the fast); Mon, Wed, Thu: tidy; Fri: floors; Sat: bathroom and laundry; Sun: dust (+ a monthly job)
  assert.deepEqual(jobsOn('2026-12-15').map(x => x.job.id), []);
  assert.deepEqual(jobsOn('2026-12-16').map(x => x.job.id), ['tidy']);
  assert.deepEqual(jobsOn('2026-12-14').map(x => x.job.id), ['tidy']);
  assert.deepEqual(jobsOn('2026-12-18').map(x => x.job.id), ['floors']);
  assert.deepEqual(jobsOn('2026-12-19').map(x => x.job.id), ['bathroom', 'laundry']);
  const sundays = ['2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10'].map(d => jobsOn(d).map(x => x.job.id));
  for (const s of sundays) { assert.equal(s[0], 'dust'); assert.equal(s.length, 2); }
  assert.equal(new Set(sundays.map(s => s[1])).size, 4, 'each monthly job gets its own Sunday');
  // done: shows as done that day, and a monthly job comes back about a month later
  const recs = [{ d: '2026-12-20', j: 'fans' }];
  assert.ok(jobsOn('2026-12-20', recs).find(x => x.job.id === 'fans').done);
  assert.equal(jobsOn('2027-01-10', recs).some(x => x.job.id === 'fans'), false);
  assert.equal(jobsOn('2027-01-17', recs).some(x => x.job.id === 'fans'), true);
  assert.deepEqual(lastDone([{ d: '2026-12-01', j: 'a' }, { d: '2026-12-09', j: 'a' }]), { a: '2026-12-09' });
  // turned off in Settings
  assert.deepEqual(jobsOn('2026-12-19', [], { bathroom: true }).map(x => x.job.id), ['laundry']);
  for (const j of HOME_JOBS) assert.ok(j.steps.length >= 3 && j.mins > 0, j.id + ' says how');
});

test('cleaning words: what is said, and the steps to read out', () => {
  const w = cleanWords(jobsOn('2026-12-19', [], { laundry: true }), [{ id: 'mixer', t: 'Mixer jars: blade base and lid gasket', how: 'Pull the gasket.' }]);
  assert.match(w.say, /about 25 minutes: bathroom and toilet and mixer jars/);
  assert.ok(w.steps.some(s => /never mix a bleach cleaner with an acid/.test(s)), 'the safety step is there');
  assert.equal(w.steps.at(-1), 'Mixer jars: blade base and lid gasket: Pull the gasket.');
  assert.equal(cleanWords(jobsOn('2026-12-19', [{ d: '2026-12-19', j: 'bathroom' }, { d: '2026-12-19', j: 'laundry' }])), null, 'all done: nothing to say');
  assert.equal(joinAnd(['a', 'b', 'c']), 'a, b and c');
});

test('plan: rules for the routine, with office-day leaving and the bed alarm', () => {
  const s = st({}, { routine: { wake: '06:00', sleep: '22:30', workStart: '09:00', commute: 40, office: [1, 2, 4], workdays: [1, 2, 3, 4, 5] } });
  const plan = buildPlan({ now: T('2026-12-16T23:50'), today: '2026-12-16', st: s });
  const by = Object.fromEntries(plan.rules.map(r => [r.id, r]));
  assert.equal(by.wake.time, '06:00'); assert.equal(by.wake.kind, 'wake');
  assert.equal(by.leave.time, '08:10'); assert.deepEqual(by.leave.days, [1, 2, 4]); assert.match(by.leave.say, /by 08:20/);
  assert.equal(by.winddown.time, '22:00'); assert.equal(by.bed.time, '22:30'); assert.equal(by.review.time, '21:45');
  assert.equal(by.clean.time, '19:30'); assert.deepEqual(by['clean-we'].days, [0, 6]); assert.equal(by.mealprep.time, '20:30');
  assert.equal(by.trade, undefined, 'no fixed trading time: no alarm');
  assert.deepEqual(plan.opts, { wakeTask: 'barcode', snooze: 1, check: true, voice: true, bedCharge: true, rideLog: true });
  assert.equal(Object.keys(plan.days).length, 7);
  // Thursday 17 Dec is an office day; the evening before says so
  assert.match(plan.days['2026-12-17'].brief, /^Office day: leave by 08:20\./);
  assert.match(plan.days['2026-12-16'].winddown.say, /office day: pack the bag/);
  assert.match(plan.days['2026-12-18'].brief, /^Work from home, from 09:00\./);
  assert.match(plan.days['2026-12-19'].brief, /^A day off\./);
  // turned off
  const off = buildPlan({ now: T('2026-12-16T12:00'), today: '2026-12-16', st: st({ leave: false, clean: false, mealPrep: false }, { remind: { bedtime: false, review: false } }) });
  assert.deepEqual(off.rules.map(r => r.id), ['wake', 'wake-we'], 'weekends wake later');
  assert.deepEqual(off.rules[0].days, [1, 2, 3, 4, 5]); assert.equal(off.rules[1].time, '07:00');
});

test('plan: the morning briefing and tomorrow’s food come from Kitchen, today’s three and study', () => {
  const s = st();
  const day = { date: '2026-12-17', meals: [{ slot: 'b', name: 'Breakfast', dishes: [{ title: 'Besan chilla' }] }, { slot: 'l', name: 'Lunch', dishes: [{ title: 'Chicken pulao' }] }, { slot: 'd', name: 'Dinner', dishes: [] }] };
  const prep = [{ key: 'adv:1', what: 'Soak 120 g rajma in about 400 ml water for 6–8 hours.', start: T('2026-12-16T22:00'), by: T('2026-12-17T06:00') }];
  const plan = buildPlan({
    now: T('2026-12-16T19:00'), today: '2026-12-16', st: s, kitchenUsed: true, prep,
    mealsOn: d => (d === '2026-12-17' ? day : null), top3Of: d => (d === '2026-12-17' ? [{ t: 'Finish the FedAvg notes', done: false }, { t: 'Gym', done: true }] : []),
    nextStudy: 'Python essentials'
  });
  const b = plan.days['2026-12-17'].brief;
  assert.match(b, /Your one thing for today: Finish the FedAvg notes\./);
  assert.match(b, /Breakfast: Besan chilla\. Lunch: Chicken pulao\./);
  assert.match(b, /Lights on, curtains open, and a glass of water\.$/);
  assert.match(plan.days['2026-12-16'].brief, /Study next: Python essentials\./);
  const mp = plan.days['2026-12-16'].mealprep;
  assert.match(mp.say, /^Tomorrow: Breakfast: Besan chilla\. Lunch: Chicken pulao\. Tonight: /);
  assert.deepEqual(mp.steps, [prep[0].what]);
  assert.deepEqual(plan.once.map(o => [o.kind, o.at]), [['prep', prep[0].start]]);
  // nothing planned yet / Kitchen never used
  assert.match(buildPlan({ now: T('2026-12-16T19:00'), today: '2026-12-16', st: s, kitchenUsed: true }).days['2026-12-16'].mealprep.say, /Nothing is planned for tomorrow yet/);
  assert.match(buildPlan({ now: T('2026-12-16T19:00'), today: '2026-12-16', st: s }).days['2026-12-16'].mealprep.say, /Plan tomorrow’s food in Kitchen From Zero/);
});

test('plan: running cooking timers ring on the phone; paused ones and stopwatches do not', () => {
  const now = T('2026-12-16T19:00');
  const timers = [C.newTimer({ label: '5 min', dish: 'Dal', secs: 300, now }), { ...C.newTimer({ label: 'Rice', secs: 600, now }), paused: now }, C.newStopwatch({ dish: 'Curry', now })];
  const plan = buildPlan({ now: now + 1000, today: '2026-12-16', st: st(), timers });
  assert.deepEqual(plan.once.map(o => [o.kind, o.title, o.say, o.at]), [['timer', 'Dal', 'Dal is done.', now + 300000]]);
});

test('plan: skip what is already done today', () => {
  const plan = buildPlan({ now: T('2026-12-16T21:50'), today: '2026-12-16', st: st(), sleepOpen: true, reviewed: true,
    cleanRecs: [{ d: '2026-12-16', j: 'tidy' }] });
  const d = plan.days['2026-12-16'];
  assert.deepEqual([d.bed, d.winddown, d.review, d.clean], [{ skip: true }, { skip: true }, { skip: true }, { skip: true }]);
  assert.ok(plan.days['2026-12-18'].clean.steps.length > 3, 'Friday still has the floors');
});

test('phone status and events', () => {
  const s = readStatus(JSON.stringify({ notif: true, exact: true, fullScreen: false, battery: false, maker: 'Xiaomi', barcode: '…4417' }));
  assert.equal(s.allOk, false); assert.deepEqual(s.checks.filter(c => !c.ok).map(c => c.id), ['fullscreen', 'battery']); assert.equal(s.oem, 'Xiaomi');
  assert.equal(readStatus('nonsense').allOk, false);
  assert.deepEqual(eventsToLog(JSON.stringify([{ k: 'wake', at: 5, how: 'barcode' }, { k: 'snooze', at: 4 }, { k: 'bed', at: 'x' }])), [{ k: 'wake', type: 'wake', at: 5, how: 'barcode' }]);
  assert.deepEqual(eventsToLog('{bad'), []);
});

test('plan v2: day plans add block reminders, late versions and the ride home; cleaning follows the plan', async () => {
  const { dayPlan, lateVariants } = await import('../plan.mjs');
  const s = st();
  const input = { date: '2026-12-17', st: s }, p = dayPlan(input);
  const plan = buildPlan({ now: T('2026-12-17T05:00'), today: '2026-12-17', st: s,
    dayPlans: [{ plan: p, late: lateVariants(input, p), lateHome: lateVariants(input, p, 'home') }], commute: 'To the office: leave around 08:05 by Route A, usually 31 min.' });
  assert.ok(!plan.rules.some(r => r.id === 'clean'), 'cleaning comes from the plan’s block');
  assert.equal(plan.rules.find(r => r.id === 'ridehome').time, '16:00');
  const am = plan.once.find(o => o.id === 'block:2026-12-17:study-am');
  assert.equal(am.mission, 'focus'); assert.equal(am.track, 'dsa');
  const d = plan.days['2026-12-17'];
  assert.equal(d.home, 17 * 60 + 20); assert.equal(d.late.length, 5); assert.equal(d.lateHome.length, 5);
  assert.match(d.brief, /Study today: \d/); assert.match(d.brief, /leave around 08:05 by Route A/);
  const off = buildPlan({ now: T('2026-12-17T05:00'), today: '2026-12-17', st: s, dayPlans: [{ plan: dayPlan({ ...input, off: { reason: 'Travel' } }) }] });
  assert.deepEqual(off.days['2026-12-17'].leave, { skip: true });
  assert.equal(off.once.filter(o => o.kind === 'study').length, 0);
  const lie = buildPlan({ now: T('2026-12-17T05:00'), today: '2026-12-17', st: s, dayPlans: [{ plan: dayPlan({ ...input, off: { reason: 'Rest day', sleepIn: true } }) }] });
  assert.deepEqual(lie.days['2026-12-17'].wake, { time: '07:30' });
});

test('link a phone: the laptop’s code carries the sign-in; old or foreign codes are refused', async () => {
  const S = await import('../sync.mjs');
  const tok = 'gho_' + 'a'.repeat(36), now = 1_800_000_000_000;
  const code = S.linkCode({ token: tok, via: 'github', from: 'Laptop', now });
  assert.ok(code.startsWith('DINACHARI-LINK:1:'));
  assert.deepEqual(S.readLink(code, now + 60000), { token: tok, via: 'github', from: 'Laptop' });
  assert.throws(() => S.readLink(code, now + 11 * 60000), /old/);
  assert.throws(() => S.readLink('https://example.com', now), /not a Dinachari link/);
  assert.throws(() => S.readLink('DINACHARI-LINK:1:%%%', now), /could not be read/);
  assert.throws(() => S.linkCode({ token: '' }), /Sign in/);
});

test('a weekday holiday wakes at the weekend time and says so', async () => {
  const { dayPlan } = await import('../plan.mjs');
  const s = st(), input = { date: '2026-12-25', st: s };
  const plan = buildPlan({ now: T('2026-12-24T22:00'), today: '2026-12-25', st: s, dayPlans: [{ plan: dayPlan(input) }] });
  assert.deepEqual(plan.days['2026-12-25'].wake, { time: '07:00' });
  assert.match(plan.days['2026-12-25'].brief, /^A holiday: no office today\./);
});
