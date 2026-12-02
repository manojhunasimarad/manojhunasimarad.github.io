// Compiles and runs one C++ program at a time in this worker, with clang 8 and wasm-ld built for WebAssembly
// (vendor/clang, from binji/wasm-clang; see vendor/clang/SOURCE.txt). Nothing leaves the device.
// The page stops the whole worker if a program runs too long, so an endless loop cannot hang the app.
// Messages in:  {id, kind: 'prepare'} | {id, kind: 'run', code}
// Messages out: {id, note} while working, {id, started: true} just before the program itself runs,
//               {id, ok: true, result} or {id, ok: false, error} at the end.
self.importScripts('vendor/clang/shared.js');

const BASE = 'vendor/clang/';
const OUTPUT_LIMIT = 100000;           // characters of program output kept; the rest is cut
let api = null, phase = 'setup', compileText = '', runText = '', cut = false;

async function gunzip(name) {
  const res = await fetch(BASE + name + '.gz');
  if (!res.ok) throw new Error(`Could not download the C++ compiler file "${name}" (HTTP ${res.status}).`);
  const buf = await res.arrayBuffer(), head = new Uint8Array(buf, 0, 2);
  if (!(head[0] === 0x1f && head[1] === 0x8b)) return buf;     // a server already unpacked it
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to unpack the C++ compiler. Update Chrome and try again.');
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function hostWrite(s) {
  if (phase === 'run') {
    if (runText.length < OUTPUT_LIMIT) runText += s; else cut = true;
  } else compileText += s;
}

function setup() {
  if (api) return api.ready;
  api = new API({
    readBuffer: name => gunzip(name),
    compileStreaming: async name => WebAssembly.compile(await gunzip(name)),
    hostWrite,
  });
  // Quiet the demo's progress log; the page shows its own short status instead.
  api.hostLog = () => {};
  api.hostLogAsync = async (_message, promise) => promise;
  api.clangCommonArgs = api.clangCommonArgs.filter(a => a !== '-fcolor-diagnostics');
  return api.ready;
}

const clean = s => String(s || '')
  .replace(/\x1b\[[0-9;]*m/g, '')                      // colour codes
  .split('\n').filter(l => !/^Error: process exited with code/.test(l) && !/^\s*at /.test(l)).join('\n')
  .replace(/\n{3,}/g, '\n\n').trim();

async function prepare(id) {
  postMessage({ id, note: 'Downloading the C++ compiler (about 19 MB, only once)…' });
  await setup();
  postMessage({ id, note: 'Getting the compiler ready…' });
  await api.getModule('clang');
  await api.getModule('lld');
}

async function run(id, code) {
  const t0 = performance.now();
  await prepare(id);
  compileText = ''; runText = ''; cut = false;
  api.memfs.addFile('main.cc', code);

  phase = 'compile';
  postMessage({ id, note: 'Compiling…' });
  try {
    await api.run(await api.getModule('clang'), 'clang', '-cc1', '-emit-obj', ...api.clangCommonArgs,
      '-O0', '-std=c++17', '-o', 'main.o', '-x', 'c++', 'main.cc');
  } catch (e) {
    return { stage: 'compile', ok: false, diagnostics: clean(compileText) || String(e.message || e), output: '', exitCode: null, ms: Math.round(performance.now() - t0) };
  }
  const warnings = clean(compileText);

  phase = 'link';
  try {
    const lib = 'lib/wasm32-wasi';
    await api.run(await api.getModule('lld'), 'wasm-ld', '--no-threads', '--export-dynamic', '-z', 'stack-size=1048576',
      `-L${lib}`, `${lib}/crt1.o`, 'main.o', '-lc', '-lc++', '-lc++abi', '-lcanvas', '-o', 'main.wasm');
  } catch (e) {
    return { stage: 'link', ok: false, diagnostics: clean(compileText) || String(e.message || e), output: '', exitCode: null, ms: Math.round(performance.now() - t0) };
  }

  phase = 'run';
  const program = await WebAssembly.compile(api.memfs.getFileContents('main.wasm'));
  postMessage({ id, started: true });
  let exitCode = 0, crash = '';
  try {
    await api.run(program, 'main');
  } catch (e) {
    if (e && typeof e.code === 'number') exitCode = e.code;     // the program called exit() or returned non-zero
    else { exitCode = null; crash = String(e && e.message || e); }
  }
  phase = 'setup';
  return {
    stage: 'run', ok: exitCode === 0, diagnostics: warnings, crash,
    output: (crash ? clean(runText).replace(/(\n?(Error|RuntimeError): [^\n]*)+$/, '') : clean(runText)) + (cut ? '\n… (output cut after 100,000 characters)' : ''),
    exitCode, ms: Math.round(performance.now() - t0)
  };
}

let queue = Promise.resolve();
onmessage = e => {
  const m = e.data;
  queue = queue.then(async () => {
    try {
      if (m.kind === 'prepare') { await prepare(m.id); postMessage({ id: m.id, ok: true }); return; }
      if (m.kind === 'run') { postMessage({ id: m.id, ok: true, result: await run(m.id, m.code) }); return; }
      throw new Error('Unknown request: ' + m.kind);
    } catch (err) {
      phase = 'setup';
      postMessage({ id: m.id, ok: false, error: String(err && err.message || err) });
    }
  });
};
