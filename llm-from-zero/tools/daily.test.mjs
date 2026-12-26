import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_KEY, SYNC_LIMIT, completeToday, curiousTitle, decodeSyncPayload, discoverLocalModels, encodeSyncPayload,
  mergeSyncState, migrateLegacyProgress, orderedDailyItems, questionFor, readDailyState
} from '../daily-core.mjs';
import {playStaticOrPreview} from '../daily-audio.mjs';
import {createApp} from './serve.mjs';
import {once} from 'node:events';
import http from 'node:http';
import fs from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const json = async name => JSON.parse(await fs.readFile(new URL(`content/${name}.json`, root), 'utf8'));
const [course, studio, graph, quiz] = await Promise.all(['lessons', 'studio', 'learning-graph', 'quiz'].map(json));
const items = orderedDailyItems(course, studio);
const ids = items.map(item => item.id);
const timestamp = new Date('2026-12-20T12:00:00.000Z');
const fresh = () => ({
  schemaVersion: 1, updatedAt: timestamp.toISOString(), completed: [], currentDay: 0,
  streak: 2, lastDoneDate: '2026-12-19', quizPicked: {}
});

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    key: index => [...values.keys()][index] ?? null,
    get length() { return values.size; },
    values
  };
}

test('daily path includes every course lesson and all existing listening briefings', async () => {
  assert.equal(items.filter(item => item.kind === 'lesson').length, course.lessons.length);
  assert.equal(items.filter(item => item.kind === 'briefing').length, studio.episodes.length);
  assert.equal(new Set(ids).size, ids.length);
  for (const item of items) assert.notEqual(curiousTitle(item), `What changes when you explore ${item.title}?`, item.id);
  for (const item of items) assert.ok(questionFor(item, quiz.questions), `missing daily check for ${item.id}`);
  const scripts = await json('daily-audio-scripts');
  for (const item of items.slice(0, 5)) assert.ok(scripts.scripts[item.id], `missing ear-friendly script for ${item.id}`);
});

test('migration carries only demonstrated legacy lessons and leaves old records byte-for-byte intact', () => {
  const topic = graph.nodes.find(node => node.lessons.length);
  const oldLearning = JSON.stringify({topics: {[topic.id]: {status: 'demonstrated'}}});
  const oldNotes = JSON.stringify({python: {status: 'verified', note: 'kept'}});
  const storage = memoryStorage({
    'lfz-learning-v1': oldLearning,
    'lfz-studio-progress': oldNotes,
    'lfz-clock-log': JSON.stringify([{at: new Date('2026-12-18T18:00:00').getTime()}])
  });
  const migrated = migrateLegacyProgress(storage, items, graph, studio, timestamp);
  assert(topic.lessons.every(id => migrated.completed.includes(id)));
  assert.equal(migrated.lastDoneDate, '2026-12-18');
  assert.equal(storage.getItem('lfz-learning-v1'), oldLearning);
  assert.equal(storage.getItem('lfz-studio-progress'), oldNotes);
  assert.equal(DAILY_KEY, 'lfz-daily-v1');
});

test('completion increments a daily streak once and advances without losing prior completions', () => {
  const state = {...fresh(), completed: ['py-01'], currentDay: 1};
  const done = completeToday(state, 'py-02', items, new Date('2026-12-20T19:00:00'));
  assert.equal(done.streak, 3);
  assert.equal(done.currentDay, items.findIndex(item => item.id === 'py-03'));
  assert.deepEqual(done.completed.slice(0, 2), ['py-01', 'py-02']);
  assert.equal(completeToday(done, 'py-03', items, new Date('2026-12-20T20:00:00')).streak, 3);
});

test('sync unions completions and only a strictly newer payload replaces scalar state', () => {
  const local = {...fresh(), updatedAt: '2026-12-20T12:00:00.000Z', completed: ['py-01'], currentDay: 4, streak: 8};
  const older = {...fresh(), updatedAt: '2026-12-20T11:59:00.000Z', completed: ['py-02'], currentDay: 2, streak: 1};
  const preserved = mergeSyncState(local, older, ids);
  assert.deepEqual(preserved.state.completed, ['py-01', 'py-02']);
  assert.equal(preserved.state.currentDay, 4);
  assert.equal(preserved.state.streak, 8);
  assert.equal(preserved.scalarsUpdated, false);
  const newer = {...older, updatedAt: '2026-12-20T12:01:00.000Z', currentDay: 3, streak: 4};
  const replaced = mergeSyncState(local, newer, ids);
  assert.equal(replaced.state.currentDay, 3);
  assert.equal(replaced.state.streak, 4);
  assert.equal(replaced.scalarsUpdated, true);
});

test('sync round-trips UTF-8 data, clamps counters, and rejects oversized, malformed and XSS-shaped payloads', () => {
  const state = {...fresh(), completed: ['py-01'], currentDay: 999, streak: 99999};
  const encoded = encodeSyncPayload(state, ids);
  const decoded = decodeSyncPayload(encoded, ids);
  assert.equal(decoded.currentDay, ids.length - 1);
  assert.equal(decoded.streak, 3650);
  assert.deepEqual(decoded.completed, ['py-01']);
  assert.throws(() => decodeSyncPayload('a'.repeat(SYNC_LIMIT + 1), ids), /4,096/);
  assert.throws(() => decodeSyncPayload('not-base64!', ids), /decoded|malformed/);
  const xss = {...fresh(), completed: ['<img src=x onerror=alert(1)>']};
  const raw = Buffer.from(JSON.stringify(xss)).toString('base64url');
  assert.throws(() => decodeSyncPayload(raw, ids), /unknown lesson ID/);
  assert.throws(() => readDailyState({...fresh(), injected: '<script>'}, ids), /unexpected shape/);
});

