process.env.TZ = 'Asia/Kolkata';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.mjs';
import { dayPlan, fit, lateWords, lateVariants, weekLedger, blockReminders, nowNext, normPlan } from '../plan.mjs';
import { a2z, paperPlan, tracksFor, A2Z_TOTAL } from '../goals.mjs';
import { foodFor, supplies, routineDue, normFood, weekMeals, weekOrder, batchMinutes } from '../care.mjs';
import { jobsOn } from '../clean.mjs';
import { firstReview, review, due, daysUntil } from '../revise.mjs';

const st = (extra = {}) => C.normSettings(extra);
const T = s => new Date(s).getTime();
const at = (p, id) => p.blocks.find(b => b.id === id);
const hm = m => C.fromMin(m);

test('fit: shrinks by priority, drops what can go, gives spare time to what can grow', () => {
  const list = [{ id: 'a', ideal: 30, min: 20, max: 30, prio: 1 }, { id: 'b', ideal: 20, min: 0, max: 20, prio: 3 }, { id: 'c', ideal: 20, min: 10, max: 60, prio: 2, grow: 1 }];
  const tight = fit(list, 0, 45);
  assert.deepEqual(tight.blocks.map(b => b.mins), [30, 0, 15]); assert.equal(tight.over, 0); assert.ok(tight.blocks[1].dropped);
  const roomy = fit(list, 0, 120);
  assert.deepEqual(roomy.blocks.map(b => b.mins), [30, 20, 60]); assert.equal(roomy.spare, 10);
  assert.equal(fit(list, 0, 20).over, 10, 'nothing more can go: over is what is left');
});

test('office day: the morning fits before leaving, the evening between getting home and lights out', () => {
  const p = dayPlan({ date: '2026-12-17', st: st() });     // Thursday, office
  assert.equal(p.kind, 'office'); assert.equal(p.over, 0); assert.equal(p.leave, 8 * 60 + 20);
  assert.equal(hm(at(p, 'fresh').start), '06:00'); assert.equal(hm(at(p, 'leave').end), '08:20');
  assert.equal(hm(at(p, 'work').start), '09:00'); assert.equal(hm(at(p, 'work').end), '16:00');
  assert.equal(hm(at(p, 'ride-home').end), '17:20', 'the evening ride is planned at 80 minutes until rides teach better');
  assert.equal(hm(at(p, 'fresh-pm').start), '17:20'); assert.equal(hm(p.blocks.at(-1).end), '22:30');
  assert.equal(at(p, 'study-pm').ideal, 45, 'after the office, a lighter evening'); assert.ok(at(p, 'free').mins >= 45);
  assert.equal(hm(at(dayPlan({ date: '2026-12-17', st: st(), homeCommute: 50 }), 'fresh-pm').start), '16:50', 'a learned ride time is used');
  assert.equal(at(p, 'study-am').track, 'dsa'); assert.equal(at(p, 'study-pm').track, 'job'); assert.equal(at(p, 'study-night').track, 'revise');
  assert.ok(p.studyTotal >= 120 && p.studyTotal <= 160, 'about 2 to 2.5 hours on an office day');
  assert.equal(at(p, 'fresh-pm').title, 'Tea and rest'); assert.equal(at(p, 'fresh-pm').mins, 30);
  assert.match(at(p, 'ride-home').note, /helmet speaker/); assert.match(at(p, 'move').note, /squats/); assert.match(at(p, 'bath').note, /lotion/); assert.match(at(p, 'leave').note, /Sunscreen/);
  // live blocks never overlap
  const live = p.blocks.filter(b => b.mins > 0);
  for (let i = 1; i < live.length; i++) assert.ok(live[i].start >= live[i - 1].end, live[i].id + ' starts after ' + live[i - 1].id);
});

