// Run code on this device, for lesson examples and the C++ exercises.
// C++: clang built for WebAssembly in cpp-worker.js (about 19 MB, downloaded the first time, then kept offline).
// Python: Pyodide in a small worker of its own (the same files the practice app uses, so they download once).
// A program that runs longer than the limit is stopped by ending its worker, so a loop that never ends
// cannot freeze the phone. Nothing is sent anywhere.

const CONFIG = () => (globalThis.LFZ_CONFIG || {});
const RUN_LIMIT_MS = 10000;

function makeRunner(workerUrl, { type } = {}) {
  let worker = null, seq = 0;
  const pending = new Map();
  function start() {
    worker = new Worker(new URL(workerUrl, import.meta.url), type ? { type } : undefined);
    worker.onmessage = e => {
      const m = e.data, p = pending.get(m.id);
      if (!p) return;
      if (m.note) { p.onStatus?.(m.note); return; }
      if (m.started) { p.onStatus?.('Running…'); p.armTimer(); return; }
      pending.delete(m.id); clearTimeout(p.timer);
      if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error || 'The runner stopped.'));
    };
    worker.onerror = e => {
      for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new Error(e.message || 'The runner could not start.')); }
      pending.clear(); worker = null;
    };
  }
  function stop() { if (worker) worker.terminate(); worker = null; }
  function call(msg, { onStatus, limit = RUN_LIMIT_MS } = {}) {
    if (!worker) start();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const p = { resolve, reject, onStatus, timer: 0 };
      p.armTimer = () => {
        p.timer = setTimeout(() => {
          pending.delete(id); stop();
          resolve({ ok: false, stage: 'timeout', output: '', diagnostics: '', exitCode: null,
            crash: `Stopped after ${Math.round(limit / 1000)} seconds. A loop that never ends is the usual cause: check that the loop's condition becomes false.` });
        }, limit);
      };
      pending.set(id, p);
      worker.postMessage({ id, ...msg });
    });
  }
  return { call, stop };
}

/* ------------------------------------------------------------------ C++ */
const cpp = makeRunner('./cpp-worker.js');
export const CPP_DOWNLOAD_MB = 19;

/** True when the compiler files are already saved on this device (so Run starts without a download). */
export async function cppSaved() {
  try {
    for (const k of await caches.keys()) {
      if (!k.startsWith('lfz-cpp-')) continue;
      const c = await caches.open(k);
      if (await c.match(new URL('vendor/clang/clang.gz', location.href).href)) return true;
    }
  } catch {}
  return false;
}
/** File input/output does not work in the in-browser C++ runner (its file system cannot read files back). */
export const cppNeedsComputer = code => /#include\s*<fstream>/.test(String(code || ''));
export function prepareCpp(onStatus) { return cpp.call({ kind: 'prepare' }, { onStatus }); }
/** Compile and run one whole C++ program. Resolves to {ok, stage, diagnostics, output, exitCode, crash, ms}. */
export function runCpp(code, { onStatus, limit } = {}) { return cpp.call({ kind: 'run', code }, { onStatus, limit }); }

/* ------------------------------------------------------------------ Python */
const py = makeRunner('./py-snippet-worker.js');
let pyBooted = false;
/** Run one snippet. Snippets on the same page share their variables, like cells in a notebook. */
export async function runPython(code, { onStatus, scope = 'page', limit } = {}) {
  if (!pyBooted) {
    onStatus?.('Loading Python (about 12 MB the first time)…');
    await py.call({ kind: 'boot', pyodideUrl: new URL(CONFIG().pyodideUrl || 'https://cdn.jsdelivr.net/pyodide/v0.29.4/full/', location.href).href }, { limit: 120000 });
    pyBooted = true;
  }
  const r = await py.call({ kind: 'run', code, scope }, { onStatus, limit });
  if (r && r.stage === 'timeout') pyBooted = false;      // the worker was stopped; the next run starts a fresh one
  return r;
}
export function resetPython(scope = 'page') { if (pyBooted) py.call({ kind: 'reset', scope }).catch(() => {}); }

/* ------------------------------------------------------------------ explaining what went wrong */
/** A short, plain explanation of a crash message from either runtime, or ''. */
export function explainCrash(text) {
  const t = String(text || '');
  if (/exceptions disabled/i.test(t)) return "This in-browser C++ compiler can't use try, throw or catch (a WebAssembly limit of this version). Return an error value instead (for example std::optional), or run this program on your own computer where exceptions work.";
  if (/memory access out of bounds/i.test(t)) return 'The program read or wrote outside the memory it owns. In C++ this is usually an index past the end of an array, vector or string (use .at(i) to get a clear error), or a pointer that no longer points at anything.';
  if (/call stack|stack size|too much recursion|RecursionError/i.test(t)) return 'A function called itself too many times. Check that the recursion has a base case that is always reached.';
  if (/divide by zero|ZeroDivisionError/i.test(t)) return 'The program divided by zero.';
  if (/unreachable/i.test(t)) return 'The program stopped itself (for example abort(), a failed assert, or an exception that nothing caught).';
  if (/NameError/.test(t)) return 'A name is used before it was defined. If it comes from an earlier code block on this page, run that block first.';
  return '';
}