test('missing or blocked audio falls back to preview exactly once', async () => {
  let previewCalls = 0;
  const audio = {pause() {}, load() {}, play: async () => { throw new Error('404'); }};
  assert.equal(await playStaticOrPreview(audio, './audio/py-01.mp3', () => previewCalls++), 'preview');
  audio.onerror();
  assert.equal(previewCalls, 1);
  const available = {pause() {}, load() {}, play: async () => {}};
  assert.equal(await playStaticOrPreview(available, './audio/py-01.mp3', () => previewCalls++), 'file');
  assert.equal(previewCalls, 1);
});

test('Ollama discovery fails quietly and only contacts the loopback endpoint', async () => {
  let requested = '';
  const unavailable = await discoverLocalModels(async url => { requested = url; throw new Error('offline'); });
  assert.equal(unavailable.ok, false);
  assert.deepEqual(unavailable.models, []);
  assert.equal(requested, 'http://localhost:11434/api/tags');
  const available = await discoverLocalModels(async () => ({
    ok: true, json: async () => ({models: [{name: 'qwen:local'}, {name: 'remote:cloud', remote_host: 'host'}]})
  }));
  assert.deepEqual(available.models, ['qwen:local']);
});

test('daily page, archived studio, build destinations and prompt file are served', async () => {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const file of [
      'studio.html', 'studio-legacy.html', 'daily.mjs', 'daily-core.mjs', 'daily-widgets.mjs',
      'daily-widget-registry.mjs', 'daily-audio.mjs',
      'daily.css', 'content/daily-audio-scripts.json', 'content/lessons.json', 'skills/llm-daily-tutor.md',
      'index.html'
    ]) assert.equal((await fetch(`${base}/${file}`)).status, 200, file);
    const shell = await (await fetch(`${base}/studio.html`)).text();
    assert.match(shell, /href="\.\/daily\.css"/);
    assert.match(shell, /src="\.\/daily\.mjs"/);
    assert.doesNotMatch(shell, /pyodide|Checking offline support|Loading voices|#setup/);
    const page = await (await fetch(`${base}/daily.mjs`)).text();
    assert.match(page, /http:\/\/localhost:11434\/api\/chat/);
    assert.doesNotMatch(page, /https:\/\/api\.github\.com|raw\.githubusercontent\.com|fetch\(['"]\/audio/);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('relative assets work at the site root and the GitHub Pages project subpath', async () => {
  const origin = createApp();
  origin.listen(0, '127.0.0.1');
  await once(origin, 'listening');
  const originPort = origin.address().port;
  const proxy = http.createServer((request, response) => {
    if (!request.url.startsWith('/llm-from-zero/')) {
      response.writeHead(404);
      response.end();
      return;
    }
    const upstream = http.request({
      hostname: '127.0.0.1', port: originPort,
      path: request.url.slice('/llm-from-zero'.length),
      headers: {host: `127.0.0.1:${originPort}`}
    }, result => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on('error', () => { response.writeHead(502); response.end(); });
    upstream.end();
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const rootBase = `http://127.0.0.1:${originPort}`;
  const subpathBase = `http://127.0.0.1:${proxy.address().port}/llm-from-zero`;
  try {
    for (const base of [rootBase, subpathBase]) {
      const shellResponse = await fetch(`${base}/studio.html`);
      assert.equal(shellResponse.status, 200);
      const shell = await shellResponse.text();
      const resources = [...shell.matchAll(/(?:href|src)="(\.\/[^"#?]+)"/g)].map(match => match[1]);
      for (const resource of resources) assert.equal((await fetch(new URL(resource, `${base}/studio.html`))).status, 200, `${base}${resource}`);
      for (const file of ['content/lessons.json', 'content/studio.json', 'content/learning-graph.json', 'content/quiz.json', 'content/daily-audio-scripts.json', 'index.html', 'sw.js']) {
        assert.equal((await fetch(`${base}/${file}`)).status, 200, `${base}/${file}`);
      }
      assert.equal((await fetch(`${base}/audio/py-01.mp3`)).status, 404, 'missing audio should trigger the browser preview fallback');
    }
  } finally {
    proxy.close();
    proxy.closeAllConnections();
    origin.close();
    origin.closeAllConnections();
  }
});

test('service worker updates its shell without precaching MP3s or warming Pyodide', async () => {
  const config = await fs.readFile(new URL('../config.js', import.meta.url), 'utf8');
  const worker = await fs.readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(config, /5\.6\.0-learning-workflow-20261226/);
  assert.match(config, /studio-legacy\.html/);
  assert.match(config, /daily-audio-scripts\.json/);
  assert.doesNotMatch(config, /audio\/[^'"]+\.mp3/);
  assert.doesNotMatch(worker, /warmPython\(\)\.catch/);
});

test('mobile shell declares safe-area tabs, large controls, keyboard focus and reduced motion', async () => {
  const css = await fs.readFile(new URL('../daily.css', import.meta.url), 'utf8');
  assert.match(css, /padding-bottom:\s*calc\(10px \+ env\(safe-area-inset-bottom/);
  assert.match(css, /min-height:\s*48px/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
