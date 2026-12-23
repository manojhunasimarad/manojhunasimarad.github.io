// Dinachari: food without the daily grind, groceries without shop trips, and looking after yourself.
//   Food: two batch cooks a week (Sunday morning for Sun–Wed, Wednesday evening for Thu–Sat); other days just
//   reheat and make rotis or rice. Two scheduled online orders: the weekly one before Sunday's batch, a top-up
//   before Wednesday's. Kitchen From Zero has the recipes, batch mode and the shopping list.
//   Supplies: what runs out, and when to reorder it, learned from when you actually buy.
//   Body and scooter: the daily routine is part of the day plan's blocks; the weekly and monthly ones are here.
// Pure: tested in day/tests/plan.test.mjs.

import { weekday, toMin, fromMin, addDays, parseYmd } from './core.mjs';

export const DEFAULT_FOOD = Object.freeze({
  // mins null: worked out from how many meals the batch covers and for how many people
  batch: [{ day: 0, at: '10:00', mins: null }, { day: 3, at: '', mins: null }],   // at '': the evening cooking slot
  orderBig: { day: 6, at: '10:00' }, orderTop: { day: 2, at: '19:30' },
  people: 1,
  mix: { veg: 5, egg: 4, nonveg: 4 }      // main meals a week (lunch and dinner; a fast day has dinner only)
});
export const MIX = Object.freeze([
  { k: 'nonveg', t: 'Non-veg', dish: 'chicken curry or chicken pulao', keep: 'Fish and prawns are best cooked on the day: buy them for a Saturday or Sunday meal instead.' },
  { k: 'egg', t: 'Egg', dish: 'egg curry, or boiled eggs with the masala made fresh in 5 minutes', keep: 'Boiled eggs keep a week in the fridge, in their shells.' },
  { k: 'veg', t: 'Veg', dish: 'dal (moong, toor or chana) or soya chunk curry, with a dry sabzi', keep: 'Soya chunks: 50 g dry is about 26 g of protein.' }
]);
export function normFood(f) {
  const d = { ...DEFAULT_FOOD, ...(f && typeof f === 'object' ? f : {}) };
  const day = v => Number.isInteger(+v) && +v >= 0 && +v <= 6 ? +v : null;
  const lim = (v, a, b, def) => v === '' || v == null || !Number.isFinite(+v) ? def : Math.max(a, Math.min(b, Math.round(+v)));
  d.batch = (Array.isArray(d.batch) ? d.batch : DEFAULT_FOOD.batch)
    .map(b => ({ day: day(b && b.day), at: b && Number.isFinite(toMin(b.at)) ? b.at : '', mins: lim(b && b.mins, 30, 240, null) }))
    .filter(b => b.day !== null).slice(0, 3);
  for (const k of ['orderBig', 'orderTop']) {
    const o = d[k] && typeof d[k] === 'object' ? d[k] : DEFAULT_FOOD[k];
    d[k] = o.off ? { off: true } : { day: day(o.day) ?? DEFAULT_FOOD[k].day, at: Number.isFinite(toMin(o.at)) ? o.at : DEFAULT_FOOD[k].at };
  }
  d.people = lim(d.people, 1, 10, 1);
  const m = d.mix && typeof d.mix === 'object' ? d.mix : {};
  d.mix = Object.fromEntries(MIX.map(x => [x.k, lim(m[x.k], 0, 14, DEFAULT_FOOD.mix[x.k])]));
  return d;
}

const BATCH_STEPS = [
  'Two pressure cookers at once: dal or chana (soaked the night before) in the 5 L, rice or millet in the 3 L.',
  'The other burners: the egg or chicken dish, and a dry sabzi. The air fryer can do boiled-style eggs or chicken pieces at the same time.',
  'While they cook, chop onions, tomatoes and greens for the next days into boxes (the pull-cord chopper is quickest).',
  'Knead dough for two or three days; it keeps in a closed box in the fridge.',
  'Cool for 30 minutes, then box by meal and label each box with the day: lunch boxes and dinners. Into the fridge.',
  'Cooked food keeps 3 to 4 days in the fridge; reheat until steaming hot. Wash up as you go.'
];

