import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DSA_PROGRESS_KEY, readDsaProgress, serializeDsaProgress,
  summarizeDsaProgress, updateDsaProgress
} from '../dsa-core.mjs';
import {readFile} from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../content/dsa-tracker.json', import.meta.url), 'utf8'));

test('workbook import contains only tracker metadata and source links for all 455 items', () => {
  assert.equal(DSA_PROGRESS_KEY, 'lfz-dsa-progress-v1');
  assert.equal(catalog.items.length, 455);
  assert.equal(catalog.sections.length, 18);
  assert.equal(new Set(catalog.items.map(item => item.id)).size, 455);
  assert.ok(catalog.items.every(item => item.sourceUrls.length > 0));
  assert.ok(catalog.items.every(item => !Object.hasOwn(item, 'title') && !Object.hasOwn(item, 'notes')));
  const allowedHosts = ['leetcode.com', 'geeksforgeeks.org', 'codingninjas.com', 'takeuforward.org', 'youtube.com', 'interviewbit.com', 'spoj.com', 'naukri.com'];
  assert.ok(catalog.items.flatMap(item => item.sourceUrls).every(source => {
    const url = new URL(source);
    return url.protocol === 'https:' && allowedHosts.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
  }));
  const initial = readDsaProgress(null, catalog.items);
  assert.equal(summarizeDsaProgress(catalog.items, initial).notStarted, 455);
});

test('progress updates are immutable and backups round-trip statuses and review flags', () => {
  const initial = readDsaProgress(null, catalog.items);
  const id = catalog.items[0].id;
  const changed = updateDsaProgress(initial, id, {status: 'done', needsReview: true});
  assert.equal(initial[id].status, 'not_started');
  assert.deepEqual(changed[id], {status: 'done', needsReview: true});
  const restored = readDsaProgress(serializeDsaProgress(changed, catalog.items, '2026-01-02T03:04:05.000Z'), catalog.items);
  assert.deepEqual(restored, changed);
  assert.deepEqual(summarizeDsaProgress(catalog.items, restored), {
    total: 455, done: 1, inProgress: 0, notStarted: 454, needsReview: 1
  });
});

test('invalid states, unknown IDs, and unsupported backup schemas are rejected', () => {
  const items = [{id: 'item-1', status: 'not_started', needsReview: false}];
  assert.throws(() => readDsaProgress('not json', items), SyntaxError);
  assert.throws(() => readDsaProgress({schemaVersion: 9, progress: {}}, items), /supported DSA progress backup/);
  assert.throws(() => readDsaProgress({schemaVersion: 1, progress: {'other-id': {status: 'done', needsReview: false}}}, items), /unknown DSA item/);
  assert.throws(() => updateDsaProgress(readDsaProgress(null, items), 'item-1', {status: 'maybe'}), /Invalid DSA status/);
});
