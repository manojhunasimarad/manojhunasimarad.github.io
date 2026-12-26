export const MAX_SUM_TO_STEPS = 12;

export function sumToTrace(n) {
  if (!Number.isInteger(n)) throw new TypeError('Choose a whole number.');
  if (n > MAX_SUM_TO_STEPS) throw new RangeError(`Choose ${MAX_SUM_TO_STEPS} or less for this small visual example.`);
  if (n <= 0) return [{added: null, total: 0, message: 'No number is added. The total stays 0, so the answer is 0.'}];

  const steps = [{added: null, total: 0, message: 'Start with an empty total: 0.'}];
  let total = 0;
  for (let value = 1; value <= n; value++) {
    const previous = total;
    total += value;
    steps.push({added: value, total, message: `Add ${value}: ${previous} + ${value} = ${total}.`});
  }
  return steps;
}
