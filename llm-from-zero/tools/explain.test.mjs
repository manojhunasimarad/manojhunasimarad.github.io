// Regressions for the "Explain this code" helper (explain.js).
// Audit B01: the old helper matched surface syntax without knowing the language, so it taught wrong things:
// SQL FROM as a Docker base image, str.join as a PySpark join, list.count as a Spark action, file.write as a
// DataFrame write and a bit shift as Airflow ordering. These cases must never come back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const E = require('../explain.js');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const notes = (code, hint) => E.block(code, hint).rows.map(r => r.note);
const noteFor = (code, line, hint) => E.block(code, hint).rows.find(r => r.line === line.trim())?.note ?? '';

test('SQL FROM is explained as SQL, never as a Dockerfile instruction', () => {
  const sql = 'SELECT customer_id, SUM(amount)\nFROM orders\nWHERE status = \'paid\'\nGROUP BY customer_id;';
  assert.equal(E.detect(sql), 'sql');
  assert.match(noteFor(sql, 'FROM orders'), /^SQL: the rows come from the table “orders”/);
  assert.doesNotMatch(notes(sql).join(' '), /Docker|base image/);
  // indented FROM inside a longer query
  const q2 = 'SELECT o.id, c.name\n    FROM orders o\n    JOIN customers c ON c.id = o.customer_id';
  assert.match(noteFor(q2, 'FROM orders o'), /^SQL:/);
});

test('a real Dockerfile FROM is still a base image', () => {
  const df = 'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nRUN pip install -r requirements.txt\nCMD ["python", "app.py"]';
  assert.equal(E.detect(df), 'dockerfile');
  assert.match(noteFor(df, 'FROM python:3.12-slim'), /base image “python:3\.12-slim”/);
});

test('Python string join is a string join, not a PySpark join', () => {
  const code = 'words = ["to", "be"]\ntext = " ".join(words)\nprint(text)';
  const n = noteFor(code, 'text = " ".join(words)');
  assert.match(n, /string method join/);
  assert.doesNotMatch(n, /PySpark|DataFrame/);
  // even inside a Spark file, a string literal's join stays a string join
  const spark = 'from pyspark.sql import SparkSession\nspark = SparkSession.builder.getOrCreate()\nlabel = "-".join(parts)';
  assert.doesNotMatch(noteFor(spark, 'label = "-".join(parts)'), /PySpark/);
});

test('list.count(x) counts items; only a no-argument count() in Spark code is a Spark action', () => {
  const code = 'values = [0, 3, 0, 5]\nn = values.count(0)';
  const n = noteFor(code, 'n = values.count(0)');
  assert.match(n, /counts how many times/);
  assert.doesNotMatch(n, /Spark|action/);
  const spark = 'from pyspark.sql import SparkSession\ndf = spark.read.parquet("x")\nrows = df.count()';
  assert.match(noteFor(spark, 'rows = df.count()'), /PySpark: \.count\(\) is an action/);
});

test('file.write(text) writes to a file, not a DataFrame', () => {
  const code = 'with open("out.txt", "w") as f:\n    f.write(text)';
  const n = noteFor(code, 'f.write(text)');
  assert.match(n, /writes the text to an open file/);
  assert.doesNotMatch(n, /PySpark|DataFrame/);
  assert.match(noteFor(code, 'with open("out.txt", "w") as f:'), /for writing/);
  const spark = 'from pyspark.sql import SparkSession\ndf.write.mode("overwrite").parquet("out")';
  assert.match(noteFor(spark, 'df.write.mode("overwrite").parquet("out")'), /PySpark: writes the DataFrame/);
});

test('a >> b is a bit shift unless the block is Airflow code', () => {
  const code = 'a = 40\nb = 2\nx = a >> b';
  const n = noteFor(code, 'x = a >> b');
  assert.match(n, /shifts the bits/);
  assert.doesNotMatch(n, /Airflow|task/);
  const dag = 'from airflow import DAG\nfrom airflow.operators.bash import BashOperator\nextract >> transform >> load';
  assert.match(noteFor(dag, 'extract >> transform >> load'), /^Airflow: sets the order/);
});

test('C++: declarations, integer division, loops, output and headers', () => {
  const cpp = [
    '#include <iostream>',
    '#include <vector>',
    'int main() {',
    '    int total = 7;',
    '    int half = total / 2;',
    '    double avg = total / 2.0;',
    '    std::vector<int> v{1, 2, 3};',
    '    for (int i = 0; i < 3; i++) {',
    '        v.push_back(i);',
    '    }',
    '    if (half > 2) std::cout << half << "\\n";',
    '    return 0;',
    '}'
  ].join('\n');
  assert.equal(E.detect(cpp), 'cpp');
  assert.match(noteFor(cpp, '#include <iostream>'), /std::cout/);
  assert.match(noteFor(cpp, 'int half = total / 2;'), /drops the fraction/);
  assert.doesNotMatch(noteFor(cpp, 'double avg = total / 2.0;'), /drops the fraction/);
  assert.match(noteFor(cpp, 'for (int i = 0; i < 3; i++) {'), /start with “int i = 0”, repeat while “i < 3”/);
  assert.match(noteFor(cpp, 'v.push_back(i);'), /end of the vector/);
  assert.match(noteFor(cpp, 'if (half > 2) std::cout << half << "\\n";'), /Checks whether “half > 2” is true; if so, runs/);
  // no Python, SQL or library notes leak into C++
  assert.doesNotMatch(notes(cpp).join(' '), /Python|PySpark|SQL:|Dockerfile|Airflow/);
});