test('late: the workout goes first, study shrinks last, and what is lost moves to tonight', () => {
  const base = dayPlan({ date: '2026-12-17', st: st() });
  const l40 = dayPlan({ date: '2026-12-17', st: st(), wakeAt: 6 * 60 + 40 });
  assert.ok(at(l40, 'move').dropped); assert.equal(hm(at(l40, 'leave').end), '08:20'); assert.ok(at(l40, 'study-am').mins >= 20);
  const l90 = dayPlan({ date: '2026-12-17', st: st(), wakeAt: 7 * 60 + 30 });
  assert.ok(at(l90, 'study-am').mins === 0 || at(l90, 'study-am').mins >= 20, 'no 10-minute study blocks');
  assert.ok(l90.carried > 0 && l90.carried <= 30, 'up to 30 minutes move to the night block');
  assert.ok(at(l90, 'study-night').mins >= at(base, 'study-night').ideal);
  const words = lateWords(base, l90, 90);
  assert.match(words, /^You’re up 90 minutes late/); assert.match(words, /no move/); assert.match(words, /move to tonight/); assert.match(words, /Leave by 08:20\./);
  assert.equal(lateWords(base, dayPlan({ date: '2026-12-17', st: st(), wakeAt: 6 * 60 + 5 }), 5), '', 'it still fits: nothing to say');
  const sat = dayPlan({ date: '2026-12-19', st: st() }), live = sat.blocks.filter(b => b.mins > 0);
  assert.equal(hm(live.at(-1).end), '22:30', 'weekends run to lights out, no empty hours');
  assert.ok(at(sat, 'dinner').start >= 18 * 60, 'dinner at a normal hour');
  const tue = dayPlan({ date: '2026-12-22', st: st() });
  assert.ok(!at(tue, 'cook') && /one meal/.test(at(tue, 'dinner').title), 'fast day: one meal, no second dinner');
  // home late: the evening shrinks, free time first
  const h = dayPlan({ date: '2026-12-17', st: st(), homeAt: 18 * 60 + 30 });
  assert.ok(at(h, 'free').mins < at(base, 'free').mins); assert.equal(hm(h.blocks.at(-1).end), '22:30');
  assert.equal(lateWords(base, h, 70, 'home'), '', 'only free time shrank: nothing to announce');
  assert.match(lateWords(base, dayPlan({ date: '2026-12-17', st: st(), homeAt: 20 * 60 }), 160, 'home'), /^You’re home 160 minutes late/);
});

test('phone: reminders for blocks, and late versions that move or drop them', () => {
  const input = { date: '2026-12-17', st: st() }, base = dayPlan(input);
  const rem = blockReminders(base);
  const am = rem.find(r => r.id === 'block:2026-12-17:study-am');
  assert.equal(am.kind, 'study'); assert.equal(am.mission, 'focus'); assert.equal(am.at, T('2026-12-17T06:15'));
  assert.match(am.say, /face down/);
  assert.ok(!rem.some(r => r.id.endsWith(':cook')), 'no alarm to reheat food');
  const v = lateVariants(input, base);
  assert.deepEqual(v.map(x => x.min), [15, 30, 45, 60, 90]);
  assert.equal(v[1].moves.move, null, '30 minutes late: no workout');
  assert.ok(v[0].moves['study-am'] > am.at, '15 minutes late: study starts later');
});

test('skips, a day off, and the weekend catch-up', () => {
  const s = dayPlan({ date: '2026-12-17', st: st(), skips: ['study-night'] });
  assert.ok(at(s, 'study-night').skipped); assert.ok(at(s, 'free').mins > at(dayPlan({ date: '2026-12-17', st: st() }), 'free').mins);
  const off = dayPlan({ date: '2026-12-17', st: st(), off: { reason: 'Fever' } });
  assert.equal(off.kind, 'rest'); assert.equal(off.studyTotal, 0); assert.match(at(off, 'rest').title, /Fever/);
  const sat = dayPlan({ date: '2026-12-19', st: st(), catchUp: 40 });
  assert.equal(at(sat, 'study-1').catchUp, 40); assert.ok(at(sat, 'order'), 'Saturday has the weekly order');
  assert.ok(at(dayPlan({ date: '2026-12-20', st: st() }), 'batch'), 'Sunday has the batch cook');
  const wed = dayPlan({ date: '2026-12-16', st: st() });
  assert.equal(wed.kind, 'home'); assert.ok(at(wed, 'batch'), 'Wednesday evening batch cook'); assert.equal(at(wed, 'lunch').start, 13 * 60);
  assert.ok(at(wed, 'batch').start < at(wed, 'study-pm').start, 'batch cook first, dinner from it, then study'); assert.ok(!at(wed, 'study-night'), 'no night block on a batch evening');
  const fri = dayPlan({ date: '2026-12-18', st: st() });
  assert.ok(!at(fri, 'study-night') && at(fri, 'free').mins >= 60, 'Friday evening is yours');
  assert.equal(hm(dayPlan({ date: '2026-12-19', st: st() }).wake), '07:00', 'weekends start at 07:00');
  const own = dayPlan({ date: '2026-12-17', st: st({ plan: { blockMins: { 'study-am': 30 }, blockOff: { move: true } } }) });
  assert.equal(at(own, 'study-am').ideal, 30); assert.ok(!at(own, 'move'), 'blocks you turned off stay off');
  assert.deepEqual(tracksFor('2026-12-19'), ['paper', 'job', 'dsa']);
  assert.equal(normPlan({ intensity: 'insane' }).intensity, 'push');
  const sprint = dayPlan({ date: '2026-12-17', st: st({ plan: { intensity: 'steady' } }) });
  assert.ok(sprint.studyTotal < dayPlan({ date: '2026-12-17', st: st() }).studyTotal);
});