/* The week's meals as slots: day*2 (lunch) and day*2+1 (dinner). A fast day has dinner only. */
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const batchStart = b => b.day * 2 + (b.at && toMin(b.at) < 15 * 60 ? 0 : 1);
/** Every meal of the week: {slot, day, meal: 'lunch'|'dinner', kind: 'veg'|'egg'|'nonveg'|'out', batch: index}. */
export function weekMeals(food, fastDays = []) {
  const f = normFood(food), fast = new Set(fastDays);
  const slots = [];
  for (let s = 0; s < 14; s++) if (!(s % 2 === 0 && fast.has(s >> 1))) slots.push(s);
  // spread the kinds over the week so the same thing doesn't come three times in a row
  const want = MIX.map(x => ({ k: x.k, n: f.mix[x.k] })), total = want.reduce((a, b) => a + b.n, 0), seq = [];
  for (let i = 0; i < Math.min(total, slots.length); i++) {
    let best = null;
    for (const w of want) if (w.n > 0) { const score = w.n - (seq[seq.length - 1] === w.k ? 1.5 : 0); if (!best || score > best.score) best = { w, score }; }
    best.w.n--; seq.push(best.w.k);
  }
  const starts = f.batch.map((b, i) => ({ i, s: batchStart(b) })).sort((a, b) => a.s - b.s);
  const batchOf = s => { if (!starts.length) return -1; let hit = starts[starts.length - 1]; for (const st of starts) if (st.s <= s) hit = st; return hit.i; };
  // order the meals from the first batch so its meals come first
  const first = starts.length ? starts[0].s : 0, ordered = [...slots].sort((a, b) => ((a - first + 14) % 14) - ((b - first + 14) % 14));
  return ordered.map((s, i) => ({ slot: s, day: s >> 1, meal: s % 2 ? 'dinner' : 'lunch', kind: seq[i] || 'out', batch: batchOf(s) }));
}
/** How long a batch takes, from the meals it covers and how many people. Slow-cook pace: about 6 minutes a meal. */
export const batchMinutes = (meals, people) => Math.max(45, Math.min(180, Math.round((40 + 6 * meals * (1 + 0.15 * (people - 1))) / 5) * 5));

/** Food on a date: a batch cook and/or an order. at: minute of the day, or null for "the evening cooking slot". */
export function foodFor(date, food, fastDays = []) {
  const f = normFood(food), wd = weekday(date);
  const bi = f.batch.findIndex(x => x.day === wd), b = f.batch[bi];
  let batch = null;
  if (b) {
    const meals = weekMeals(f, fastDays).filter(m => m.batch === bi && m.kind !== 'out');
    const count = Object.fromEntries(MIX.map(x => [x.k, meals.filter(m => m.kind === x.k).length]));
    const days = [...new Set(meals.map(m => m.day))], last = meals.length ? meals[meals.length - 1].day : wd;
    const mins = b.mins ?? batchMinutes(meals.length, f.people);
    const what = MIX.filter(x => count[x.k]).map(x => `${count[x.k]} ${x.t.toLowerCase()}`).join(', ');
    const dishes = MIX.filter(x => count[x.k]).map(x => `${x.t}: ${x.dish}.`);
    batch = {
      mins, at: b.at ? toMin(b.at) : null, title: 'Batch cook', meals: meals.length, count, people: f.people,
      say: `Batch cook, about ${mins} minutes: ${meals.length} meals for ${NAMES[wd]} to ${NAMES[last]}${f.people > 1 ? ` for ${f.people} people` : ''}: ${what}.`,
      steps: [`This batch: ${meals.length} meals${f.people > 1 ? ` for ${f.people} people` : ''} (${what}).`, ...dishes, ...BATCH_STEPS],
      days
    };
  }
  let order = null;
  for (const [k, kind] of [['orderBig', 'big'], ['orderTop', 'top']]) {
    const o = f[k];
    if (!o.off && o.day === wd) order = {
      kind, at: toMin(o.at), mins: 15, title: kind === 'big' ? 'Weekly grocery order' : 'Top-up order',
      say: kind === 'big' ? 'Weekly grocery order for the batch cook: Dinachari’s list with the gram amounts, plus the supplies that are due. One order, no shop trip.'
        : 'Top-up order for tomorrow’s batch: vegetables, milk, curd, eggs, bread.',
      steps: ['Tap “Share the order list” in Cook: it has the week’s amounts for your meal mix.', 'Add the supplies marked due.', 'Order on one app (BBnow, Instamart, Zepto or Blinkit) and pick a delivery slot when someone is home.', 'When it arrives: fridge items in first.']
    };
  }
  return { batch, order };
}

