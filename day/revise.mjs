// Dinachari: solved DSA problems come back for revision at the right time (FSRS, via ts-fsrs, MIT).
// Logging a problem is its first review: how it went (needed the video, a struggle, fine, easy) sets when it is
// due again. Re-solving it from a blank file is the next review. Days only: no same-day learning steps.
// Pure apart from the clock you pass in. Tested in day/tests/plan.test.mjs.

import { fsrs, createEmptyCard, Rating } from './vendor/ts-fsrs.mjs';

const F = fsrs({ enable_short_term: false, enable_fuzz: false, maximum_interval: 180, request_retention: 0.9 });
export const GRADES = Object.freeze([
  { id: 'again', name: 'Needed the solution', r: Rating.Again },
  { id: 'hard', name: 'Solved, with a struggle', r: Rating.Hard },
  { id: 'good', name: 'Solved', r: Rating.Good },
  { id: 'easy', name: 'Easy', r: Rating.Easy }
]);
const G = Object.fromEntries(GRADES.map(g => [g.id, g.r]));

const toJson = c => ({ ...c, due: +new Date(c.due), last_review: c.last_review ? +new Date(c.last_review) : null });
const fromJson = c => ({ ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined });

/** A first review: the card after solving it for the first time. */
export function firstReview(grade, now = Date.now()) {
  return review(toJson(createEmptyCard(new Date(now))), grade, now);
}
/** The card after one more review. */
export function review(card, grade, now = Date.now()) {
  const r = F.next(fromJson(card), new Date(now), G[grade] ?? Rating.Good);
  return toJson(r.card);
}
/** Problems due for revision by the end of a day (end: ms), oldest due first. */
export function due(recs, end) {
  return recs.filter(r => r && r.card && r.card.due <= end).sort((a, b) => a.card.due - b.card.due);
}
/** Days until a card is due again, for "back in 6 days". */
export const daysUntil = (card, now = Date.now()) => Math.max(0, Math.round((card.due - now) / 864e5));
