// Dinachari: keeping the home clean without a big weekend of it. One short job a day, spread over the week so
// office days, the Tuesday fast and Wednesday's batch cook stay light, and the monthly jobs one Sunday each in turn. Every job says how, step by step, so the
// phone can read it out while you do it. Kitchen From Zero looks after the kitchen's own jobs (bottles, cooker
// gaskets, fridge, purifier); Dinachari shows the ones that are due next to these and can tick them there.
// Pure: no DOM, no storage. Tested in day/tests/clean.test.mjs.

import { weekday, parseYmd } from './core.mjs';

/* days: weekdays (0 Sunday … 6 Saturday) for weekly jobs. every + slot: monthly jobs, done on a Sunday; never done
   yet, each waits for its own Sunday of four (slot), so they don't all fall on the first one. */
export const HOME_JOBS = Object.freeze([
  { id: 'tidy', t: 'Ten-minute tidy', area: 'Room', mins: 10, days: [1, 3, 4], steps: [
    'Clothes: hang up what you will wear again; the rest goes in the laundry bag.',
    'Desk and bed: books, chargers and papers back in their place; cups and plates to the kitchen.',
    'Waste: tie the wet-waste bag for the morning pickup, and keep dry waste (paper, plastic) in its own bag.',
    'Two minutes on the floor: anything lying there goes back where it lives.'] },
  { id: 'bathroom', t: 'Bathroom and toilet', area: 'Bathroom', mins: 20, days: [6], steps: [
    'Pour toilet cleaner under the rim and leave it for 10 minutes. Use one cleaner at a time: never mix a bleach cleaner with an acid toilet cleaner, the fumes are poisonous.',
    'Spray the tiles, tap and wash basin with bathroom cleaner. While it works, wipe the mirror with a dry cloth.',
    'Scrub inside the toilet bowl with the brush, then wipe the seat, lid, flush button and outside with a cloth kept only for the toilet.',
    'Scrub the basin, tap and floor tiles, and pull the hair out of the drain.',
    'Rinse with a bucket of water, push the water to the drain, and leave the door and window open to dry.',
    'Rinse the brush and gloves, then wash your hands.'] },
  { id: 'floors', t: 'Sweep and mop the floor', area: 'Floors', mins: 20, days: [5], steps: [
    'Fan off, window open. Lift the mats, chairs and anything on the floor.',
    'Sweep from the far corner towards the door, under the bed and behind the door too. Dust goes in the dry-waste bin.',
    'Half a bucket of water with one capful of floor cleaner. Wring the mop well: a wet mop leaves streaks.',
    'Mop from the far corner backwards to the door, so you never step on the wet floor.',
    'Rinse and wring the mop and hang it in the sun. Keep off the floor for 10 minutes.'] },
  { id: 'laundry', t: 'Laundry, bedsheet and pillow covers', area: 'Bed and clothes', mins: 30, days: [6], steps: [
    'Strip the bedsheet and pillow covers; collect the towels and the week’s clothes.',
    'Empty the pockets. Keep whites and light colours apart from dark ones.',
    'Wash: in the machine, or soak 20 minutes in detergent water and scrub collars, cuffs and socks.',
    'Dry in the sun if you can: sunlight helps with smells and dust mites.',
    'Fresh bedsheet and covers on. Fold the dry clothes and put them away the same day.'] },
  { id: 'dust', t: 'Dust the room, desk and shoe rack', area: 'Room', mins: 15, days: [0], steps: [
    'Top to bottom: cupboard tops, shelves and window sills, then the desk. The floor comes last.',
    'Use a slightly damp microfibre cloth: a dry one only moves the dust around.',
    'Wipe the switches, door handles, the remote and your phone.',
    'Laptop: switch it off, dry cloth on the screen; for the keys, a drop of isopropyl alcohol on the cloth, never on the laptop.',
    'Shoe rack: knock the dust out of the shoes, wipe the rack, leave the shoes to air.'] },
  { id: 'fans', t: 'Fan blades and lights', area: 'Room', mins: 15, every: 30, slot: 0, steps: [
    'Switch the fan off at the switch and wait until it stops. Stand on something steady.',
    'Slide an old pillow cover over each blade and pull it back towards you: the dust stays inside the cover.',
    'Wipe the blades with a damp cloth, then the light covers and tube lights, switched off.',
    'Sweep afterwards: some dust always lands on the floor.'] },
  { id: 'windows', t: 'Windows, mesh and sliding tracks', area: 'Room', mins: 20, every: 30, slot: 1, steps: [
    'Brush the mesh dry with a soft brush first, then wipe it with a damp cloth.',
    'Glass: glass cleaner, or vinegar and water half and half, wiped off with a microfibre cloth or newspaper.',
    'Sliding tracks: brush out the dust and dead insects, then wipe with a damp cloth.',
    'Grill and sill last.'] },
  { id: 'mattress', t: 'Mattress and pillows: turn and air', area: 'Bed and clothes', mins: 10, every: 30, slot: 2, steps: [
    'Strip the bed. Turn the mattress head to foot, and flip it if both sides can be slept on.',
    'Beat or vacuum the mattress and pillows to get the dust out.',
    'Put the pillows, and the mattress if you can carry it, in the sun for two hours.',
    'Fresh covers on.'] },
  { id: 'deepbath', t: 'Bathroom deep clean: grout, drain, bucket', area: 'Bathroom', mins: 25, every: 30, slot: 3, steps: [
    'Scrub the tile grout and corners with an old toothbrush and bathroom cleaner.',
    'Lift the drain cover, clear the hair and slime, and pour hot water down.',
    'Scrub the bucket and mug inside and under the base, where slime forms.',
    'Wipe the geyser switch, both sides of the door and the exhaust fan grill, with the power off.',
    'Rinse everything and leave the window open to air.'] }
]);
export const JOB = Object.fromEntries(HOME_JOBS.map(j => [j.id, j]));

