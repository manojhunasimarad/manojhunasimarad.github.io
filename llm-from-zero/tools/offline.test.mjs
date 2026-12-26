// Offline download honesty (audit B07). The real sw.js runs inside a VM with fake caches and a fake network.
// A controlled test that returned 404 for studio.html and pyodide.asm.wasm used to end with ok:true.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { finishedText } from '../offline.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function makeWorker({ fail = new Set(), flaky = new Set() } = {}) {
  const listeners = {}, stores = new Map(), fetched = [], attempts = new Map();
  const key = r => typeof r === 'string' ? r : r.url;
  class FakeCache {
    constructor() { this.m = new Map(); }
    async match(r) { const k = key(r).split('?')[0]; return this.m.has(k) ? this.m.get(k).clone() : undefined; }
    async put(r, res) { this.m.set(key(r).split('?')[0], res); }
    async addAll(list) { for (const p of list) { const url = new URL(p, scope).href; const r = await net(url); if (!r.ok) throw new TypeError('addAll failed: ' + url); await this.put(url, r); } }
  }
  const scope = 'https://example.test/llm-from-zero/';
  const caches = { open: async n => { if (!stores.has(n)) stores.set(n, new FakeCache()); return stores.get(n); }, keys: async () => [...stores.keys()], delete: async n => stores.delete(n) };
  async function net(url) {
    url = key(url); fetched.push(url);
    const name = url.split('/').pop().split('?')[0];
    const n = (attempts.get(name) || 0) + 1; attempts.set(name, n);
    if (flaky.has(name) && n === 1) throw new TypeError('network error');
    if (fail.has(name)) return new Response('missing', { status: 404 });
    if (name === 'pyodide-lock.json') return new Response(JSON.stringify({ packages: { numpy: { file_name: 'numpy-2.0-wasm.whl', depends: [] } } }), { status: 200 });
    return new Response('ok:' + name, { status: 200 });
  }
  const self = { registration: { scope }, addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const ctx = vm.createContext({ self, caches, fetch: net, URL, Request, Response, AbortSignal, console, setTimeout, Promise, Set, Map, JSON, String, Error, TypeError });
  ctx.importScripts = f => vm.runInContext(read(f), ctx);
  vm.runInContext(read('sw.js'), ctx);
  const send = async data => {
    const msgs = []; let wait = Promise.resolve();
    listeners.message({ data, source: { postMessage: m => msgs.push(JSON.parse(JSON.stringify(m))) }, waitUntil: p => { wait = p; } });
    await wait; return msgs;
  };
  const install = async () => { let wait; listeners.install({ waitUntil: p => { wait = p; } }); return wait; };
  return { send, install, fetched, ctx };
}

test('404 for studio.html and pyodide.asm.wasm is reported as a failure, by name, never as success', async () => {
  const w = makeWorker({ fail: new Set(['studio.html', 'pyodide.asm.wasm']) });
  const msgs = await w.send({ type: 'offline-all' });
  const end = msgs.at(-1);
  assert.equal(end.finished, true);
  assert.equal(end.ok, false);
  const names = end.failed.map(f => f.file);
  assert.ok(names.includes('studio.html'), names.join());
  assert.ok(names.includes('pyodide.asm.wasm'), names.join());
  assert.equal(end.reading, false);
  assert.equal(end.execution, false);
  assert.doesNotMatch(finishedText(end), /^Done/);
  assert.match(finishedText(end), /studio\.html \(404\)/);
});

test('Python failing does not hide that reading works offline', async () => {
  const w = makeWorker({ fail: new Set(['pyodide.asm.wasm']) });
  const end = (await w.send({ type: 'offline-all' })).at(-1);
  assert.equal(end.ok, false);
  assert.equal(end.reading, true);
  assert.equal(end.execution, false);
  assert.match(finishedText(end), /You can still read every lesson offline/);
});

test('a transient network error is retried and the download can still succeed', async () => {
  const w = makeWorker({ flaky: new Set(['studio.html', 'python_stdlib.zip', 'numpy-2.0-wasm.whl']) });
  const end = (await w.send({ type: 'offline-all' })).at(-1);
  assert.deepEqual(end.failed, []);
  assert.equal(end.ok, true);
  assert.equal(end.reading, true);
  assert.equal(end.execution, true);
  assert.match(finishedText(end), /^Done/);
});

test('installing the worker saves the app but does not download Python (reading never needs it)', async () => {
  const w = makeWorker();
  await w.install();
  assert.ok(w.fetched.some(u => u.endsWith('/studio.html')));
  assert.equal(w.fetched.filter(u => /pyodide|python_stdlib/.test(u)).length, 0, w.fetched.filter(u => /pyodide/.test(u)).join());
  const status = (await w.send({ type: 'offline-status' })).at(-1);
  assert.equal(status.reading, true);
  assert.equal(status.execution, false);
});

test('studio-ready reflects what is really cached', async () => {
  const w = makeWorker();
  assert.equal((await w.send({ type: 'studio-ready' })).at(-1).ok, false, 'nothing cached yet');
  await w.install();
  assert.equal((await w.send({ type: 'studio-ready' })).at(-1).ok, true);
});

test('every file the two pages load is in the offline precache list (new files cannot be forgotten)', () => {
  const ctx = { self: {} }; vm.runInNewContext(read('config.js'), ctx);
  const pre = new Set(ctx.self.LFZ_CONFIG.precache.map(p => path.normalize(p.replace(/^\.\//, ''))));
  const seen = new Set();
  const walk = f => {
    if (seen.has(f) || !fs.existsSync(path.join(root, f))) return; seen.add(f);
    const s = read(f);
    const re = /(?:import\s[^;]*?from\s*|import\s*\(\s*|import\s+)["'](\.\/[^"']+)["']|<script[^>]*src=["']([^"']+)["']|<link[^>]*href=["']([^"']+\.(?:css|webmanifest))["']|fetch\(["'`](content\/[^"'`]+)["'`]|new Worker\(["']([^"']+)["']/g;
    for (const m of s.matchAll(re)) { const r = m[1] || m[2] || m[3] || m[4] || m[5]; if (!/^https?:/.test(r)) walk(path.normalize(path.join(path.dirname(f), r))); }
  };
  walk('studio.html'); walk('index.html');
  const missing = [...seen].filter(f => !pre.has(f));
  assert.deepEqual(missing, [], 'add these to precache in config.js');
  for (const p of pre) if (p && p !== '.') assert.ok(fs.existsSync(path.join(root, p)), 'precache lists a missing file: ' + p);
});

test('the worker\'s reading checklist covers every file studio.html loads', () => {
  const sw = read('sw.js'), list = JSON.parse(sw.match(/const READING = (\[[^\]]+\]);/)[1]);
  const listed = new Set(list.map(f => path.normalize(f)));
  const seen = new Set();
  const walk = f => {
    if (seen.has(f) || !fs.existsSync(path.join(root, f))) return; seen.add(f);
    for (const m of read(f).matchAll(/(?:import\s[^;]*?from\s*|import\s*\(\s*|import\s+)["'](\.\/[^"']+)["']|<script[^>]*src=["']([^"']+)["']|<link[^>]*href=["']([^"']+\.(?:css|webmanifest))["']|fetch\(["'`](content\/[^"'`]+)["'`]/g)) { const r = m[1] || m[2] || m[3] || m[4]; if (!/^https?:/.test(r)) walk(path.normalize(path.join(path.dirname(f), r))); }
  };
  walk('studio.html');
  assert.deepEqual([...seen].filter(f => !listed.has(f)), []);
});
