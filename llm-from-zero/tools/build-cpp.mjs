// Builds content/cpp.json from the C++ sources in cpp/ (run after editing them):  node tools/build-cpp.mjs
// The page reads cpp.json; tools/check-cpp.py compiles the same sources; tools/cpp.test.mjs fails when
// cpp.json is out of date. The coverage manifest says, for every bundled exercise and lesson, which
// languages exist and how they run, with a reason wherever C++ is absent.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

// Why an exercise set has no C++ variants. Sets not listed here are "not written yet".
const SET_REASON = {
  sql: 'SQL stays SQL: the query is the same whichever language calls it.',
  ml: 'Uses NumPy and machine-learning libraries that have no C++ equivalent here; kept in Python.',
  gen: 'Generative-AI exercises use Python libraries and model APIs; kept in Python.',
  ds: 'Statistics exercises use Python\'s numeric tools; kept in Python.',
  num: 'Numerical exercises use NumPy; a C++ version would teach a different library, so they stay in Python for now.',
  de: 'Data-engineering exercises use Python and PySpark; kept in Python.',
  sys: 'Systems exercises are written in Python for now; a deliberate C++ systems branch is future work.'
};
const EXERCISE_REASON = {
  'py-sample': 'Depends on Python\'s own random-number sequence; a C++ version needs a different test contract (pass the random number in).',
  'py-generate': 'Builds on py-sample\'s random sequence; same reason.'
};

export function build() {
  const ex = JSON.parse(read('content/exercises.json')).exercises, lessons = JSON.parse(read('content/lessons.json')).lessons;
  const exDir = path.join(root, 'cpp', 'exercises'), lesDir = path.join(root, 'cpp', 'lessons');
  const variants = {}, lessonVariants = {};
  for (const id of fs.readdirSync(exDir).sort()) {
    const d = p => read(path.join('cpp', 'exercises', id, p));
    const py = ex.find(e => e.id === id);
    variants[id] = { ...JSON.parse(d('meta.json')), statement: py ? py.statement : '', difficulty: py?.difficulty || '', starter: d('starter.cpp'), solution: d('solution.cpp'), tests: d('tests.cpp') };
  }
  for (const id of fs.existsSync(lesDir) ? fs.readdirSync(lesDir).sort() : []) {
    const d = p => read(path.join('cpp', 'lessons', id, p)), meta = JSON.parse(d('meta.json'));
    meta.examples = meta.examples.map(e => ({ ...e, code: d(e.file), output: d(e.file.replace(/\.cpp$/, '.out')) }));
    meta.predict = { ...meta.predict, code: d(meta.predict.file), output: d(meta.predict.file.replace(/\.cpp$/, '.out')) };
    lessonVariants[id] = meta;
  }
  const coverage = { exercises: {}, lessons: {} };
  for (const e of ex) {
    const cpp = !!variants[e.id];
    coverage.exercises[e.id] = { title: e.title, set: e.set, python: 'runs in the browser', cpp: cpp ? (/#include\s*<fstream>/.test(variants[e.id].solution) ? 'reads files: run on your computer' : 'runs in the browser') : null,
      ...(cpp ? {} : { reason: EXERCISE_REASON[e.id] || SET_REASON[e.set] || 'C++ version not written yet.' }) };
  }
  for (const l of lessons) coverage.lessons[l.id] = { python: true, cpp: !!lessonVariants[l.id] };
  for (const id of Object.keys(variants)) if (!ex.some(e => e.id === id)) throw Error('C++ variant for unknown exercise ' + id);
  for (const id of Object.keys(lessonVariants)) if (!lessons.some(l => l.id === id)) throw Error('C++ companion for unknown lesson ' + id);
  return {
    version: 1,
    runtime: { python: 'Python 3.12 (Pyodide 0.29.4), runs in this browser', cpp: 'C++17, compiled and run in this browser by clang 8 built for WebAssembly (exceptions and file input/output do not work there). Also checked with g++ 13.3 and clang++ 18.1 (-Wall -Wextra -pedantic -Werror, plus AddressSanitizer/UBSan).' },
    compile: 'g++ -std=c++17 -Wall -Wextra FILE.cpp -o FILE && ./FILE',
    compileWindows: 'g++ -std=c++17 -Wall -Wextra FILE.cpp -o FILE.exe && FILE.exe',
    check: read('cpp/check.hpp'),
    exercises: variants, lessons: lessonVariants, coverage
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = build();
  fs.writeFileSync(path.join(root, 'content', 'cpp.json'), JSON.stringify(out, null, 1) + '\n');
  const n = Object.values(out.coverage.exercises).filter(c => c.cpp).length;
  console.log(`content/cpp.json: ${Object.keys(out.exercises).length} exercise variants, ${Object.keys(out.lessons).length} lesson companions; C++ covers ${n} of ${Object.keys(out.coverage.exercises).length} bundled exercises`);
}