/** The week's shopping in grams, from the meal mix. Per person per meal: chicken 150 g, 3 eggs, dal 60 g or soya 50 g
    (alternating), and for every meal atta 100 g or rice 75 g (alternating), vegetables 150 g, onion 60 g, tomato 60 g, curd 100 g. */
export function weekOrder(food, fastDays = []) {
  const f = normFood(food), meals = weekMeals(f, fastDays).filter(m => m.kind !== 'out'), p = f.people;
  const n = k => meals.filter(m => m.kind === k).length;
  const veg = n('veg'), all = meals.length;
  const g = v => v >= 1000 ? `${(Math.round(v / 50) * 50 / 1000).toString()} kg` : `${Math.round(v / 10) * 10} g`;
  const rows = [
    n('nonveg') && { t: 'Chicken (curry cut)', q: g(150 * n('nonveg') * p) },
    n('egg') && { t: 'Eggs', q: `${3 * n('egg') * p}` },
    veg && { t: 'Dal (moong, toor or chana)', q: g(60 * Math.ceil(veg / 2) * p) },
    veg > 1 && { t: 'Soya chunks', q: g(50 * Math.floor(veg / 2) * p) },
    all && { t: 'Atta', q: g(100 * Math.ceil(all / 2) * p) },
    all > 1 && { t: 'Rice', q: g(75 * Math.floor(all / 2) * p) },
    all && { t: 'Vegetables and greens', q: g(150 * all * p) },
    all && { t: 'Onions', q: g(60 * all * p) },
    all && { t: 'Tomatoes', q: g(60 * all * p) },
    all && { t: 'Curd', q: g(100 * all * p) }
  ].filter(Boolean);
  return { rows, meals: all, out: weekMeals(f, fastDays).length - all, people: p };
}
export const orderText = o => o.rows.map(r => `• ${r.t}: ${r.q}`).join('\n');

/* ------------------------------------------------------------------ supplies: what to reorder when */
export const SUPPLIES = Object.freeze([
  { id: 'toothpaste', t: 'Toothpaste', every: 45 }, { id: 'toothbrush', t: 'Toothbrush (a new one every 3 months)', every: 90 },
  { id: 'soap', t: 'Bath soap or body wash', every: 30 }, { id: 'shampoo', t: 'Shampoo', every: 45 },
  { id: 'lotion', t: 'Body lotion', every: 45 }, { id: 'sunscreen', t: 'Sunscreen, SPF 30 or more', every: 45 },
  { id: 'facewash', t: 'Face wash', every: 45 }, { id: 'deo', t: 'Deodorant', every: 45 }, { id: 'razor', t: 'Razor blades', every: 30 },
  { id: 'detergent', t: 'Laundry detergent', every: 30, shared: true }, { id: 'dishwash', t: 'Dishwash liquid and scrubber', every: 21, shared: true },
  { id: 'floor', t: 'Floor cleaner', every: 45, shared: true }, { id: 'toilet', t: 'Toilet and bathroom cleaner', every: 30, shared: true },
  { id: 'bags', t: 'Garbage bags', every: 30, shared: true }, { id: 'handwash', t: 'Hand wash', every: 30, shared: true },
  { id: 'tissue', t: 'Kitchen roll', every: 21, shared: true }
]);
const dnum = s => { const d = parseYmd(s); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };

