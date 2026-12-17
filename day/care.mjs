// Dinachari: food without the daily grind, groceries without shop trips, and looking after yourself.
//   Food: two batch cooks a week (Sunday morning for Sun–Wed, Wednesday evening for Thu–Sat); other days just
//   reheat and make rotis or rice. Two scheduled online orders: the weekly one before Sunday's batch, a top-up
//   before Wednesday's. Kitchen From Zero has the recipes, batch mode and the shopping list.
//   Supplies: what runs out, and when to reorder it, learned from when you actually buy.
//   Body and scooter: the daily routine is part of the day plan's blocks; the weekly and monthly ones are here.
// Pure: tested in day/tests/plan.test.mjs.

import { weekday, toMin, fromMin, addDays, parseYmd } from './core.mjs';

export const DEFAULT_FOOD = Object.freeze({
  batch: [{ day: 0, at: '10:00', mins: 120 }, { day: 3, at: '', mins: 90 }],   // at '': the evening cooking slot
  orderBig: { day: 6, at: '10:00' }, orderTop: { day: 2, at: '19:30' }
});
export function normFood(f) {
  const d = { ...DEFAULT_FOOD, ...(f && typeof f === 'object' ? f : {}) };
  const day = v => Number.isInteger(+v) && +v >= 0 && +v <= 6 ? +v : null;
  d.batch = (Array.isArray(d.batch) ? d.batch : DEFAULT_FOOD.batch)
    .map(b => ({ day: day(b && b.day), at: b && Number.isFinite(toMin(b.at)) ? b.at : '', mins: Math.max(30, Math.min(240, Math.round(+(b && b.mins) || 90))) }))
    .filter(b => b.day !== null).slice(0, 3);
  for (const k of ['orderBig', 'orderTop']) {
    const o = d[k] && typeof d[k] === 'object' ? d[k] : DEFAULT_FOOD[k];
    d[k] = o.off ? { off: true } : { day: day(o.day) ?? DEFAULT_FOOD[k].day, at: Number.isFinite(toMin(o.at)) ? o.at : DEFAULT_FOOD[k].at };
  }
  return d;
}

const BATCH_STEPS = [
  'Two pressure cookers at once: dal or rajma (soaked the night before) in one, rice or millet in the other.',
  'The other two burners: a dry sabzi, and a protein (chicken, egg curry, paneer or soya).',
  'While they cook, chop onions, tomatoes and greens for the next three days into boxes.',
  'Knead dough for three days; it keeps two to three days in a closed box in the fridge.',
  'Cool for 30 minutes, then box by day: dinners and lunch boxes, labelled. Into the fridge.',
  'Share the jobs: one cooks, one chops, one washes up as you go. Cooked food keeps 3 to 4 days in the fridge; reheat until steaming hot.'
];

/** Food on a date: a batch cook and/or an order. at: minute of the day, or null for "the evening cooking slot". */
export function foodFor(date, food) {
  const f = normFood(food), wd = weekday(date);
  const b = f.batch.find(x => x.day === wd);
  const covers = b ? (() => { const days = f.batch.map(x => x.day).sort((p, q) => p - q), i = days.indexOf(wd), next = days[(i + 1) % days.length];
    const n = ((next - wd + 7) % 7) || 7; return n; })() : 0;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const batch = b ? {
    mins: b.mins, at: b.at ? toMin(b.at) : null,
    title: 'Batch cook',
    say: `Batch cook, about ${b.mins} minutes: food for ${names[wd]} to ${names[(wd + covers - 1) % 7]}. Pick the dishes in Kitchen, then cook together.`,
    steps: BATCH_STEPS
  } : null;
  let order = null;
  for (const [k, kind] of [['orderBig', 'big'], ['orderTop', 'top']]) {
    const o = f[k];
    if (!o.off && o.day === wd) order = {
      kind, at: toMin(o.at), mins: 15, title: kind === 'big' ? 'Weekly grocery order' : 'Top-up order',
      say: kind === 'big' ? 'Weekly grocery order for the batch cook: Kitchen’s list plus the supplies that are due. One order, no shop trip.'
        : 'Top-up order for tomorrow’s batch: vegetables, milk, curd, eggs, bread.',
      steps: ['Open the shopping list in Dinachari or Kitchen and share it to yourself.', 'Add the supplies marked due.', 'Order on one app (BBnow, Instamart, Zepto or Blinkit) and pick a delivery slot when someone is home.', 'When it arrives: fridge items in first, then tick them in Kitchen.']
    };
  }
  return { batch, order };
}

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
