// The focus session: one loop you can use for anything you learn.
//
//   1 Recall    answer from memory before anything new (retrieval practice; on day one, a pre-test)
//   2 Learn     one idea, in the style you pick, with where to go deeper on O'Reilly, Udemy, LinkedIn
//   3 Practise  do it: write the SQL and run it, or work out what breaks
//   4 Explain   in your own words, then compare with the interview line (the Feynman step)
//   5 Close     what was hard, the first step next time, and when this comes back (spaced repetition)
//
// Pure rules here; the screen is session-view.mjs. Records in day.v1 (they sync):
//   srs:<concept>   { due, step, n, ok }    when an idea comes back for recall
//   sess:<id>       { at, goal, mins, concept, recall: [ok…], practice, explain, hard, nextStep }

import { CONCEPTS, BY_ID } from './learn-index.mjs';
import { tasksFor, TASKS } from './sql-tasks.mjs';

export const LENGTHS = [5, 10, 25];
export const INTERVALS = [1, 3, 7, 14, 30];   // days until the next recall, by step
export const STAGES = [
  { id: 'recall', name: 'Recall', share: 0.2, why: 'Pulling an answer out of memory strengthens it far more than reading it again. Guess even when unsure: a wrong guess, corrected at once, still helps.' },
  { id: 'learn', name: 'Learn', share: 0.3, why: 'One idea at a time, in the style that clicks for you. Depth comes from your O’Reilly, Udemy and LinkedIn Learning access, each used for what it is best at.' },
  { id: 'practise', name: 'Practise', share: 0.3, why: 'Doing it with your own hands is what turns “I understand” into “I can”. Struggle a little before each hint: that effort is the learning.' },
  { id: 'explain', name: 'Explain', share: 0.1, why: 'If you cannot say it simply, you do not know it yet. Writing it shows you the gap; then compare with how you would say it in an interview.' },
  { id: 'close', name: 'Close', share: 0.1, why: 'A session ends on purpose: note what was hard, decide the first step for next time, and let the schedule bring this idea back before you forget it.' }
];
export const GOALS = [
  { id: 'sql', name: 'SQL for a data interview', note: 'Disney is back: the SQL round first.',
    order: ['x-sql-basics', 's6-window', 'x-topn', 's4-grain', 's6-ten', 's6-metrics', 's2-normal', 's2-constraints', 'x-snowflake-schema', 's4-facts-dims', 's7-postgres'] },
  { id: 'etl', name: 'ETL and data engineering', note: 'Your ETL project, idea by idea, in pipeline order.', order: CONCEPTS.map(k => k.id) },
  { id: 'interview', name: 'Interview extras', note: 'The questions around the project: DSA patterns, design, the two-minute story.',
    order: ['x-two-min', 'x-sql-basics', 'x-topn', 'x-dsa', 'x-snowflake-schema', 'x-rdd', 'x-design', 'x-why'] }
];
export const GOAL_BY_ID = new Map(GOALS.map(g => [g.id, g]));

/** Seconds per stage for a session length; recall gets one question per ~minute of its share. */
export function plan(mins) {
  const total = (LENGTHS.includes(+mins) ? +mins : 10) * 60;
  const secs = STAGES.map(s => Math.round(total * s.share / 15) * 15);
  secs[1] += total - secs.reduce((a, b) => a + b, 0);
  return { total, stages: STAGES.map((s, i) => ({ ...s, secs: secs[i] })), recallCount: mins <= 5 ? 1 : mins <= 10 ? 2 : 3 };
}

const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
/** The next spaced-repetition state after an answer. Right moves one step out; wrong comes back tomorrow. */
export function schedule(prev, ok, today) {
  const step = ok ? Math.min((prev ? prev.step : -1) + 1, INTERVALS.length - 1) : 0;
  return { step, due: addDays(today, INTERVALS[step]), n: ((prev && prev.n) || 0) + 1, ok: !!ok, last: today };
}

/**
 * What this session holds. srs: Map id → {due, step}; learned: Set of ideas ticked "I can explain";
 * solved: Set of SQL task ids. Returns { learn, recall: [{concept, kind}], task, pretest }.
 */
export function pick({ goal = 'sql', mins = 10, srs = new Map(), learned = new Set(), solved = new Set(), today, seed = 0 }) {
  const g = GOAL_BY_ID.get(goal) || GOALS[0], p = plan(mins);
  const order = g.order.filter(id => BY_ID.has(id));
  const seen = id => learned.has(id) || srs.has(id);
  const learn = BY_ID.get(order.find(id => !learned.has(id)) || order[seed % order.length]);
  // Recall: due ideas first (most overdue first), then anything seen before; never the idea you are about to learn.
  const due = [...srs.entries()].filter(([id, r]) => r.due <= today && id !== learn.id && BY_ID.has(id)).sort((a, b) => a[1].due < b[1].due ? -1 : 1).map(([id]) => id);
  const old = CONCEPTS.map(k => k.id).filter(id => seen(id) && !due.includes(id) && id !== learn.id);
  const rot = old.length ? (seed % old.length) : 0;
  let recall = [...due, ...old.slice(rot), ...old.slice(0, rot)].slice(0, p.recallCount).map(id => ({ concept: BY_ID.get(id), kind: 'recall' }));
  const pretest = recall.length === 0;
  if (pretest) recall = [{ concept: learn, kind: 'pretest' }];   // day one: guess first, learn right after
  const tasks = tasksFor(learn.id), task = tasks.find(t => !solved.has(t.id)) || tasks[0] || (goal === 'sql' ? TASKS.find(t => !solved.has(t.id)) || TASKS[0] : null);
  return { goal: g, learn, recall, task, pretest, plan: p };
}

/* ------------------------------------------------------------------ going deeper, with what you pay for */
const q = s => encodeURIComponent(s);
export const searchTerm = k => k.t.replace(/\(.*?\)/g, '').split(/[:;]| and the | vs /)[0].replace(/\b(Why|What|How|The|Your|Every|One|Ten)\b/g, '').replace(/\s+/g, ' ').trim();
const domain = k => k.step === 12 && /SQL|Top-N|window/i.test(k.t) ? 'SQL' : k.step === 6 || /SQL|window/i.test(k.t) ? 'SQL' : 'data engineering';
/** The three platforms, each for what it does best. */
export function deeper(k) {
  const term = searchTerm(k), d = domain(k);
  return [
    { id: 'oreilly', name: 'O’Reilly', use: 'Read one chapter for depth. Search inside books, read the section, skip the rest.', when: 'Tonight, 20 min', url: `https://learning.oreilly.com/search/?q=${q(term + ' ' + d)}&type=book` },
    { id: 'udemy', name: 'Udemy', use: 'Watch one hands-on lecture at 1.5×, then pause and type along. Pick the highest-rated, most recent course.', when: 'Next session’s Learn', url: `https://www.udemy.com/courses/search/?q=${q(term + ' ' + d)}&sort=highest-rated` },
    { id: 'linkedin', name: 'LinkedIn Learning', use: 'A five-minute overview on the phone, for a commute or a refresher before an interview.', when: 'On the move', url: `https://www.linkedin.com/learning/search?keywords=${q(term)}` }
  ];
}

/** A whole session in one line, for the log and the close screen. */
export function summary(s) {
  const r = s.recall || [], ok = r.filter(Boolean).length;
  return `${s.mins} min · ${r.length ? `recall ${ok}/${r.length}` : 'pre-test'} · learned ${s.title || s.concept}${s.practice ? ' · ' + s.practice : ''}`;
}