test('now and next, and the week’s study owed', () => {
  const p = dayPlan({ date: '2026-12-17', st: st() });
  const nn = nowNext(p, 18 * 60 + 5);
  assert.equal(nn.now.id, 'study-pm'); assert.equal(nn.next.id, 'cook');
  const plans = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map(d => dayPlan({ date: d, st: st() }));
  const led = weekLedger({ today: '2026-12-17', minute: 12 * 60, plans, done: [{ d: '2026-12-15', track: 'dsa', mins: 50 }, { d: '2026-12-10', track: 'dsa', mins: 500 }] });
  assert.equal(led.from, '2026-12-14');
  const dsa = led.tracks.find(t => t.track === 'dsa');
  assert.equal(dsa.done, 50, 'last week does not count'); assert.ok(dsa.planned > 200 && dsa.owe === dsa.planned - 50);
  assert.equal(led.tracks.find(t => t.track === 'job').planned, plans.slice(0, 3).reduce((n, p) => n + (p.studyMins.job || 0), 0), 'today’s evening block is not owed yet');
  const fresh = weekLedger({ today: '2026-12-17', minute: 12 * 60, plans, done: [], since: '2026-12-17' });
  assert.equal(fresh.tracks.find(t => t.track === 'job').planned, 0, 'nothing owed from before the plan began');
});

test('food: batch days, orders, supplies and the weekend jobs', () => {
  assert.equal(foodFor('2026-12-20', {}, [2]).batch.mins, batchMinutes(6, 1)); assert.match(foodFor('2026-12-20', {}, [2]).batch.say, /6 meals for Sun to Wed/);
  assert.match(foodFor('2026-12-16', {}, [2]).batch.say, /7 meals for Wed to Sat/);
  assert.equal(foodFor('2026-12-20', { batch: [{ day: 0, at: '10:00', mins: 120 }] }).batch.mins, 120, 'minutes you set win');
  assert.ok(foodFor('2026-12-20', { people: 6 }, [2]).batch.mins > foodFor('2026-12-20', {}, [2]).batch.mins, 'more people, longer batch'); assert.equal(foodFor('2026-12-16').batch.at, null);
  assert.equal(foodFor('2026-12-19').order.kind, 'big'); assert.equal(foodFor('2026-12-15').order.kind, 'top'); assert.equal(foodFor('2026-12-17').order, null);
  assert.deepEqual(normFood({ orderTop: { off: true } }).orderTop, { off: true });
  const sup = supplies([{ item: 'toothpaste', d: '2026-11-01' }, { item: 'soap', d: '2026-11-01' }, { item: 'soap', d: '2026-11-21' }], '2026-12-17');
  const tp = sup.find(s => s.id === 'toothpaste'), soap = sup.find(s => s.id === 'soap');
  assert.equal(tp.runsOut, '2026-12-16'); assert.equal(tp.due, true); assert.equal(tp.nextOrder, '2026-12-19');
  assert.equal(soap.lasts, 20); assert.equal(soap.learned, true); assert.equal(soap.runsOut, '2026-12-11');
  assert.equal(sup.find(s => s.id === 'shampoo').due, false, 'never bought: not guessed');
  assert.deepEqual(routineDue([], '2026-12-17'), [], 'weekdays stay light');
  const sat = routineDue([{ item: 'nails', d: '2026-12-13' }], '2026-12-19');
  assert.ok(sat.some(j => j.id === 'nails')); assert.ok(sat.some(j => j.id === 'helmet'));
});

test('goals: A2Z pace and finish date, the paper’s milestones', () => {
  const g = a2z({ recs: [], base: 60, perWeek: 20, today: '2026-12-17' });
  assert.equal(A2Z_TOTAL, 474); assert.equal(g.solved, 60); assert.equal(g.left, 414); assert.equal(g.finish, C.addDays('2026-12-17', Math.ceil(414 / 20 * 7)));
  const recs = Array.from({ length: 12 }, (_, i) => ({ d: C.addDays('2026-12-17', -i), at: i, step: 'arrays' }));
  const own = a2z({ recs, base: 0, perWeek: 20, today: '2026-12-17' });
  assert.equal(own.own, true); assert.equal(own.pace, 6); assert.equal(own.step.id, 'arrays'); assert.equal(own.week, 7);
  const pp = paperPlan({ lit: '2026-12-10' }, '2026-12-17');
  assert.equal(pp[0].done, '2026-12-10'); assert.equal(pp[1].due, '2026-12-24'); assert.equal(pp.at(-1).due > pp[1].due, true);
});

