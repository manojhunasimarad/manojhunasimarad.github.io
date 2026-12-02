// "Explain" button for code blocks on the site. Works offline and sends nothing anywhere.
//
// How it decides what a line means (v2):
//   1. Work out the language of the WHOLE block first: an explicit data-lang / class="language-x" on the
//      <pre> (or an ancestor with data-lang) wins; otherwise the block is scored for Python, SQL,
//      Dockerfile, shell and C/C++/CUDA cues. Maths notation and plain text are recognised and are NOT
//      explained as code.
//   2. Each language has its own rules. Library rules (PySpark, Airflow, pandas) only apply when the
//      block itself shows that library (an import, SparkSession, DAG, pd.), and only to the receiver
//      shapes that library actually has. So " ".join(words) is a string join, values.count(0) counts
//      items, f.write(text) writes to a file and a >> b is a bit shift, unless the block really is Spark
//      or Airflow code.
//   3. When there is no note for a line, or the block's language is unknown, the panel says so plainly.
// "Copy question" copies a ready prompt to paste into an assistant when the built-in notes are not enough.
(function () {
  var MIN_CHARS = 12;

  function q(s) { s = String(s).trim(); if (s.length > 60) s = s.slice(0, 57) + "…"; return "“" + s + "”"; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  var LANG_NAMES = { python: "Python", sql: "SQL", dockerfile: "Dockerfile", shell: "Shell", cpp: "C++", c: "C", clike: "C/C++", cuda: "CUDA C++", notation: "Maths notation", text: "Plain text" };
  var HINTS = { py: "python", python: "python", python3: "python", sql: "sql", sqlite: "sql", docker: "dockerfile", dockerfile: "dockerfile", sh: "shell", bash: "shell", shell: "shell", console: "shell", powershell: "shell", cpp: "cpp", "c++": "cpp", cxx: "cpp", cc: "cpp", c: "c", cuda: "cuda", cu: "cuda", math: "notation", notation: "notation", text: "text", output: "text", plain: "text" };

  // ---------- block-level language detection ----------
  var SHELL_CMD = /^\s*(\$\s+)?(pip3?|python3?\s+-m|python3?\s+\S+\.py|docker|git|cd|ls|mkdir|cat|cp|mv|rm|node|npm|npx|export|echo|curl|wget|free|sudo|apt(-get)?|chmod|g\+\+|clang\+\+|cmake|make|\.\/\S+|source|conda|nvcc|mpirun|mpicc|ollama|uv)\b/;
  var SQL_START = /^\s*(SELECT\b|WITH\s+\w+\s+AS\b|INSERT\s+INTO\b|CREATE\s+(TABLE|VIEW|INDEX)\b|UPDATE\s+\w+\s+SET\b|DELETE\s+FROM\b)/i;
  var SQL_CLAUSE = /^\s*(FROM|WHERE|GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|(LEFT|RIGHT|INNER|FULL|CROSS)?\s*(OUTER\s+)?JOIN|ON|UNION)\b/i;
  var DOCKER_INSTR = /^\s*(RUN|COPY|ADD|WORKDIR|CMD|ENTRYPOINT|ENV|EXPOSE|ARG|USER|LABEL|VOLUME)\s+/;
  var DOCKER_FROM = /^\s*FROM\s+[\w.\/-]+(:[\w.-]+)?(@\S+)?(\s+AS\s+\w+)?\s*$/i;
  var NOTATION = /[Σ∑∇ᵀσ→∞∂∈≤≥≈·−√∫]|\b(sum|max|min|argmax)\s+over\b|_\{|\bfor each\b/;
  var PY_CUE = /^\s*(def\s+\w+\s*\(|class\s+\w+|import\s+\w|from\s+[\w.]+\s+import\b|for\s+.+\s+in\s+.+:|while\s+.+:|if\s+.+:|elif\s+.+:|else\s*:|try\s*:|except\b|with\s+.+:|return\b|print\(|@\w)/;

  function stripPyComment(line) {
    var inS = null;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (inS) { if (c === "\\") { i++; continue; } if (c === inS) inS = null; }
      else if (c === '"' || c === "'") inS = c;
      else if (c === "#") return { code: line.slice(0, i).replace(/\s+$/, ""), comment: line.slice(i + 1).trim() };
    }
    return { code: line, comment: "" };
  }
  function stripSlashComment(line) {
    var i = line.indexOf("//");
    return i < 0 ? { code: line, comment: "" } : { code: line.slice(0, i).replace(/\s+$/, ""), comment: line.slice(i + 2).trim() };
  }

  // Text inside the first balanced (...) after index `from`, or null.
  function parenGroup(str, from) {
    var i = str.indexOf("(", from || 0), depth = 0, inS = null;
    if (i < 0) return null;
    for (var j = i; j < str.length; j++) {
      var c = str[j];
      if (inS) { if (c === "\\") { j++; continue; } if (c === inS) inS = null; continue; }
      if (c === '"' || c === "'") inS = c;
      else if (c === "(") depth++;
      else if (c === ")" && --depth === 0) return { inner: str.slice(i + 1, j), rest: str.slice(j + 1) };
    }
    return null;
  }
  // Net change in (), [], {} depth across a line, ignoring brackets inside string literals and comments.
  function bracketDelta(line, commentChar) {
    var d = 0, inS = null;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (inS) { if (c === "\\") { i++; continue; } if (c === inS) inS = null; continue; }
      if (c === '"' || c === "'") inS = c;
      else if (commentChar && line.substr(i, commentChar.length) === commentChar) break;
      else if (c === "(" || c === "[" || c === "{") d++;
      else if (c === ")" || c === "]" || c === "}") d--;
    }
    return d;
  }
  function stripStrings(code) { return code.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""'); }

  function detectLang(code) {
    var lines = code.split("\n").filter(function (l) { return l.trim(); });
    if (!lines.length) return "text";
    var s = { python: 0, sql: 0, dockerfile: 0, shell: 0, cpp: 0, notation: 0 }, sqlStart = 0, cuda = false, cppStd = false;
    var first = "";
    for (var k = 0; k < lines.length; k++) if (!/^\s*#(?!include|pragma|define)/.test(lines[k])) { first = lines[k]; break; }
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (NOTATION.test(l)) s.notation += 2;
      if (/^\s*#\s*(include|pragma|define)\b/.test(l)) s.cpp += 3;
      if (/\bstd::|\bcout\s*<<|\bcin\s*>>/.test(l)) { s.cpp += 3; cppStd = true; }
      if (/\bint\s+main\s*\(/.test(l)) s.cpp += 3;
      if (/__global__|<<<.*>>>|\b(blockIdx|threadIdx|blockDim)\b/.test(l)) { s.cpp += 3; cuda = true; }
      if (/;\s*(\/\/.*)?$/.test(l) && !/^\s*(SELECT|FROM|WHERE)/i.test(l)) s.cpp += 1;
      if (/^\s*(const\s+)?(unsigned\s+)?(int|float|double|char|bool|void|long|auto|size_t|std::\w+)\b[\s*&]+\w+/.test(l)) s.cpp += 2;
      if (/^\s*for\s*\(.*;.*;.*\)/.test(l)) s.cpp += 2;
      if (SQL_START.test(l)) { s.sql += 3; sqlStart++; }
      else if (SQL_CLAUSE.test(l) && !DOCKER_FROM.test(l)) s.sql += 1;
      if (DOCKER_INSTR.test(l)) s.dockerfile += 2;
      if (SHELL_CMD.test(l) && !/[=(]\s*$/.test(l) && !/^\s*(from|import)\b/.test(l)) s.shell += 2;
      if (PY_CUE.test(l)) s.python += 2;
      else if (/^\s*[\w.\[\]"', ]+\s*(=|\+=|-=|\*=|\/=)\s*[^=]/.test(l) && !/;\s*$/.test(l)) s.python += 1;
      else if (/^\s*["'].*["']\.\w+\(/.test(l) || /^\s*[\w.\[\]]+\(.*\)\s*(#.*)?$/.test(l)) s.python += 1;
      else if (/\S\s+#\s/.test(l) && !/;\s*$/.test(l)) s.python += 1;
    }
    if (DOCKER_FROM.test(first) && s.dockerfile > 0 && !sqlStart) return "dockerfile";
    if (s.notation >= 2 && s.notation >= s.python && s.cpp < 3) return "notation";
    // a Python identifier sitting directly before a call ("sum_j exp(...)") is maths, not Python
    if (lines.length <= 3 && lines.every(function (l) { return /\b(?!(?:in|not|and|or|is|if|else|for|return|print|lambda|await|yield)\b)[a-z_]\w*\s+[a-z_]\w*\s*\(/i.test(l) || NOTATION.test(l); })) return "notation";
    var best = "text", bestScore = 0;
    ["cpp", "sql", "shell", "python"].forEach(function (k2) { if (s[k2] > bestScore) { best = k2; bestScore = s[k2]; } });
    if (best === "sql" && !sqlStart) best = s.python ? "python" : "text"; // a lone FROM/WHERE line is not enough
    if (best === "shell" && s.python > s.shell) best = "python";
    if (best === "cpp") return cuda ? "cuda" : cppStd ? "cpp" : (/#\s*include\s*<\w+\.h>/.test(code) ? "c" : "clike");
    return bestScore >= 1 ? best : "text";
  }

  // ---------- context flags for library-specific Python rules ----------
  function pyContext(code) {
    return {
      spark: /\b(pyspark|SparkSession|spark\.read|spark\.sql|readStream|writeStream)\b|\bF\.col\(/.test(code),
      airflow: /\bairflow\b|\bDAG\s*\(|\b(PythonOperator|BashOperator)\b|@task\b/.test(code),
      pandas: /\bimport\s+pandas\b|\bpd\.\w+/.test(code)
    };
  }

  // Short notes about expressions inside a Python line. Appended to statement notes.
  function pyExprNotes(code, ctx) {
    var out = [], m, bare = stripStrings(code);
    if ((m = code.match(/(["'])((?:\\.|(?!\1).)*)\1\.join\(/))) out.push("“" + m[2] + "”.join(...) is the string method join: it glues the strings in the brackets into one string with “" + m[2] + "” between each pair.");
    if (/\.count\(\s*[^)\s]/.test(code)) out.push(".count(x) counts how many times x appears in the list, tuple or string before the dot.");
    else if (ctx.spark && /\.count\(\s*\)/.test(code)) out.push("PySpark: .count() is an action — Spark runs the plan now and returns the number of rows.");
    if (/\w\s*(>>|<<)\s*\w/.test(bare) && !ctx.airflow) out.push((/>>/.test(bare) ? "a >> b shifts the bits of the integer a right by b places (for non-negative a this equals a // 2**b)." : "a << b shifts the bits of the integer a left by b places (the same as a * 2**b)."));
    if (/[^/]\/[^/=]/.test(bare.replace(/\/\//g, "  "))) out.push("/ is true division: the result is always a float (9 / 3 is 3.0, 7 / 2 is 3.5).");
    if (/[^/]\/\/[^/]/.test(bare)) out.push("// is floor division: it rounds down to a whole number (7 // 2 is 3; -7 // 2 is -4).");
    if (/\w\s*%\s*\w/.test(bare)) out.push("% gives the remainder after division (7 % 2 is 1).");
    if (/\.write\(/.test(code) && !/\.write\./.test(code)) out.push(".write(text) writes the text to an open file; it does not add a newline for you.");
    if (/\.read\(\)/.test(code) && !ctx.spark) out.push(".read() reads the whole file as one string.");
    if (/\.append\(/.test(code)) out.push(".append(x) adds x to the end of the list (the list changes in place).");
    if (/\.get\(/.test(code) && /\{|\bdict\b|\w+\.get\(\s*["'\w]+\s*,/.test(code)) out.push("d.get(key, default) looks up key and returns default instead of raising an error when it is missing.");
    if (/\bsorted\(/.test(code)) out.push("sorted(...) returns a new sorted list" + (/key\s*=/.test(code) ? "; key= says what to sort by" : "") + ".");
    if (/\brange\(/.test(code)) out.push("range(a, b) gives the whole numbers from a up to, but not including, b.");
    if (/\blen\(/.test(code)) out.push("len(x) is the number of items (or characters) in x.");
    if (/\[[^\]]*\bfor\b[^\]]*\bin\b[^\]]*\]/.test(code)) out.push("[... for ... in ...] is a list comprehension: it builds a list by looping in one expression.");
    if (/\{[^}]*:[^}]*\bfor\b[^}]*\bin\b[^}]*\}/.test(code)) out.push("{k: v for ... in ...} is a dict comprehension.");
    if (/\blambda\b/.test(code)) out.push("lambda makes a tiny unnamed function.");
    if (/\[[^\]]*:[^\]]*\]/.test(code) && !/\{/.test(code) && !/lambda/.test(code)) out.push("x[a:b] is a slice: items from position a up to, but not including, b.");
    if (/\bf["']/.test(code)) out.push("f\"...{x}...\" is an f-string: the value of x is put into the text.");
    if (ctx.pandas && /pd\.read_(\w+)\(/.test(code)) out.push("pandas: pd.read_" + code.match(/pd\.read_(\w+)\(/)[1] + "(...) loads a file into a DataFrame (a table in memory).");
    if (ctx.pandas && /\.groupby\(/.test(code)) out.push("pandas: .groupby(...) groups rows; a following .sum() or .agg() runs per group.");
    if (ctx.pandas && /\.merge\(/.test(code)) out.push("pandas: .merge(...) joins two DataFrames on matching columns (like SQL JOIN).");
    if (/\bnp\.\w+/.test(code) && /\baxis\s*=/.test(code)) out.push("axis= says which dimension NumPy works along (axis=-1 is the last one).");
    if (/\w\s*@\s*\w/.test(bare)) out.push("a @ b is matrix multiplication.");
    return out;
  }

  var PY_RULES = [
    [/^\s*(from\s+(\S+)\s+)?import\s+(.+)/, function (l, m) { return "Loads code from " + (m[2] ? "the module " + q(m[2]) + ": " + q(m[3]) : q(m[3])) + " so you can use it below." + (/\bas\b/.test(l) ? " “as” gives it a shorter name." : ""); }],
    [/^\s*@(\w[\w.]*)/, function (l, m) { return "A decorator: wraps the function below with " + q(m[1]) + ", adding behaviour without changing its code."; }],
    [/^\s*(async\s+)?def\s+(\w+)\s*\((.*)\)/, function (l, m) { return "Defines a function named " + q(m[2]) + (m[3].trim() ? " that takes " + q(m[3]) : " with no inputs") + ". The indented lines below are its body; it runs only when called."; }],
    [/^\s*class\s+(\w+)/, function (l, m) { return "Defines a class " + q(m[1]) + " — a blueprint for objects with their own data and methods."; }],
    [/^\s*return\b(.*)/, function (l, m) { return "Ends the function and hands back " + (m[1].trim() ? q(m[1].trim()) : "nothing (None)") + " to whoever called it."; }],
    [/^\s*yield\b/, "Hands back one value and pauses; the function becomes a generator that resumes on the next request."],
    [/^\s*for\s+(.+?)\s+in\s+(.+):/, function (l, m) { return "A loop: for each item in " + q(m[2]) + ", call it " + q(m[1]) + " and run the indented lines."; }],
    [/^\s*while\s+(.+):/, function (l, m) { return "A loop that repeats the indented lines as long as " + q(m[1]) + " is true."; }],
    [/^\s*if\s+__name__\s*==/, "Runs the code below only when this file is run directly, not when it is imported."],
    [/^\s*if\s+(.+):/, function (l, m) { return "Checks whether " + q(m[1]) + " is true; if so, runs the indented lines."; }],
    [/^\s*elif\s+(.+):/, function (l, m) { return "Otherwise, if " + q(m[1]) + " is true, runs these lines instead."; }],
    [/^\s*else\s*:/, "Otherwise (none of the conditions above were true), runs these lines."],
    [/^\s*try\s*:/, "Tries the indented code; if it raises an error, the matching except block handles it instead of crashing."],
    [/^\s*except\b\s*(\w*)/, function (l, m) { return "Handles " + (m[1] ? "a " + q(m[1]) + " error" : "any error") + " raised in the try block."; }],
    [/^\s*finally\s*:/, "Always runs at the end, error or not — good for cleanup."],
    [/^\s*with\s+open\((.+?)\)\s+as\s+(\w+)/, function (l, m) { return "Opens the file " + q(m[1].split(",")[0]) + (/["']w["']/.test(m[1]) ? " for writing (\"w\" replaces what was there)" : /["']a["']/.test(m[1]) ? " for appending" : " for reading") + " as " + q(m[2]) + "; the file is closed automatically when the block ends."; }],
    [/^\s*with\s+(.+?)(\s+as\s+(\w+))?\s*:/, function (l, m) { return "Uses " + q(m[1]) + (m[3] ? " as " + q(m[3]) : "") + " for the indented block and cleans it up automatically when the block ends."; }],
    [/^\s*raise\b/, "Raises an error on purpose, stopping normal flow."],
    [/^\s*assert\b/, "Checks something must be true; if not, stops with an AssertionError (common in tests)."],
    [/^\s*print\((.*)\)\s*$/, function (l, m) { return "Prints " + (m[1].trim() ? q(m[1]) : "an empty line") + " to the output."; }],
    [/^\s*(\w+)\s*=\s*lambda\b/, function (l, m) { return "Stores a tiny unnamed function (lambda) in " + q(m[1]) + "."; }],
    [/^\s*([\w.\[\]'"]+)\s*(\+|-|\*|\/|\/\/|%)=\s*(.+)/, function (l, m) { return "Updates " + q(m[1]) + " in place: " + m[1] + " " + m[2] + "= " + m[3].trim() + " means " + m[1] + " = " + m[1] + " " + m[2] + " " + m[3].trim() + "."; }],
    [/^\s*([\w.,\s\[\]"']+?)\s*=(?!=)\s*(.+)/, function (l, m) { return "Stores the result of " + q(m[2]) + " in " + q(m[1].trim()) + "."; }],
    [/^\s*["'][^"']*["']\.\w+\(.*\)\s*$/, "Calls a string method on the text in quotes and gives back the result."],
    [/^\s*[\w.\[\]]+\(.*\)\s*$/, "Calls a function or method (runs it with the inputs in brackets)."],
    [/^[\w\s\d+\-*/%().\[\]"',:<>=!]+$/, function (l) {
      var b = stripStrings(l);
      if (!/[+\-*/%<>=!]|\b(in|not|and|or|is)\b|\[/.test(b)) return "";
      if (/\b(?!(?:in|not|and|or|is)\b)[A-Za-z_]\w*\s+(?!(?:in|not|and|or|is)\b)[A-Za-z_]\w*\b/.test(b)) return "";
      return "An expression: Python works out its value. In a script nothing appears unless you print it; at the interactive prompt the value is shown.";
    }]
  ];

  var SPARK_RULES = [
    [/SparkSession\.builder/, "PySpark: creates (or reuses) the SparkSession, your entry point to Spark."],
    [/spark\.read/, function (l) { return "PySpark: reads a file into a DataFrame" + (/csv/.test(l) ? " from CSV" : /parquet/.test(l) ? " from Parquet (a fast, column-based format)" : /json/.test(l) ? " from JSON" : "") + ". Spark is lazy: nothing is read until an action like show() or count()."; }],
    [/\.write\.|\.write\s*$/, "PySpark: writes the DataFrame out (mode('overwrite') replaces existing data, partitionBy splits it into folders by a column)."],
    [/\.withColumn\(/, "PySpark: adds a column (or replaces one with the same name) using the expression given."],
    [/\.groupBy\(/, "PySpark: groups rows by these columns; follow with .agg(...) to compute per-group values."],
    [/^\s*\.?(filter|where)\(|\.(filter|where)\(F\./, "PySpark: keeps only rows matching the condition."],
    [/\.join\((?!\s*["'])/, function (l) { return /["']\s*\.join\(/.test(l) ? "" : "PySpark: joins with another DataFrame on the given key(s); how= sets inner/left/etc."; }],
    [/\.(show|collect|toPandas)\(\s*\)|\.count\(\s*\)/, "PySpark: an action — this is the moment Spark actually runs the plan and produces results."],
    [/readStream|writeStream/, "Spark Structured Streaming: treats arriving data as an endless table and processes it in small batches."],
    [/\.agg\(/, "PySpark: computes the aggregate columns per group."],
    [/\bF\.(col|lit|when|sum|count|avg|date_format|array)\b/, "PySpark: builds a column expression with pyspark.sql.functions (F). It describes work; nothing runs until an action."]
  ];
  var AIRFLOW_RULES = [
    [/\bDAG\s*\(/, "Airflow: defines a DAG, the workflow — a set of tasks, the order they run in, and its schedule."],
    [/(PythonOperator|BashOperator)\s*\(|^\s*@task\b/, "Airflow: defines one task in the DAG (a step that Airflow schedules, runs and retries)."],
    [/^\s*[\w\[\], ]+\s*>>\s*[\w\[\], >]+$/, "Airflow: sets the order — the task(s) on the left must finish before the one(s) on the right start."]
  ];

  var SQL_RULES = [
    [/^\s*WITH\s+(\w+)\s+AS/i, function (l, m) { return "SQL: defines a temporary named result " + q(m[1]) + " (a CTE) that the query below can use like a table."; }],
    [/^\s*SELECT\b/i, function (l) { return "SQL: choose which columns (or calculations) to return." + (/DISTINCT/i.test(l) ? " DISTINCT removes duplicate rows." : "") + (/\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(l) ? " Uses an aggregate function, which summarises many rows into one value." : "") + (/OVER\s*\(/i.test(l) ? " OVER(...) makes it a window function: computed per row, looking at related rows, without collapsing them." : ""); }],
    [/^\s*FROM\s+(\w+)/i, function (l, m) { return "SQL: the rows come from the table " + q(m[1]) + "."; }],
    [/^\s*(LEFT|RIGHT|INNER|FULL|CROSS)?\s*(OUTER\s+)?JOIN\b/i, function (l, m) { return "SQL: combine rows with another table. " + ({ LEFT: "LEFT keeps every row from the left table even with no match (NULLs fill the gaps).", RIGHT: "RIGHT keeps every row from the right table.", FULL: "FULL keeps unmatched rows from both sides.", CROSS: "CROSS pairs every row with every row." }[(m[1] || "").toUpperCase()] || "INNER keeps only rows that match on both sides.") + (/\bON\b/i.test(l) ? " ON says which columns must match." : ""); }],
    [/^\s*ON\b/i, "SQL: the join condition — which columns must match."],
    [/^\s*WHERE\b/i, "SQL: keep only the rows that meet this condition (applied before grouping)."],
    [/^\s*(AND|OR)\b/i, "SQL: continues the condition above."],
    [/^\s*GROUP BY\b/i, "SQL: put rows with the same values here into one group, so aggregates are computed per group."],
    [/^\s*HAVING\b/i, "SQL: filter groups after GROUP BY (WHERE filters rows, HAVING filters groups)."],
    [/^\s*ORDER BY\b/i, "SQL: sort the result (ASC is smallest first, DESC is largest first)."],
    [/^\s*LIMIT\b/i, "SQL: return only the first N rows."],
    [/^\s*(CASE\b.*)?WHEN\b/i, "SQL: CASE … WHEN … THEN picks a value by testing conditions in order (like if/elif)."],
    [/^\s*ELSE\b/i, "SQL: the value when no WHEN condition matched."],
    [/^\s*END\b/i, "SQL: ends the CASE expression" + ""],
    [/^\s*UNION\b/i, "SQL: stacks the rows of two queries (UNION ALL keeps duplicates)."],
    [/^\s*CREATE\s+(TABLE|VIEW|INDEX)/i, function (l, m) { return "SQL: create a new " + m[1].toLowerCase() + "."; }],
    [/^\s*INSERT\s+INTO\b/i, "SQL: add new rows to a table."],
    [/^\s*UPDATE\b/i, "SQL: change values in existing rows (SET says what, WHERE says which rows)."],
    [/^\s*DELETE\s+FROM\b/i, "SQL: remove rows (always check the WHERE, or every row goes)."],
    [/^\s*\w[\w.]*(\s+AS\s+\w+)?\s*,?\s*$/i, "SQL: one more column in the list above."]
  ];

  var DOCKER_RULES = [
    [/^\s*FROM\s+(\S+)/i, function (l, m) { return "Dockerfile: start from the base image " + q(m[1]) + "."; }],
    [/^\s*RUN\s+/, "Dockerfile: run this command while building the image (its result is saved in a layer)."],
    [/^\s*(COPY|ADD)\s+/, "Dockerfile: copy files from your folder into the image."],
    [/^\s*WORKDIR\s+/, "Dockerfile: set the folder that later commands run in."],
    [/^\s*ENV\s+/, "Dockerfile: set an environment variable inside the image."],
    [/^\s*EXPOSE\s+/, "Dockerfile: documents the port the container listens on (publishing it is done with docker run -p)."],
    [/^\s*(CMD|ENTRYPOINT)\s+/, "Dockerfile: the command the container runs when it starts."],
    [/^\s*&&|\\\s*$/, "Continues the command on the line above."]
  ];

  var SHELL_RULES = [
    [/^\s*\$?\s*pip3?\s+install\s+(.+)/, function (l, m) { return "Installs the Python package(s) " + q(m[1]) + " from PyPI" + (/-e\b/.test(m[1]) ? " (-e installs this folder in editable mode, so code changes apply without reinstalling)" : "") + "."; }],
    [/^\s*\$?\s*python3?\s+-m\s+(\S+)/, function (l, m) { return "Runs the Python module " + q(m[1]) + " as a program, with the arguments after it."; }],
    [/^\s*\$?\s*docker\s+compose\s+up/, "Starts every service listed in docker-compose.yml (add -d to run in the background)."],
    [/^\s*\$?\s*docker\s+compose\s+down/, "Stops and removes the containers that docker compose started."],
    [/^\s*\$?\s*docker\s+run\b/, "Starts a new container from an image. -p maps ports host:container, -v mounts a folder, -e sets an environment variable."],
    [/^\s*\$?\s*docker\s+build\b/, "Builds an image from the Dockerfile in the given folder (-t gives it a name)."],
    [/^\s*\$?\s*git\s+(\w+)/, function (l, m) { return "Git: " + ({ clone: "download a repository", add: "stage changes for the next commit", commit: "save the staged changes as a commit", push: "send your commits to the remote", pull: "fetch and merge the latest commits", status: "show what has changed", checkout: "switch branch or restore files", log: "show commit history" }[m[1]] || "the " + m[1] + " command") + "."; }],
    [/^\s*\$?\s*(g\+\+|clang\+\+)\s/, function (l) { return "Compiles C++ source into a program." + (/-std=(\S+)/.test(l) ? " -std=" + l.match(/-std=(\S+)/)[1] + " picks the language standard." : "") + (/-O(\d)/.test(l) ? " -O" + l.match(/-O(\d)/)[1] + " turns on optimisation." : "") + (/-Wall/.test(l) ? " -Wall shows common warnings." : "") + (/-o\s+(\S+)/.test(l) ? " -o names the output " + q(l.match(/-o\s+(\S+)/)[1]) + "." : ""); }],
    [/^\s*\$?\s*\.\/(\S+)/, function (l, m) { return "Runs the program " + q(m[1]) + " from the current folder."; }],
    [/^\s*\$?\s*(cd|ls|mkdir|cat|cp|mv|rm|python3?|node|export|echo|curl|wget|free|sudo|chmod)\b/, function (l, m) { return "Shell: " + ({ cd: "change folder", ls: "list files", mkdir: "make a folder", cat: "print a file", cp: "copy", mv: "move or rename", rm: "delete", python: "run a Python script", python3: "run a Python script", node: "run a JavaScript file", export: "set an environment variable for later commands", echo: "print text", curl: "fetch a URL", wget: "download a URL", free: "show memory in use and free (-h: human-readable sizes)", sudo: "run the rest of the line as administrator", chmod: "change file permissions" }[m[1]]) + "."; }]
  ];

  var CPP_HEADERS = { iostream: "std::cout and std::cin", vector: "std::vector", string: "std::string", algorithm: "std::sort, std::max and friends", cstdio: "printf", "stdio.h": "printf", cmath: "std::sqrt, std::pow and friends", "math.h": "sqrt, pow and friends", "mpi.h": "the MPI functions (MPI_Init, MPI_Reduce, …)", unordered_map: "std::unordered_map (a hash table)", map: "std::map (a sorted map)", iomanip: "std::setprecision and other output formatting", cstdint: "fixed-width integers such as std::int64_t", numeric: "std::accumulate", "omp.h": "OpenMP functions" };
  var CPP_TYPE = "(?:const\\s+)?(?:unsigned\\s+)?(?:long\\s+long|int|long|short|float|double|char|bool|auto|size_t|std::size_t|std::int64_t|std::string|std::vector<[^>]+>|std::unordered_map<[^>]+>|std::map<[^>]+>)";
  var CPP_RULES = [
    [/^\s*#\s*include\s*[<"]([^>"]+)[>"]/, function (l, m) { return "Includes the header " + q("<" + m[1] + ">") + (CPP_HEADERS[m[1]] ? " so " + CPP_HEADERS[m[1]] + " can be used." : " so its declarations can be used."); }],
    [/^\s*#\s*pragma\s+omp\s+parallel\s+for(.*)/, function (l, m) { return "OpenMP: split the iterations of the next for loop across threads." + (/reduction\(\s*([+*])\s*:\s*(\w+)/.test(m[1]) ? " reduction(" + m[1].match(/reduction\(\s*([+*])/)[1] + ":" + m[1].match(/:\s*(\w+)/)[1] + ") gives each thread a private copy of " + q(m[1].match(/:\s*(\w+)/)[1]) + " and combines them at the end, so threads do not race on it." : ""); }],
    [/^\s*using\s+namespace\s+std\s*;/, "Lets you write cout instead of std::cout. Handy in small examples; avoid it in headers."],
    [/^\s*int\s+main\s*\(/, "The program starts running here. Returning 0 from main tells the system it succeeded."],
    [/__global__\s+void\s+(\w+)\s*\(/, function (l, m) { return "CUDA: a kernel named " + q(m[1]) + ". It runs on the GPU, once per thread, all at the same time."; }],
    [/(\w+)\s*<<<\s*(.+?)\s*>>>\s*\(/, function (l, m) { return "CUDA: launches the kernel " + q(m[1]) + " with <<<number of blocks, threads per block>>> = <<<" + m[2] + ">>>."; }],
    [/blockIdx\.\w\s*\*\s*blockDim\.\w\s*\+\s*threadIdx\.\w/, "CUDA: this thread's global index — which block it is in, times threads per block, plus its position inside the block."],
    [/\bMPI_Init\b/, "MPI: starts MPI. Every process runs this same program."],
    [/\bMPI_Comm_rank\b/, "MPI: gets this process's number (its rank), 0 to size−1."],
    [/\bMPI_Comm_size\b/, "MPI: gets how many processes are running."],
    [/\bMPI_(Reduce|Allreduce)\b/, "MPI: combines a value from every process (for example a sum) into one result."],
    [/\bMPI_Finalize\b/, "MPI: shuts MPI down before the program ends."],
    [/^\s*for\s*\((.*?);(.*?);(.*?)\)/, function (l, m) { return "A loop: start with " + q(m[1] || "nothing") + ", repeat while " + q(m[2]) + " is true, and do " + q(m[3]) + " after each pass."; }],
    [/^\s*for\s*\((.+?)\s*:\s*(.+)\)/, function (l, m) { return "A range-for loop: for each element of " + q(m[2]) + ", call it " + q(m[1]) + " and run the body."; }],
    [/^\s*while\s*\(/, function (l) { var g = parenGroup(l); return g ? "A loop that repeats its body as long as " + q(g.inner) + " is true." : ""; }],
    [/^\s*\}?\s*else\s+if\s*\(/, function (l) { var g = parenGroup(l); return g ? "Otherwise, if " + q(g.inner) + " is true, runs this branch." : ""; }],
    [/^\s*if\s*\(/, function (l) { var g = parenGroup(l); if (!g) return ""; var body = g.rest.trim().replace(/;$/, ""); return "Checks whether " + q(g.inner) + " is true; if so, " + (body && body !== "{" ? "runs " + q(body) + "." : "runs the { block } below."); }],
    [new RegExp("^\\s*(" + CPP_TYPE + ")\\s+(\\w+(?:\\s*,\\s*\\w+)+)\\s*;"), function (l, m) { return "Declares the " + q(m[1]) + " variables " + q(m[2]) + " without giving them values yet" + (/int|float|double|char|long/.test(m[1]) ? " (until assigned, their values are unspecified, so set them before reading them)" : "") + "."; }],
    [/^\s*(?:const\s+)?(?:int|float|double|char|long)\s*\*\s*\w+\s*,\s*\*\s*\w+.*;/, "Declares pointers (addresses of values in memory); here they will point at arrays allocated below."],
    [/^\s*\}?\s*else\b/, "Otherwise (the condition above was false), runs this branch."],
    [/^\s*return\s*(.*?);/, function (l, m) { return "Ends the function and hands back " + (m[1].trim() ? q(m[1]) : "nothing") + "."; }],
    [/\bstd::cout\s*<<|^\s*cout\s*<</, "Prints to standard output. << sends each value in turn; '\\n' (or std::endl) ends the line."],
    [/\bstd::cin\s*>>|^\s*cin\s*>>/, "Reads values from standard input into the variables after >>."],
    [/\bprintf\s*\(/, "Prints formatted text, C style: %d is an int, %f a floating-point number, %s a string."],
    [/\.push_back\(/, "Adds an item to the end of the vector (it grows as needed)."],
    [/\bstd::sort\s*\(/, "Sorts the range from the first iterator up to (not including) the second, in place."],
    [new RegExp("^\\s*(?:static\\s+|inline\\s+)?(" + CPP_TYPE + "|void|float\\s*\\*)\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*(const\\s*)?\\{?\\s*$"), function (l, m) { return "Defines a function " + q(m[2]) + (m[3].trim() ? " that takes " + q(m[3]) : " with no inputs") + (m[1] === "void" ? " and returns nothing" : " and returns a " + q(m[1])) + ". Its body is inside { }."; }],
    [new RegExp("^\\s*(" + CPP_TYPE + ")\\s*([*&]?)\\s*(\\w+)\\s*(?:=\\s*(.+?)|\\{(.*)\\}|\\((.*)\\))?\\s*;"), function (l, m) {
      var t = m[1], init = m[4] || m[5] || m[6] || "";
      if (m[4] && /,\s*\w+\s*=/.test(init) && !/[({]/.test(init.split(",")[0].slice(-1))) return "Declares several " + q(t) + " variables on one line: " + q(m[3] + " = " + init) + ".";
      var s = "Declares " + q(m[3]) + " as " + (m[2] === "*" ? "a pointer to " : m[2] === "&" ? "a reference to " : "") + q(t) + (init ? " and sets it to " + q(init) : "") + ".";
      if (/^(const\s+)?(unsigned\s+)?(int|long|short|long\s+long|size_t|std::size_t)$/.test(t) && /[^/]\/[^/]/.test(init) && !/\d\.\d|\(double\)|static_cast<double>/.test(init)) s += " Both sides of / are whole numbers here, so the division drops the fraction (7 / 2 is 3).";
      if (/\d\s*<<\s*\d/.test(init)) s += " 1 << k shifts the bits left by k places, which is 2 to the power k.";
      if (/^auto$/.test(t)) s += " auto lets the compiler work out the type from the value.";
      return s; }],
    [/^\s*([\w.\[\]>*-]+)\s*(\+|-|\*|\/)=\s*(.+);/, function (l, m) { return "Updates " + q(m[1]) + " in place: " + m[1] + " " + m[2] + "= x means " + m[1] + " = " + m[1] + " " + m[2] + " x."; }],
    [/^\s*(\+\+|--)\s*(\w+)\s*;|^\s*(\w+)\s*(\+\+|--)\s*;/, function (l, m) { return (/\+\+/.test(l) ? "Adds 1 to " : "Subtracts 1 from ") + q(m[2] || m[3]) + "."; }],
    [/^\s*([\w.\[\]>*-]+)\s*=\s*(.+);/, function (l, m) { return "Stores the result of " + q(m[2]) + " in " + q(m[1]) + "."; }],
    [/^\s*[\w:.]+\s*\(.*\)\s*;/, "Calls a function (runs it with the inputs in brackets)."]
  ];

  function firstRule(rules, line) {
    for (var i = 0; i < rules.length; i++) {
      var m = line.match(rules[i][0]);
      if (m) { var r = typeof rules[i][1] === "function" ? rules[i][1](line, m) : rules[i][1]; if (r) return r; }
    }
    return "";
  }

  // Explain one line given the block's language and context. Returns "" when there is no note.
  function explainLine(line, lang, ctx) {
    lang = lang || detectLang(line);
    ctx = ctx || { spark: false, airflow: false, pandas: false, inSqlString: false };
    if (lang === "python") {
      var pc = stripPyComment(line);
      if (!pc.code.trim()) return pc.comment ? "A comment. Ignored when the code runs; it is a note for the reader: " + q(pc.comment) : "";
      if (ctx.inSqlString) { var sq = firstRule(SQL_RULES, pc.code); return sq ? "(Inside the SQL text) " + sq : "Part of a multi-line string."; }
      var base = (ctx.airflow && firstRule(AIRFLOW_RULES, pc.code)) || (ctx.spark && firstRule(SPARK_RULES, pc.code)) || "";
      var extra = pyExprNotes(pc.code, ctx);
      if (!base) base = firstRule(PY_RULES, pc.code);
      if (base && /^PySpark|^Airflow/.test(base)) extra = extra.filter(function (e) { return !/^\.count|^a >>|^\.write/.test(e); });
      var out = [base].concat(extra).filter(Boolean).join(" ");
      if (out && pc.comment && !/^A comment/.test(out)) out += " (The comment " + q(pc.comment) + " is a note for the reader.)";
      return out;
    }
    if (lang === "cpp" || lang === "c" || lang === "clike" || lang === "cuda") {
      var cc = stripSlashComment(line);
      if (!cc.code.trim()) return cc.comment ? "A comment. Ignored by the compiler; it is a note for the reader: " + q(cc.comment) : "";
      if (/^\s*[{}]+\s*;?\s*$/.test(cc.code)) return "";
      var cbase = firstRule(CPP_RULES, cc.code), cbare = stripStrings(cc.code), cx = [];
      if (/(^|[^\w.])\d+\s*\/\s*\d+(?![\w.])/.test(cbare) && !/drops the fraction/.test(cbase)) cx.push("A whole number divided by a whole number gives a whole number in C++: the fraction is dropped (7 / 2 is 3).");
      if (/\w\s*%\s*\w/.test(cbare) && !/printf/.test(cc.code)) cx.push("% is the remainder after division; in C++ it keeps the sign of the left number (-7 % 2 is -1).");
      return [cbase].concat(cx).filter(Boolean).join(" ");
    }
    if (lang === "sql") {
      if (/^\s*--/.test(line)) return "A comment. Ignored when the query runs: " + q(line.replace(/^\s*--\s?/, ""));
      return firstRule(SQL_RULES, line.replace(/\s+--.*$/, ""));
    }
    if (lang === "dockerfile") {
      if (/^\s*#/.test(line)) return "A comment. Ignored when the image is built: " + q(line.replace(/^\s*#\s?/, ""));
      return firstRule(DOCKER_RULES, line);
    }
    if (lang === "shell") {
      if (/^\s*#/.test(line)) return "A comment. The shell ignores it: " + q(line.replace(/^\s*#\s?/, ""));
      return firstRule(SHELL_RULES, line);
    }
    return "";
  }

  function hintFrom(pre) {
    var el = pre, i;
    for (i = 0; el && i < 4; i++, el = el.parentElement) {
      if (el.dataset && el.dataset.lang) return HINTS[el.dataset.lang.toLowerCase()] || null;
      var cls = (el.className && el.className.baseVal === undefined ? el.className : "") + " " + ((el.firstElementChild && el.firstElementChild.className) || "");
      var m = /\blang(?:uage)?-([\w+]+)/.exec(cls);
      if (m) return HINTS[m[1].toLowerCase()] || null;
    }
    return null;
  }

  // The data model used by the panel and by the tests: one entry per non-blank line.
  function explainBlock(code, hint) {
    var lang = (hint && HINTS[hint] ? HINTS[hint] : hint) || detectLang(code);
    var rows = [], lines = String(code).replace(/\s+$/, "").split("\n");
    if (lang === "notation" || lang === "text" || !LANG_NAMES[lang]) return { lang: LANG_NAMES[lang] ? lang : "text", supported: false, rows: [] };
    var ctx = pyContext(code); ctx.inSqlString = false;
    var depth = 0, cc = lang === "python" || lang === "shell" || lang === "dockerfile" ? "#" : lang === "sql" ? "--" : "//";
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      var before = depth;
      if (!ctx.inSqlString) depth = Math.max(0, depth + bracketDelta(l, cc));
      if (!l.trim()) continue;
      if (/^\s*[)\]}{]+[,;:]?\s*$/.test(l)) continue;
      var note;
      if (before > 0 && lang === "python" && !ctx.inSqlString) {
        var pc = stripPyComment(l), lib = (ctx.spark && firstRule(SPARK_RULES, pc.code)) || (ctx.airflow && firstRule(AIRFLOW_RULES, pc.code)) || "";
        note = [lib || "Continues the statement started on a line above (it is still inside open brackets)."].concat(lib ? [] : pyExprNotes(pc.code, ctx)).join(" ");
        if (pc.comment) note += " (The comment " + q(pc.comment) + " is a note for the reader.)";
      } else note = explainLine(l, lang, ctx);
      if (note && before === 0 && depth > 0 && (lang === "python" || /cpp|clike|^c$|cuda/.test(lang))) note += " The statement continues on the following lines.";
      if (lang === "python") {
        var tq = (l.match(/"""|'''/g) || []).length;
        if (tq % 2 === 1) ctx.inSqlString = !ctx.inSqlString && /SELECT|FROM|INSERT|CREATE/i.test(lines.slice(i, i + 4).join(" ")) ? true : false;
      }
      rows.push({ line: l.trim(), note: note });
    }
    return { lang: lang, supported: true, rows: rows };
  }

  function buildPanel(code, hint) {
    var b = explainBlock(code, hint);
    var ask = '<p class="lfz-ex-foot"><button type="button" class="lfz-ex-ask">Copy question to ask an assistant</button><span class="lfz-ex-msg" aria-live="polite"></span></p>';
    if (!b.supported) {
      return '<p class="lfz-ex-head"><strong>No line notes for this block.</strong> ' + (b.lang === "notation" ? "It is maths notation that describes a formula, not code a language runs, so the quick notes would be misleading. The lesson text around it explains it." : "It does not look like code in a language the quick notes cover (Python, SQL, C/C++/CUDA, shell, Dockerfile).") + "</p>" + ask;
    }
    var known = 0, items = b.rows.map(function (r) {
      if (r.note) known++;
      return "<li><code>" + esc(r.line) + "</code><span" + (r.note ? "" : ' class="lfz-ex-none"') + ">" + esc(r.note || "No quick note for this line.") + "</span></li>";
    });
    var head = '<p class="lfz-ex-head"><strong>Line by line</strong> · ' + esc(LANG_NAMES[b.lang]) + " · quick offline notes" + (known < b.rows.length ? " (" + (b.rows.length - known) + " line" + (b.rows.length - known === 1 ? "" : "s") + " without a note)" : "") + "</p>";
    return head + '<ol class="lfz-ex-list">' + items.join("") + "</ol>" + ask;
  }

  function looksLikeOutput(pre) {
    var fig = pre.closest("figure");
    return (fig && fig.classList.contains("out")) || pre.classList.contains("out") || pre.dataset.lang === "output";
  }

  function enhance(pre) {
    if (pre.dataset.lfzEx || looksLikeOutput(pre) || pre.closest(".kv") || pre.closest(".lfz-ex") || pre.closest("[data-no-explain]")) return;
    var code = pre.innerText || pre.textContent || "";
    if (code.trim().length < MIN_CHARS) return;
    pre.dataset.lfzEx = "1";
    var bar = document.createElement("div");
    bar.className = "lfz-ex-bar";
    bar.innerHTML = '<button type="button" class="lfz-ex-btn" aria-expanded="false">Explain this code</button> <button type="button" class="lfz-ex-copy">Copy code</button><span class="lfz-ex-copied" aria-live="polite"></span>';
    bar.querySelector('.lfz-ex-copy').addEventListener('click', function () {
      var msg = bar.querySelector('.lfz-ex-copied'), text = (pre.innerText || pre.textContent || '').replace(/\s+$/, '') + '\n';
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { msg.textContent = ' Copied.'; setTimeout(function () { msg.textContent = ''; }, 2000); }, function () { msg.textContent = ' Could not copy on this device.'; });
    });
    var panel = document.createElement("div");
    panel.className = "lfz-ex";
    panel.hidden = true;
    panel.id = "lfz-ex-" + Math.random().toString(36).slice(2, 9);
    bar.querySelector('.lfz-ex-btn').setAttribute("aria-controls", panel.id);
    pre.insertAdjacentElement("afterend", bar);
    bar.insertAdjacentElement("afterend", panel);
    bar.querySelector('.lfz-ex-btn').addEventListener("click", function () {
      var open = panel.hidden;
      if (open && !panel.innerHTML) {
        panel.innerHTML = buildPanel(pre.innerText || pre.textContent || "", hintFrom(pre));
        panel.querySelector(".lfz-ex-ask").addEventListener("click", function () {
          var prompt = "I'm learning. Explain this code line by line for a beginner: what each line does, why it's needed, and one common mistake.\n\n```\n" + (pre.innerText || pre.textContent).trim() + "\n```";
          var msg = panel.querySelector(".lfz-ex-msg");
          (navigator.clipboard ? navigator.clipboard.writeText(prompt) : Promise.reject()).then(
            function () { msg.textContent = " Copied. Nothing was sent anywhere."; },
            function () { msg.textContent = " Could not copy on this device."; });
        });
      }
      panel.hidden = !open;
      this.setAttribute("aria-expanded", String(open));
      this.textContent = open ? "Hide explanation" : "Explain this code";
    });
  }

  function scan(root) {
    if (!root.querySelectorAll) return;
    if (root.tagName === "PRE") enhance(root);
    var list = root.querySelectorAll("pre");
    for (var i = 0; i < list.length; i++) enhance(list[i]);
  }

  var css = ".lfz-ex-bar{margin:.25rem 0 .5rem}.lfz-ex-btn,.lfz-ex-ask,.lfz-ex-copy{font:inherit;font-size:.85rem;min-height:32px;padding:.3rem .8rem;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer}.lfz-ex-btn:hover,.lfz-ex-ask:hover,.lfz-ex-copy:hover{text-decoration:underline}"
    + ".lfz-ex{border-left:3px solid #2a9d8f;padding:.5rem .9rem;margin:0 0 1rem;font-size:.92rem;background:rgba(42,157,143,.07);border-radius:0 8px 8px 0}"
    + ".lfz-ex-head{margin:.2rem 0 .5rem}.lfz-ex-list{margin:0;padding-left:1.4rem}.lfz-ex-list li{margin:.45rem 0}.lfz-ex-list code{display:block;font-size:.82rem;white-space:pre-wrap;word-break:break-word}.lfz-ex-list span{display:block;line-height:1.45}.lfz-ex-none{font-style:italic}.lfz-ex-foot{margin:.6rem 0 .2rem}";
  function start() {
    var s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    scan(document.body);
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) for (var j = 0; j < muts[i].addedNodes.length; j++) scan(muts[i].addedNodes[j]);
    }).observe(document.body, { childList: true, subtree: true });
  }
  var api = { line: explainLine, block: explainBlock, detect: detectLang, panel: buildPanel };
  if (typeof window !== "undefined") window.lfzExplain = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }
})();