const dayNum = s => { const d = parseYmd(s); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
const daysBetween = (a, b) => dayNum(b) - dayNum(a);

/** The last date each job was done, from records {d, j}. */
export function lastDone(recs) {
  const out = {};
  for (const r of recs || []) if (r && r.j && r.d && (!out[r.j] || r.d > out[r.j])) out[r.j] = r.d;
  return out;
}

/** The home jobs for a date: [{job, done}]. off: {id: true} for jobs turned off in Settings. */
export function jobsOn(date, recs = [], off = {}) {
  const wd = weekday(date), last = lastDone((recs || []).filter(r => r.d < date)), today = new Set((recs || []).filter(r => r.d === date).map(r => r.j));
  const out = [];
  for (const job of HOME_JOBS) {
    if (off[job.id]) continue;
    let due;
    if (job.days) due = job.days.includes(wd);
    else {
      if (wd !== 0) continue;
      due = last[job.id] ? daysBetween(last[job.id], date) >= job.every - 3 : Math.floor(dayNum(date) / 7) % 4 === job.slot;
    }
    if (due || today.has(job.id)) out.push({ job, done: today.has(job.id) });
  }
  return out;
}

/** What the phone says at cleaning time, and the steps it can read out one at a time. kitchen: Kitchen's due
    jobs [{id, t, s, how}], the bigger ones only. */
export function cleanWords(list, kitchen = []) {
  const left = list.filter(x => !x.done);
  if (!left.length && !kitchen.length) return null;
  const mins = left.reduce((n, x) => n + x.job.mins, 0) + kitchen.length * 5;
  const names = [...left.map(x => x.job.t.toLowerCase()), ...kitchen.map(k => (k.s || k.t.split(':')[0]).toLowerCase())];
  const say = `Cleaning, about ${mins} minutes: ${joinAnd(names)}.` + (left.length && left[0].job.steps.length ? ' Tap the notification and I will read the steps one at a time.' : '');
  const steps = [...left.flatMap(x => x.job.steps.map((s, i) => (left.length > 1 || kitchen.length) && i === 0 ? `${x.job.t}: ${s}` : s)),
    ...kitchen.map(k => `${k.s || k.t}: ${k.how}`)];
  return { say, steps, mins };
}

export function joinAnd(list) {
  const a = list.filter(Boolean);
  return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}