test('revision: a solved problem comes back in days, sooner if it was hard', () => {
  const now = T('2026-12-17T20:00');
  const good = firstReview('good', now), again = firstReview('again', now), easy = firstReview('easy', now);
  assert.ok(daysUntil(again, now) <= daysUntil(good, now) && daysUntil(good, now) < daysUntil(easy, now));
  assert.ok(daysUntil(good, now) >= 1, 'not the same day');
  const later = review(good, 'good', good.due);
  assert.ok(later.due - good.due > good.due - now, 'the gap grows after another good review');
  assert.deepEqual(due([{ id: 'a', card: good }, { id: 'b', card: easy }, { id: 'c' }], good.due).map(r => r.id), ['a']);
});

test('questions: the plan asks when your days disagree with it, and an answer changes the plan', async () => {
  const { doubts, applyAnswer } = await import('../doubts.mjs');
  const s = st(), today = '2026-12-23';
  const homes = ['2026-12-17', '2026-12-21', '2026-12-22'].map((d, i) => ({ d, min: [17 * 60 + 45, 18 * 60 + 5, 17 * 60 + 50][i] }));
  const qs = doubts({ today, st: s, homes });
  assert.equal(qs[0].id, 'late-home'); assert.match(qs[0].text, /around 17:45, not 17:20/);
  const s2 = C.normSettings(applyAnswer(s, qs[0].options[0].patch));
  assert.equal(normPlan(s2.plan).homeCommute, 105, 'evenings now start at 17:45');
  assert.equal(doubts({ today, st: s, homes, answered: { 'late-home': '2026-12-20' } }).length, 0, 'not asked again within a week');
  const wakes = ['2026-12-21', '2026-12-22', '2026-12-23'].map(d => ({ d, min: 6 * 60 + 40 }));
  const w = doubts({ today, st: s, wakes })[0];
  assert.equal(w.id, 'late-wake'); assert.equal(C.normSettings(applyAnswer(s, w.options[0].patch)).routine.sleep, '22:00');
  const misses = ['2026-12-21', '2026-12-22', '2026-12-23'].map(d => ({ d, b: 'study-am', title: 'DSA', ideal: 45, kind: 'study' }));
  const m = doubts({ today, st: s, misses })[0];
  assert.equal(m.id, 'miss:study-am'); assert.match(m.options[0].label, /25 minutes/);
  assert.equal(normPlan(C.normSettings(applyAnswer(s, m.options[0].patch)).plan).blockMins['study-am'], 25);
  assert.equal(doubts({ today, st: s, over: 30 })[0].id, 'over');
  assert.deepEqual(doubts({ today, st: s, wakes: wakes.slice(0, 2), misses: misses.slice(0, 2), over: 5 }), [], 'twice is not a pattern');
});

test('meal mix: veg, egg and non-veg meals spread over the week, and the order in grams', () => {
  const wm = weekMeals({ mix: { veg: 5, egg: 4, nonveg: 4 } }, [2]);
  assert.equal(wm.length, 13, '14 meals less Tuesday lunch');
  assert.ok(!wm.some(m => m.day === 2 && m.meal === 'lunch'));
  assert.deepEqual(['veg', 'egg', 'nonveg'].map(k => wm.filter(m => m.kind === k).length), [5, 4, 4]);
  for (let i = 2; i < wm.length; i++) assert.ok(!(wm[i].kind === wm[i - 1].kind && wm[i].kind === wm[i - 2].kind), 'never three of a kind in a row');
  const few = weekMeals({ mix: { veg: 2, egg: 2, nonveg: 2 } }, [2]);
  assert.equal(few.filter(m => m.kind === 'out').length, 7, 'meals not in the mix are eaten out');
  const o = weekOrder({ mix: { veg: 0, egg: 4, nonveg: 4 } }, [2]);
  assert.equal(o.rows.find(r => r.t === 'Eggs').q, '12'); assert.equal(o.rows.find(r => r.t.startsWith('Chicken')).q, '600 g');
  assert.equal(weekOrder({ people: 2, mix: { veg: 0, egg: 0, nonveg: 4 } }, [2]).rows.find(r => r.t.startsWith('Chicken')).q, '1.2 kg');
});

