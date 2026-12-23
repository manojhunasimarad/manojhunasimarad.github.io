// Runs short Python snippets from the lessons with Pyodide. Like a Python prompt, a line that is just an
// expression (7 // 2) shows its value. Snippets on one page share variables, like cells in a notebook.
// The page stops this worker if a snippet runs too long.
let py = null, runSnippet = null, resetScope = null;

const RUNNER = `
import ast, io, sys, json, traceback, builtins
_scopes = {}
def _input(prompt=''):
    raise RuntimeError("input() needs a keyboard, which lesson examples don't have here. Put the value in a variable instead.")
def reset_scope(name):
    _scopes.pop(name, None)
def run_snippet(src, scope):
    g = _scopes.setdefault(scope, {'__name__': '__main__', '__builtins__': builtins})
    out, err = io.StringIO(), io.StringIO()
    old = sys.stdout, sys.stderr, builtins.input
    sys.stdout, sys.stderr, builtins.input = out, err, _input
    ok = True
    try:
        tree = ast.parse(src, '<example>')
        for node in tree.body:
            if isinstance(node, ast.Expr):
                value = eval(compile(ast.Expression(node.value), '<example>', 'eval'), g)
                if value is not None:
                    print(repr(value))
            else:
                exec(compile(ast.Module([node], type_ignores=[]), '<example>', 'exec'), g)
    except SyntaxError as e:
        ok = False
        err.write(f"SyntaxError on line {e.lineno}: {e.msg}\\n")
    except BaseException:
        ok = False
        lines = traceback.format_exc().strip().splitlines()
        keep = [l for l in lines if 'File "<exec>"' not in l and '/lib/python' not in l]
        err.write("\\n".join(keep[-4:]) + "\\n")
    finally:
        sys.stdout, sys.stderr, builtins.input = old
    text = out.getvalue()
    names = False
    if ok and not text.strip():
        # Nothing printed: show the names this snippet gave values to, like a notebook would.
        assigned = []
        for node in tree.body:
            targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, (ast.AnnAssign, ast.AugAssign)) else []
            for t in targets:
                for n in ast.walk(t):
                    if isinstance(n, ast.Name) and n.id not in assigned:
                        assigned.append(n.id)
        shown = [f"{n} = {g[n]!r}" for n in assigned if n in g]
        if shown:
            text, names = "\\n".join(shown[:12]) + "\\n", True
    if len(text) > 100000:
        text = text[:100000] + "\\n… (output cut after 100,000 characters)"
    return json.dumps({"ok": ok, "output": text, "diagnostics": err.getvalue(), "names": names})
`;

async function boot(url) {
  if (runSnippet) return;
  const { loadPyodide } = await import(url + 'pyodide.mjs');
  const p = await loadPyodide({ indexURL: url });
  p.runPython(RUNNER);
  py = p;
  runSnippet = p.globals.get('run_snippet');
  resetScope = p.globals.get('reset_scope');
}

let queue = Promise.resolve();
onmessage = e => {
  const m = e.data;
  queue = queue.then(async () => {
    try {
      if (m.kind === 'boot') { await boot(m.pyodideUrl); postMessage({ id: m.id, ok: true }); return; }
      if (m.kind === 'reset') { resetScope?.(m.scope); postMessage({ id: m.id, ok: true }); return; }
      if (m.kind === 'run') {
        try { await py.loadPackagesFromImports(m.code); } catch {}
        postMessage({ id: m.id, started: true });
        const t0 = performance.now();
        const r = JSON.parse(runSnippet(m.code, m.scope || 'page'));
        postMessage({ id: m.id, ok: true, result: { ...r, stage: 'run', exitCode: r.ok ? 0 : 1, ms: Math.round(performance.now() - t0) } });
        return;
      }
      throw new Error('Unknown request: ' + m.kind);
    } catch (err) {
      postMessage({ id: m.id, ok: false, error: String(err && err.message || err) });
    }
  });
};
