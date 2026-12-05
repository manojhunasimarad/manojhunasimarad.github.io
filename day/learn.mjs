// Disney prep, Learn the project: the shape of one concept, the three explanation styles and a validator.
// No DOM, no storage. The content lives in learn-a/b/c.mjs and is gathered in learn-index.mjs.
//
// One concept = one section of the ETL repo's step notes (src '4.4' = docs/steps/STEP-04, section 1.4), explained
// four ways: plain, ELI5, cheeky (same facts, lighter tone), plus a quick check, the serious interview answer
// and what breaks if you get it wrong. The style toggle changes only the explanation; the check, the interview
// line and the risk are always the accurate, serious version.

export const MODES = [
  { id: 'plain', name: 'Plain', hint: 'The straight explanation, tied to your project.' },
  { id: 'eli5', name: 'ELI5', hint: 'Explain like I’m 5: a picture in your head first.' },
  { id: 'cheeky', name: 'Cheeky', hint: 'Fun mode: same facts, much less serious.' }
];
export const MODE_IDS = MODES.map(m => m.id);

export const STEP_NAMES = {
  1: 'Data sources and profiling',
  2: 'Postgres landing zone and normalization',
  3: 'Batch with PySpark: bronze to silver',
  4: 'Star schema and SCD Type 2',
  5: 'Data quality framework',
  6: 'SQL analysis and dashboard',
  7: 'Performance tuning',
  8: 'Orchestration with Airflow',
  9: 'Streaming with Kafka',
  10: 'Cloud platforms and wrap-up',
  11: 'LLM enrichment of review comments',
  12: 'Interview extras around the project'
};

// The right answer is moved to a position taken from a hash of the id (a swap with the option that was there),
// so the correct answer is not always second, and stays the same every time the page loads.
const slot = id => { let h = 2166136261; for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h % 3; };

/** One concept. o = three answer options as written (a = index of the right one); the right one is then moved. */
export const c = (id, step, src, t, plain, eli5, cheeky, q, o, a, why, say, risk) => {
  const opts = [...o], to = slot(id);
  if (a !== to) [opts[a], opts[to]] = [opts[to], opts[a]];
  return Object.freeze({ id, step, src, t, plain, eli5, cheeky, q, o: Object.freeze(opts), a: to, why, say, risk });
};

export const textFor = (concept, mode) => concept[mode === 'eli5' ? 'eli5' : mode === 'cheeky' ? 'cheeky' : 'plain'];

/** Problems in a list of concepts, as sentences. An empty list means the content is well formed. */
export function validate(list) {
  const out = [], seen = new Set();
  for (const k of list) {
    const at = `${k.id || '(no id)'}: `;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(k.id || '')) out.push(at + 'id must be kebab-case');
    if (seen.has(k.id)) out.push(at + 'duplicate id'); seen.add(k.id);
    if (!Number.isInteger(k.step) || k.step < 1 || k.step > 12) out.push(at + 'step must be 1 to 12');
    if (typeof k.src !== 'string' || !k.src) out.push(at + 'src is missing');
    for (const f of ['t', 'plain', 'eli5', 'cheeky', 'q', 'why', 'say', 'risk'])
      if (typeof k[f] !== 'string' || k[f].trim().length < (f === 't' ? 3 : 12)) out.push(at + `${f} is missing or too short`);
    if (!Array.isArray(k.o) || k.o.length !== 3 || k.o.some(s => typeof s !== 'string' || !s.trim())) out.push(at + 'o needs exactly 3 non-empty options');
    else if (new Set(k.o).size !== 3) out.push(at + 'options must differ');
    if (!Number.isInteger(k.a) || k.a < 0 || k.a > 2) out.push(at + 'a must be 0, 1 or 2');
    if (k.plain && k.eli5 && k.cheeky && new Set([k.plain, k.eli5, k.cheeky]).size !== 3) out.push(at + 'the three styles must differ');
    for (const f of ['plain', 'eli5', 'cheeky', 'q', 'why', 'say', 'risk']) if (/\$\{/.test(k[f] || '')) out.push(at + `${f} contains an unexpanded template`);
  }
  return out;
}