test('mornings you cook, and eating out when home late', () => {
  const thu = dayPlan({ date: '2026-12-17', st: st() });
  assert.ok(at(thu, 'cook-am') && at(thu, 'cook-am').mins >= 25, 'Thursday: cook with your friend');
  assert.ok(!at(dayPlan({ date: '2026-12-22', st: st() }), 'cook-am'), 'not on the fast day');
  const late90 = dayPlan({ date: '2026-12-17', st: st(), wakeAt: 7 * 60 + 30 });
  assert.ok(!at(late90, 'cook-am'), 'too late to cook as well');
  assert.match(lateWords(thu, late90, 90), /no cooking this morning/);
  const none = dayPlan({ date: '2026-12-17', st: st({ plan: { morningCook: [] } }) });
  assert.ok(!at(none, 'cook-am'));
  const mon = dayPlan({ date: '2026-12-21', st: st() }), monLate = dayPlan({ date: '2026-12-21', st: st(), homeAt: 19 * 60 + 10 });
  assert.ok(at(dayPlan({ date: '2026-12-21', st: st(), homeAt: 18 * 60 + 5 }), 'cook'), 'home 45 minutes late, study still fits: cook as usual');
  assert.ok(!at(monLate, 'cook') && at(monLate, 'dinner').eatOut, 'home 110 minutes late: eat out, keep the study');
  assert.ok(monLate.blocks.filter(b => b.kind === 'study').every(b => b.mins >= b.ideal), 'and every study block keeps its full length');
  assert.ok(monLate.studyTotal > dayPlan({ date: '2026-12-21', st: st({ plan: { lateEatOut: false } }), homeAt: 19 * 60 + 10 }).studyTotal);
  assert.match(lateWords(mon, monLate, 110, 'home'), /No cooking tonight, so your study stays/);
  const a15 = dayPlan({ date: '2026-12-21', st: st(), homeAt: 17 * 60 + 35 });
  assert.ok(at(a15, 'cook'), '15 minutes late still fits: cook as usual');
  const off = dayPlan({ date: '2026-12-21', st: st({ plan: { lateEatOut: false } }), homeAt: 19 * 60 + 10 });
  assert.ok(at(off, 'cook'), 'turned off: cook and study less');
});

test('holidays are planned like a weekend day; exercise builds up step by step', () => {
  const xmas = dayPlan({ date: '2026-12-25', st: st() });
  assert.equal(xmas.kind, 'off'); assert.ok(!at(xmas, 'work'), 'no work on Christmas');
  assert.equal(xmas.blocks.filter(b => b.kind === 'study' && b.mins > 0).length, 2, 'a festival keeps two study blocks');
  assert.equal(hm(at(xmas, 'fresh').start), '07:00', 'the weekend wake-up');
  assert.equal(dayPlan({ date: '2026-12-25', st: st({ plan: { holidays: [] } }) }).kind, 'home', 'without the holiday: a work-from-home Friday');
  assert.match(at(dayPlan({ date: '2026-12-26', st: st() }), 'move').note, /swimming pool/);
  assert.match(at(dayPlan({ date: '2026-12-23', st: st() }), 'move').note, /outside/);
  assert.ok(!jobsOn('2026-12-22').length, 'no cleaning on the Tuesday fast');
});

test('cooking with your friends: office mornings and Sunday; work-from-home mornings keep the long DSA block', () => {
  assert.ok(at(dayPlan({ date: '2026-12-21', st: st() }), 'cook-am'), 'Monday: together');
  const wed = dayPlan({ date: '2026-12-23', st: st() });
  assert.ok(!at(wed, 'cook-am'), 'Wednesday: no cooking'); assert.match(at(wed, 'breakfast').note, /overnight oats/);
  assert.ok(at(wed, 'study-am').mins >= at(dayPlan({ date: '2026-12-21', st: st() }), 'study-am').mins);
  assert.equal(at(dayPlan({ date: '2026-12-27', st: st() }), 'breakfast').title, 'Cook breakfast with your friends');
  assert.equal(at(dayPlan({ date: '2026-12-26', st: st() }), 'breakfast').title, 'Breakfast');
  const every = st({ plan: { morningCook: [0, 1, 2, 3, 4, 5, 6] } });
  assert.ok(at(dayPlan({ date: '2026-12-23', st: every }), 'cook-am'), 'your own choice is kept');
  assert.ok(!at(dayPlan({ date: '2026-12-22', st: every }), 'cook-am'), 'never on the fast day');
});