test('C++: shift and comment notes; FROM-like or join-like text in C++ is not SQL/Spark', () => {
  const cpp = '#include <string>\n// FROM the docs: join two parts\nint n = 1 << 4;\nstd::string s = a + b;';
  assert.match(noteFor(cpp, '// FROM the docs: join two parts'), /^A comment/);
  assert.match(noteFor(cpp, 'int n = 1 << 4;'), /2 to the power/);
  assert.doesNotMatch(notes(cpp).join(' '), /Dockerfile|PySpark|Airflow/);
});

test('explicit data-lang hints win over guessing', () => {
  assert.equal(E.block('FROM orders', 'sql').lang, 'sql');
  assert.match(E.block('FROM orders', 'sql').rows[0].note, /^SQL/);
  assert.equal(E.block('x = a >> b', 'python').rows[0].note.includes('shifts the bits'), true);
  assert.equal(E.block('int x = 3 / 2;', 'cpp').lang, 'cpp');
});

test('maths notation and plain text get an honest "no notes" state instead of code explanations', () => {
  for (const s of ['w_global = Σ_k (n_k / n) · w_k', 'V(s) = max over a of  sum over s\' of  P(s\' | s, a) * (r + gamma * V(s\'))', 'p_i = exp(z_i / T) / sum_j exp(z_j / T)']) {
    const b = E.block(s);
    assert.equal(b.supported, false, s);
    assert.match(E.panel(s), /No line notes for this block/);
  }
});

test('panel names the detected language and marks lines without a note honestly', () => {
  const html = E.panel('import os\nzz zz zz');
  assert.match(html, /Python · quick offline notes/);
  assert.match(html, /No quick note for this line/);
  assert.doesNotMatch(html, /ask Claude below/);
});

// Guard across every real code block in the bundled content.
function corpus() {
  const out = [];
  for (const f of ['lessons.json', 'exercises.json', 'studio.json']) {
    const walk = (o) => {
      if (typeof o === 'string') {
        for (const m of o.matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/g)) out.push({ f, code: m[1].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&') });
      } else if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') Object.values(o).forEach(walk);
    };
    walk(JSON.parse(readFileSync(join(root, 'content', f), 'utf8')));
  }
  return out;
}

test('across all bundled lesson code: library notes only appear where the block uses that library', () => {
  const blocks = corpus();
  assert.ok(blocks.length >= 100, 'expected the lesson corpus to be found');
  for (const { code } of blocks) {
    const b = E.block(code);
    const all = b.rows.map(r => r.note).join('\n');
    if (b.lang !== 'dockerfile') assert.doesNotMatch(all, /Dockerfile:/, code.slice(0, 80));
    if (!/pyspark|SparkSession|spark\.read|F\.col/.test(code)) assert.doesNotMatch(all, /PySpark/, code.slice(0, 80));
    if (!/airflow|DAG\s*\(|Operator/.test(code)) assert.doesNotMatch(all, /Airflow/, code.slice(0, 80));
    if (b.lang !== 'sql') assert.doesNotMatch(all, /^SQL:/m, code.slice(0, 80));
    if (b.lang === 'python') assert.doesNotMatch(all, /CUDA|MPI|OpenMP/, code.slice(0, 80));
  }
});

test('every bundled SQL lesson block is detected as SQL and every FROM line explained as SQL', () => {
  const sqlBlocks = corpus().filter(b => /^\s*SELECT\b/im.test(b.code) && !/\bdef\b|import /.test(b.code));
  assert.ok(sqlBlocks.length >= 4);
  for (const { code } of sqlBlocks) {
    const b = E.block(code);
    assert.equal(b.lang, 'sql', code.slice(0, 60));
    for (const r of b.rows) if (/^FROM\b/i.test(r.line)) assert.match(r.note, /^SQL:/);
  }
});

test('C++ expression notes: integer division and remainder inside other statements', () => {
  const code = '#include <iostream>\nint main() {\n    std::cout << 7 / 2 << " " << 7 % 2 << "\\n";\n    std::cout << 7 / 2.0 << "\\n";\n}';
  assert.match(noteFor(code, 'std::cout << 7 / 2 << " " << 7 % 2 << "\\n";'), /fraction is dropped.*remainder/);
  assert.doesNotMatch(noteFor(code, 'std::cout << 7 / 2.0 << "\\n";'), /fraction is dropped/);
});
