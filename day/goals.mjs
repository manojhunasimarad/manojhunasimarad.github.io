// Dinachari: the three goals, and what each study block is for.
//   DSA: Striver's A2Z sheet (474 problems in the current official sheet), solved problems come back for revision.
//   GenAI Data Scientist job: LLM From Zero, ML and statistics, SQL, GenAI system design, applications, mocks.
//   Federated learning paper: milestones from reading to submission.
// Pure: tested in day/tests/plan.test.mjs.

import { weekday, addDays } from './core.mjs';

export const A2Z_TOTAL = 474;
export const A2Z_STEPS = Object.freeze([
  ['basics', 'Learn the basics'], ['sorting', 'Sorting'], ['arrays', 'Arrays'], ['bsearch', 'Binary search'],
  ['strings', 'Strings, basic and medium'], ['linked', 'Linked list'], ['recursion', 'Recursion and backtracking'],
  ['bits', 'Bit manipulation'], ['stack', 'Stack and queue'], ['window', 'Sliding window and two pointers'], ['heaps', 'Heaps'],
  ['greedy', 'Greedy'], ['btree', 'Binary trees'], ['bst', 'Binary search trees'], ['graphs', 'Graphs'],
  ['dp', 'Dynamic programming'], ['tries', 'Tries'], ['strhard', 'Strings, hard']
].map(([id, t], i) => ({ id, t, n: i + 1 })));
export const STEP = Object.fromEntries(A2Z_STEPS.map(s => [s.id, s]));

export const TRACKS = Object.freeze({
  dsa: { id: 'dsa', name: 'DSA: Striver A2Z', short: 'DSA',
    how: 'One problem at a time. 10 minutes on paper before any code. Stuck at 25 minutes: watch the explanation, close it, then write it yourself.' },
  revise: { id: 'revise', name: 'DSA revision', short: 'DSA revision',
    how: 'Re-solve the problems that are due, from a blank file, without looking. Rate each one honestly: that decides when it comes back. Nothing due yet (the first days): re-solve this week’s problems from memory, then start a new one.' },
  job: { id: 'job', name: 'GenAI Data Scientist job', short: 'GenAI job',
    how: 'Today’s step in LLM From Zero, or ML and statistics, SQL or GenAI system design. Use O’Reilly or Udemy with the phone face down.' },
  paper: { id: 'paper', name: 'Federated learning paper', short: 'FL paper',
    how: 'The next milestone: read and note, reproduce, try your idea, run experiments, write. Close the session with one line on what is next.' }
});

export const PAPER_STEPS = Object.freeze([
  { id: 'lit', t: 'Read and note the key papers (FedAvg, FedProx, SCAFFOLD, personalised FL, and the ones closest to your idea)', weeks: 3 },
  { id: 'question', t: 'Write the research question and the gap in one paragraph; agree it with your guide', weeks: 1 },
  { id: 'baseline', t: 'Reproduce a baseline: FedAvg on a non-IID split of a standard dataset', weeks: 3 },
  { id: 'method', t: 'Implement your method', weeks: 3 },
  { id: 'experiments', t: 'Experiments and ablations, with the results tables', weeks: 3 },
  { id: 'draft', t: 'Full draft: introduction, related work, method, results', weeks: 3 },
  { id: 'revise', t: 'Feedback from your guide, then revise', weeks: 2 },
  { id: 'submit', t: 'Submit', weeks: 1 }
]);
export const JOB_WEEKLY = Object.freeze([
  { id: 'apply', t: 'Apply to 5 roles (GenAI, data scientist, ML engineer)', n: 5 },
  { id: 'sql', t: 'Solve 5 SQL problems', n: 5 },
  { id: 'mock', t: 'One mock interview: ML, GenAI or DSA', n: 1 },
  { id: 'project', t: 'One hour on a portfolio project or its write-up', n: 1 }
]);

/* How much study a day holds, by intensity. Minutes for the morning, after-work and night blocks; weekends have
   three longer blocks. */
export const INTENSITY = Object.freeze({
  // office: the evening after a day at the office and a long ride home is lighter than a work-from-home evening
  steady: { name: 'Steady', am: 30, pm: 45, night: 30, office: [30, 20], we: [90, 60, 45] },
  push: { name: 'Push', am: 45, pm: 60, night: 45, office: [45, 30], we: [120, 90, 60] },
  sprint: { name: 'Sprint', am: 60, pm: 75, night: 60, office: [60, 45], we: [150, 120, 90] }
});

/** What each study block is for on a date: mornings DSA (a fresh mind for new problems), after work the job track,
    nights the paper three days a week and DSA revision on the others. Weekends: paper, job, DSA. */
export function tracksFor(date) {
  const wd = weekday(date);
  if (wd === 6) return ['paper', 'job', 'dsa'];
  if (wd === 0) return ['dsa', 'job', 'paper'];
  return { am: 'dsa', pm: 'job', night: [1, 3, 5].includes(wd) ? 'paper' : 'revise' };
}

/** Striver progress: solved (with what was solved before Dinachari), the current step, the pace and the finish date. */
export function a2z({ recs = [], base = 0, perWeek = 20, today }) {
  const solved = Math.min(A2Z_TOTAL, base + recs.length);
  const recent = recs.filter(r => r.d > addDays(today, -14)).length;
  const pace = recent >= 4 ? recent / 2 : perWeek;              // a week; your own pace once there is some
  const left = A2Z_TOTAL - solved;
  const weeks = pace > 0 ? left / pace : Infinity;
  const finish = Number.isFinite(weeks) ? addDays(today, Math.ceil(weeks * 7)) : '';
  const last = recs.length ? recs.reduce((a, b) => (b.at || 0) > (a.at || 0) ? b : a) : null;
  const step = last && STEP[last.step] ? STEP[last.step] : A2Z_STEPS[0];
  const week = recs.filter(r => r.d > addDays(today, -7)).length;
  return { solved, left, pct: Math.round(100 * solved / A2Z_TOTAL), pace: Math.round(pace * 10) / 10, finish, step, week, perWeek, own: recent >= 4 };
}

/** The paper: the next milestone and a date for each, counted from today at the planned weeks. */
export function paperPlan(done = {}, today) {
  let d = today;
  return PAPER_STEPS.map(s => {
    if (done[s.id]) return { ...s, done: done[s.id] };
    d = addDays(d, s.weeks * 7);
    return { ...s, due: d };
  });
}
