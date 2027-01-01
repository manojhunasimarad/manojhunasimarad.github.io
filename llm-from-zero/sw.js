// Keeps the app working offline. The app's own files are saved when this version is installed;
// Python's files are saved the first time they are downloaded. A new version of the app installs
// itself in the background and is used from the next visit.
importScripts("config.js");
const C = self.LFZ_CONFIG;
const SHELL = "lfz-shell-" + C.build;
const RUNTIME = "lfz-python-" + C.pyodideVersion;
// The C++ compiler (vendor/clang, about 19 MB) is saved the first time C++ runs and kept across app updates.
const CPP_RUNTIME = "lfz-cpp-clang8-1";
const scope = new URL(self.registration.scope);
const pyodideBase = new URL(C.pyodideUrl, scope).href;

// Python is NOT downloaded at install (audit B07): reading the lessons never needs it. Its files are saved
// the first time the practice app asks for them (see fromCache below), or by "Download everything".
// Returns the list of files that could not be saved instead of hiding them.
async function warmPython() {
  const cache = await caches.open(RUNTIME), failed = [];
  await Promise.all(C.pyodideCore.map(async name => {
    const url = pyodideBase + name;
    if (await cache.match(url)) return;
    const res = await fetchRetry(url, { mode: "cors" });
    if (res && res.ok) await cache.put(url, res); else failed.push({ file: name, status: res ? res.status : "network error" });
  }));
  return failed;
}
// One retry for a missing file: transient network errors are common on phones.
async function fetchRetry(url, opts = {}, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(30000) }); if (r.ok || i === tries - 1) return r; }
    catch (e) { if (i === tries - 1) return null; }
  }
  return null;
}
// Every file the learning desk (studio.html) loads: reading offline is ready only when all are cached.
// tools/offline.test.mjs fails if studio.html starts loading a file that is not on this list.
const READING = ["auth.mjs", "clock-core.mjs", "clock.mjs", "cloud-sync.mjs", "coach-core.mjs", "coach.mjs", "code-run.mjs", "cpp-ui.mjs", "daily.mjs", "daily-core.mjs", "daily-widgets.mjs", "daily-widget-registry.mjs", "daily-audio.mjs", "daily.css", "dsa-core.mjs", "dsa.mjs", "lesson-extras.mjs", "content/daily-audio-scripts.json", "content/dsa-tracker.json", "content/lesson-guide.json", "content/resources.json", "content/cpp.json", "content/etl-guide.json", "content/etl-proofs.json", "content/learning-graph.json", "content/lessons.json", "content/quiz.json", "content/studio.json", "etl-core.mjs", "etl-guide.mjs", "etl-map.mjs", "etl-proof-core.mjs", "etl-proof.mjs", "explain.js", "journey-core.mjs", "learning-engine.mjs", "learning-ui.mjs", "learning.css", "lesson-steps.mjs", "offline.mjs", "quiz-core.mjs", "quiz-ui.mjs", "rail.mjs", "self-core.mjs", "self.mjs", "site-nav.mjs", "site.css", "skills/llm-daily-tutor.md", "start.mjs", "studio-core.mjs", "studio.css", "studio.html", "studio-legacy.html", "studio.mjs", "studio.webmanifest", "style.css", "sync-ui.mjs", "theme.js", "tour.mjs"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(C.precache)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("lfz-") && k !== SHELL && k !== RUNTIME && k !== CPP_RUNTIME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function fromCache(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Never cache local-model discovery, model answers or dynamic native APIs.
  if (/^\/(studio-api|api)\//.test(url.pathname)) return;
  if (url.href.startsWith(pyodideBase)) { e.respondWith(fromCache(RUNTIME, req)); return; }
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.startsWith(scope.pathname + "vendor/clang/")) { e.respondWith(fromCache(CPP_RUNTIME, req)); return; }
  if (req.mode === "navigate") {
    // Hash routes need no SPA rewrite. Preserve studio.html and audio/index.html
    // instead of replacing every navigation with the Python practice shell.
    e.respondWith(caches.open(SHELL).then(c => c.match(req, { ignoreSearch: true })).then(r => r || fetch(req)));
    return;
  }
  e.respondWith(caches.open(SHELL).then(c => c.match(req, { ignoreSearch: true })).then(r => r || fetch(req)));
});

// "Download everything for offline": the app, all content, Python and the packages in C.offlinePackages
// (with their dependencies, from Pyodide's lock file). Already-saved files are skipped, so it is cheap to repeat.
// Every required file is checked; anything missing is retried once and then reported by name. Reading and
// running code are reported separately, because reading still works when Python could not be saved.
async function downloadAll(client) {
  const say = m => client?.postMessage({type: 'offline-progress', ...m});
  const failed = [];
  try {
    const shell = await caches.open(SHELL);
    let n = 0;
    for (const p of C.precache) {
      const url = new URL(p, scope).href;
      if (!(await shell.match(url))) {
        const r = await fetchRetry(url, {cache: 'reload'});
        if (r && r.ok) await shell.put(url, r); else failed.push({ part: 'app', file: p, status: r ? r.status : 'network error' });
      }
      say({step: 'app', done: ++n, total: C.precache.length});
    }
    for (const f of await warmPython()) failed.push({ part: 'python', ...f });
    const runtime = await caches.open(RUNTIME);
    let want = new Set();
    const lockRes = await runtime.match(pyodideBase + 'pyodide-lock.json');
    if (lockRes) {
      const lock = await lockRes.json();
      const add = name => { const k = String(name).toLowerCase(), p = lock.packages[k]; if (!p || want.has(k)) return; want.add(k); (p.depends || []).forEach(add); };
      (C.offlinePackages || []).forEach(add);
      n = 0;
      for (const k of want) {
        const url = pyodideBase + lock.packages[k].file_name;
        if (!(await runtime.match(url))) {
          const r = await fetchRetry(url, {mode: 'cors'});
          if (r && r.ok) await runtime.put(url, r); else failed.push({ part: 'python', file: lock.packages[k].file_name, status: r ? r.status : 'network error' });
        }
        say({step: 'python', done: ++n, total: want.size, name: k});
      }
    }
    const ready = await readiness();
    say({finished: true, ok: failed.length === 0 && ready.reading && ready.execution, ...ready, failed, packages: [...want]});
  } catch (err) {
    const ready = await readiness().catch(() => ({ reading: false, execution: false }));
    say({finished: true, ok: false, ...ready, failed, error: String(err && err.message || err)});
  }
}
// What is really in the caches right now.
async function readiness() {
  const shell = await caches.open(SHELL), runtime = await caches.open(RUNTIME);
  const has = async (c, url) => !!(await c.match(url));
  const reading = (await Promise.all(READING.map(p => has(shell, new URL(p, scope).href)))).every(Boolean);
  const app = (await Promise.all(C.precache.map(p => has(shell, new URL(p, scope).href)))).every(Boolean);
  const core = (await Promise.all(C.pyodideCore.map(n => has(runtime, pyodideBase + n)))).every(Boolean);
  return { reading, execution: app && core };
}

self.addEventListener('message', e => {
  if (e.data?.type === 'offline-all') { e.waitUntil(downloadAll(e.source)); return; }
  if (e.data?.type === 'offline-status') { e.waitUntil(readiness().then(r => e.source?.postMessage({type: 'offline-status', ...r}))); return; }
  if (e.data?.type !== 'studio-ready') return;
  e.waitUntil(readiness().then(r => e.source?.postMessage({type: 'studio-ready', ok: r.reading, execution: r.execution})));
});
