export const DSA_PROGRESS_KEY = 'lfz-dsa-progress-v1';
export const DSA_STATUSES = ['not_started', 'in_progress', 'done'];

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function initialProgress(items) {
  if (!Array.isArray(items)) throw new TypeError('DSA items must be an array.');
  const progress = {};
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id || Object.hasOwn(progress, item.id)) {
      throw new TypeError('Every DSA item must have a unique ID.');
    }
    if (item.status !== undefined && !DSA_STATUSES.includes(item.status)) {
      throw new TypeError(`Invalid initial DSA status for ${item.id}.`);
    }
    if (item.needsReview !== undefined && typeof item.needsReview !== 'boolean') {
      throw new TypeError(`Invalid initial review marker for ${item.id}.`);
    }
    progress[item.id] = {
      status: item.status || 'not_started',
      needsReview: item.needsReview === true
    };
  }
  return progress;
}

export function readDsaProgress(serialized, items) {
  const progress = initialProgress(items);
  if (serialized === null || serialized === undefined || serialized === '') return progress;

  const payload = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  if (!isRecord(payload) || payload.schemaVersion !== 1 || !isRecord(payload.progress)) {
    throw new TypeError('This is not a supported DSA progress backup.');
  }
  const knownIds = new Set(items.map(item => item.id));
  for (const [id, record] of Object.entries(payload.progress)) {
    if (!knownIds.has(id)) throw new TypeError(`The backup contains an unknown DSA item: ${id}.`);
    if (!isRecord(record) || !DSA_STATUSES.includes(record.status) || typeof record.needsReview !== 'boolean') {
      throw new TypeError(`The backup has invalid progress for ${id}.`);
    }
    progress[id] = {status: record.status, needsReview: record.needsReview};
  }
  return progress;
}

export function updateDsaProgress(progress, id, patch) {
  if (!isRecord(progress) || !Object.hasOwn(progress, id)) throw new TypeError(`Unknown DSA item: ${id}.`);
  if (!isRecord(patch) || Object.keys(patch).some(key => !['status', 'needsReview'].includes(key))) {
    throw new TypeError('DSA progress updates may change only status or review marker.');
  }
  if (Object.hasOwn(patch, 'status') && !DSA_STATUSES.includes(patch.status)) {
    throw new TypeError(`Invalid DSA status for ${id}.`);
  }
  if (Object.hasOwn(patch, 'needsReview') && typeof patch.needsReview !== 'boolean') {
    throw new TypeError(`Invalid review marker for ${id}.`);
  }
  return {...progress, [id]: {...progress[id], ...patch}};
}

export function serializeDsaProgress(progress, items, updatedAt = new Date().toISOString()) {
  const validated = readDsaProgress({schemaVersion: 1, progress}, items);
  if (typeof updatedAt !== 'string' || Number.isNaN(Date.parse(updatedAt))) {
    throw new TypeError('The DSA backup timestamp must be a valid date.');
  }
  return JSON.stringify({schemaVersion: 1, updatedAt, progress: validated}, null, 2);
}

export function summarizeDsaProgress(items, progress) {
  const summary = {total: items.length, done: 0, inProgress: 0, notStarted: 0, needsReview: 0};
  for (const item of items) {
    const state = progress[item.id];
    if (!state) continue;
    if (state.status === 'done') summary.done += 1;
    else if (state.status === 'in_progress') summary.inProgress += 1;
    else summary.notStarted += 1;
    if (state.needsReview) summary.needsReview += 1;
  }
  return summary;
}
