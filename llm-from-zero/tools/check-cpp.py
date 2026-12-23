"""Compile and run every C++ variant with real compilers.

For each cpp/exercises/<id>/:
  solution + tests  must compile with every compiler found (C++17, -Wall -Wextra -pedantic -Werror),
                    pass every test, and pass again under AddressSanitizer and UndefinedBehaviorSanitizer
  starter  + tests  must compile and must FAIL (a starter that passes would teach nothing)
For each cpp/lessons/<lesson>/<n>.cpp: must compile strictly and print exactly <n>.out.

Prints a JSON summary; exits non-zero on any problem. Needs g++ and/or clang++ on PATH.
Usage: python tools/check-cpp.py [--require-both]
"""
import json, os, shutil, subprocess, sys, tempfile, time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'cpp')
STD = '-std=c++17'
STRICT = [STD, '-Wall', '-Wextra', '-pedantic', '-Werror', '-O1']
LOOSE = [STD, '-Wall', '-O0']


def assemble(*parts):
    return '\n'.join(open(p, encoding='utf-8').read() for p in parts)


def build_and_run(cc, source, flags, tmp, name, timeout=10):
    src = os.path.join(tmp, name + '.cpp'); exe = os.path.join(tmp, name)
    open(src, 'w', encoding='utf-8').write(source)
    c = subprocess.run([cc, *flags, src, '-o', exe], capture_output=True, text=True)
    if c.returncode != 0:
        return {'compiled': False, 'stderr': c.stderr[-2000:]}
    try:
        r = subprocess.run([exe], capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return {'compiled': True, 'timeout': True}
    return {'compiled': True, 'code': r.returncode, 'out': r.stdout, 'err': r.stderr[-2000:]}


def main():
    compilers = [c for c in ('g++', 'clang++') if shutil.which(c)]
    if not compilers:
        print(json.dumps({'error': 'no C++ compiler found (need g++ or clang++)'})); return 2
    if '--require-both' in sys.argv and len(compilers) < 2:
        print(json.dumps({'error': 'both g++ and clang++ are required', 'found': compilers})); return 2
    versions = {c: subprocess.run([c, '--version'], capture_output=True, text=True).stdout.splitlines()[0] for c in compilers}
    check = os.path.join(ROOT, 'check.hpp')
    problems, counts, started = [], {'exercises': 0, 'tests': 0, 'runs': 0, 'starters_rejected': 0, 'lesson_examples': 0}, time.time()
    with tempfile.TemporaryDirectory() as tmp:
        ex_dir = os.path.join(ROOT, 'exercises')
        for ex in sorted(os.listdir(ex_dir)):
            d = os.path.join(ex_dir, ex); counts['exercises'] += 1
            solution = assemble(check, os.path.join(d, 'solution.cpp'), os.path.join(d, 'tests.cpp'))
            starter = assemble(check, os.path.join(d, 'starter.cpp'), os.path.join(d, 'tests.cpp'))
            n_tests = open(os.path.join(d, 'tests.cpp'), encoding='utf-8').read().count('CHECK_')
            counts['tests'] += n_tests
            for cc in compilers:
                r = build_and_run(cc, solution, STRICT, tmp, ex + '-sol')
                counts['runs'] += 1
                if not r.get('compiled'): problems.append(f'{ex}: solution does not compile with {cc}: {r.get("stderr", "")}')
                elif r.get('timeout') or r.get('code') != 0 or r['out'].count('PASS') != n_tests:
                    problems.append(f'{ex}: solution fails with {cc}:\n{r.get("out", "")}{r.get("err", "")}')
                s = build_and_run(cc, starter, LOOSE, tmp, ex + '-start')
                if not s.get('compiled'): problems.append(f'{ex}: starter does not compile with {cc}: {s.get("stderr", "")}')
                elif s.get('code') == 0: problems.append(f'{ex}: starter passes every test with {cc}')
                elif cc == compilers[0]: counts['starters_rejected'] += 1
            # sanitizers catch out-of-bounds reads and undefined behaviour that plain runs can miss
            san = build_and_run(compilers[0], solution, [STD, '-g', '-fsanitize=address,undefined', '-fno-sanitize-recover=all'], tmp, ex + '-san', timeout=30)
            if san.get('compiled') and (san.get('timeout') or san.get('code') != 0):
                problems.append(f'{ex}: sanitizer run failed:\n{san.get("err", "")}')
        les_dir = os.path.join(ROOT, 'lessons')
        if os.path.isdir(les_dir):
            for lesson in sorted(os.listdir(les_dir)):
                for f in sorted(os.listdir(os.path.join(les_dir, lesson))):
                    if not f.endswith('.cpp'): continue
                    path = os.path.join(les_dir, lesson, f); want = open(path[:-4] + '.out', encoding='utf-8').read()
                    counts['lesson_examples'] += 1
                    for cc in compilers:
                        r = build_and_run(cc, open(path, encoding='utf-8').read(), STRICT, tmp, lesson + '-' + f[:-4])
                        if not r.get('compiled'): problems.append(f'{lesson}/{f}: does not compile with {cc}: {r.get("stderr", "")}')
                        elif r.get('out') != want: problems.append(f'{lesson}/{f}: output with {cc} differs from {f[:-4]}.out:\n--- got\n{r.get("out")}\n--- want\n{want}')
    print(json.dumps({**counts, 'compilers': versions, 'standard': 'C++17', 'problems': len(problems), 'seconds': round(time.time() - started, 1)}))
    for p in problems: print('PROBLEM:', p, file=sys.stderr)
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
