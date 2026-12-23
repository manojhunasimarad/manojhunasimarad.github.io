// Audit B11: one learning day for every app. Run in India's time zone, where the owner studies.
process.env.TZ = 'Asia/Kolkata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { studyDay, studyDayStart, STUDY_DAY_STARTS_HOUR } from '../clock-core.mjs';
import { todaySteps } from '../journey-core.mjs';
import { tally } from '../coach-core.mjs';
import { logSession, activity, emptyState } from '../learning-engine.mjs';
import { dayOf } from '../../day/core.mjs';

const ist = (d, hh, mm) => new Date(`2026-12-${String(d).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`).getTime();

test('the learning pages and Dinachari agree on the day at 23:59, 00:01, 03:59 and 04:00 IST', () => {
  assert.equal(STUDY_DAY_STARTS_HOUR, 4);
  const cases = [[ist(2, 23, 59), '2026-12-02'], [ist(3, 0, 1), '2026-12-02'], [ist(3, 3, 59), '2026-12-02'], [ist(3, 4, 0), '2026-12-03']];
  for (const [t, want] of cases) {
    assert.equal(studyDay(t), want, new Date(t).toString());
    assert.equal(dayOf(t), want, 'Dinachari ' + new Date(t).toString());
  }
  assert.equal(studyDayStart(ist(3, 1, 30)), ist(2, 4, 0));
});

test('a Learn round finished at 01:30 gives the Learn step for the same day Dinachari credits it to', () => {
  const at = ist(3, 1, 30), day = dayOf(at);
  const { steps } = todaySteps({ day, clockLog: [{ kind: 'learn', at, mins: 25 }] });
  const learn = steps.find(s => s.id === 'learn');
  assert.ok(learn, 'learn step exists');
  assert.equal(learn.done, true, 'the 01:30 round counts toward ' + day);
  const t = tally([{ kind: 'learn', at, mins: 25 }], new Date(ist(3, 2, 0)));
  assert.equal(t.todayMins, 25);
  // and not the next study day
  const next = todaySteps({ day: '2026-12-03', clockLog: [{ kind: 'learn', at, mins: 25 }] }).steps.find(s => s.id === 'learn');
  assert.equal(next.done, false);
});

test('a study session logged after midnight belongs to the evening before; earlier stored days are untouched', () => {
  let s = emptyState();
  s.sessions.old = { topic: 'python', minutes: 20, note: 'Recorded under the old rule', day: '2026-12-03', updated: ist(3, 0, 30) };
  s = logSession(s, { id: 'late', topic: 'python', minutes: 20, note: 'Wrote a counter after midnight' }, ist(3, 1, 0));
  assert.equal(s.sessions.late.day, '2026-12-02');
  assert.equal(s.sessions.old.day, '2026-12-03', 'historical data is not rewritten');
  assert.equal(activity(s, '2026-12-02').minutes >= 20, true);
});
