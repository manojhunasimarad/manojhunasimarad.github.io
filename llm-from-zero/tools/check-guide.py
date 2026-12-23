"""Run every "Check yourself" task in content/lesson-guide.json and compare its output exactly.
Python tasks run with this Python (NumPy needed for s4-01); C++ tasks compile with g++ and/or clang++
(C++17, -Wall -Wextra -pedantic -Werror). Exits non-zero on any mismatch.
Usage: python tools/check-guide.py"""
import json, os, shutil, subprocess, sys, tempfile
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
guide = json.load(open(os.path.join(root, 'content', 'lesson-guide.json'), encoding='utf-8'))
problems, ran = [], 0
compilers = [c for c in ('g++', 'clang++') if shutil.which(c)]
with tempfile.TemporaryDirectory() as tmp:
    for lid, l in guide['lessons'].items():
        for lang, t in l['check'].items():
            if lang not in ('python', 'cpp'): continue
            if lang == 'python':
                p = os.path.join(tmp, lid + '.py'); open(p, 'w', encoding='utf-8').write(t['code'])
                r = subprocess.run([sys.executable, '-I', p], capture_output=True, text=True, timeout=60); ran += 1
                if r.stdout != t['output']: problems.append(f'{lid}/python: printed {r.stdout!r}{r.stderr[-300:]} want {t["output"]!r}')
            else:
                if not compilers: problems.append('no C++ compiler for ' + lid); continue
                src = os.path.join(tmp, lid + '.cpp'); open(src, 'w', encoding='utf-8').write(t['code'])
                for cc in compilers:
                    exe = os.path.join(tmp, lid + '-' + cc.replace('+', 'p'))
                    c = subprocess.run([cc, '-std=c++17', '-Wall', '-Wextra', '-pedantic', '-Werror', src, '-o', exe], capture_output=True, text=True)
                    if c.returncode: problems.append(f'{lid}/cpp with {cc}: {c.stderr[-500:]}'); continue
                    r = subprocess.run([exe], capture_output=True, text=True, timeout=10); ran += 1
                    if r.stdout != t['output']: problems.append(f'{lid}/cpp with {cc}: printed {r.stdout!r} want {t["output"]!r}')
print(json.dumps({'lessons': len(guide['lessons']), 'runs': ran, 'compilers': compilers, 'problems': len(problems)}))
for p in problems: print('PROBLEM:', p, file=sys.stderr)
sys.exit(1 if problems else 0)
