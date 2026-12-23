// Disney prep, Learn the project: every concept in order, grouped by step.
import { STEP_NAMES } from './learn.mjs';
import { STEP_1, STEP_2, STEP_3 } from './learn-a.mjs';
import { STEP_4, STEP_5, STEP_6, STEP_7, STEP_8 } from './learn-b.mjs';
import { STEP_9, STEP_10, STEP_11, EXTRAS } from './learn-c.mjs';

export const CONCEPTS = [...STEP_1, ...STEP_2, ...STEP_3, ...STEP_4, ...STEP_5, ...STEP_6, ...STEP_7, ...STEP_8, ...STEP_9, ...STEP_10, ...STEP_11, ...EXTRAS];
export const BY_ID = new Map(CONCEPTS.map(k => [k.id, k]));
export const STEPS = Object.keys(STEP_NAMES).map(Number).map(n => ({ n, name: STEP_NAMES[n], items: CONCEPTS.filter(k => k.step === n) }));