/** Each supply: when it was last bought, how long it lasts for you (learned from your own purchases once there are
    two), and the date it runs out. due: runs out before the next order after today. */
export function supplies(recs = [], today, food) {
  const f = normFood(food);
  const orderDays = ['orderBig', 'orderTop'].map(k => f[k]).filter(o => !o.off).map(o => o.day);
  let nextOrder = '';
  for (let i = 0; i < 8 && !nextOrder; i++) { const d = addDays(today, i); if (orderDays.includes(weekday(d))) nextOrder = d; }
  const after = nextOrder ? (() => { for (let i = 1; i < 8; i++) { const d = addDays(nextOrder, i); if (orderDays.includes(weekday(d))) return d; } return addDays(nextOrder, 7); })() : addDays(today, 7);
  return SUPPLIES.map(s => {
    const buys = recs.filter(r => r.item === s.id).map(r => r.d).sort();
    const gaps = buys.slice(1).map((d, i) => dnum(d) - dnum(buys[i])).filter(g => g >= 5);
    const lasts = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : s.every;
    const last = buys[buys.length - 1] || '';
    const runsOut = last ? addDays(last, lasts) : '';
    const due = !!runsOut && runsOut <= after;
    return { ...s, last, lasts, learned: gaps.length > 0, runsOut, due, nextOrder };
  });
}

/* ------------------------------------------------------------------ body and scooter */
// The daily part lives in the day plan (lotion after the bath, sunscreen before the ride, face wash after it).
export const BODY = Object.freeze({
  bath: 'Body lotion right after the bath, on damp skin: arms, legs, elbows, feet. It locks the water in.',
  leave: 'Sunscreen (SPF 30 or more) on face, neck and the backs of your hands, then helmet, bag, ID card.',
  home: 'Wash the ride off your face: face wash and water. Change into home clothes.',
  night: 'Brush for two minutes before bed.'
});
export const ROUTINE_JOBS = Object.freeze([
  { id: 'nails', t: 'Trim nails', every: 7, how: 'After a bath, when nails are soft. Straight across; file the edges.' },
  { id: 'tyres', t: 'Scooter: tyre pressure, brakes, lights', every: 7, how: 'At the petrol pump: pressure as on the sticker under the seat. Squeeze both brakes; check the indicators and the headlight.' },
  { id: 'helmet', t: 'Wash the helmet liner', every: 30, how: 'Take the liner out, soak in mild shampoo water 15 minutes, rinse, dry in the shade.' },
  { id: 'scooterwash', t: 'Wash the scooter', every: 14, how: 'Bucket and cloth, top to bottom; dry the seat; a drop of oil on the chain if it has one.' },
  { id: 'haircut', t: 'Haircut', every: 30, how: 'Book it for a Saturday morning slot, before the big study block.' },
  { id: 'service', t: 'Scooter service', every: 120, how: 'Or as the service book says by kilometres, whichever comes first.' },
  { id: 'checkup', t: 'Weigh in and note how you feel', every: 7, how: 'Same time, after the bathroom, before breakfast. Log it in Kitchen.' }
]);
/** The routine jobs due on a date (from records {item, d}), on weekends only, so weekdays stay light. */
export function routineDue(recs = [], date) {
  if (![0, 6].includes(weekday(date))) return [];
  return ROUTINE_JOBS.map(j => {
    const last = recs.filter(r => r.item === j.id).map(r => r.d).sort().pop() || '';
    const doneToday = last === date;
    const due = doneToday || !last || dnum(date) - dnum(last) >= j.every - 2;
    return due ? { ...j, last, done: doneToday } : null;
  }).filter(Boolean);
}
export { fromMin };
