"""Replay review #242's ten semantic mutants in a disposable copy, never in the working tree."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]
MUTANTS = [
    ('gis-election', 'gis-allowance.ts', '    (x.pensionElection?.federal ?? 0) +', '    0 +', -1),
    ('supplement-elections', 'senior-supplements.ts', '(x.pensionElection?.federal ?? 0)', '0', -1),
    ('qc-health-election', 'health-services-fund.ts', '(x.pensionElection?.provincial ?? 0)', '0', -1),
    ('younger-recipient-cap', 'pension-splitting.ts',
     'Math.min(incoming, qualified * (fed.pensionSplitting?.params.maximumShare ?? 0))', 'incoming', 1),
    # Only change the eligibility predicate; the identically spelled donor-subset predicate has no x in scope.
    ('rpp-age-rule', 'pension-splitting.ts', 'r.type === "rppLifetime" ||',
     '(r.type === "rppLifetime" && (x.age ?? 0) >= 65) ||', 1),
    ('qc-copy-federal', 'pension-splitting.ts', 'cents(election.provincial ?? 0) : federal', 'federal : federal', 1),
    ('recipient-age', 'senior-credits.ts', 'net - a.threshold',
     'net - Math.max(0, x.pensionElection?.federal ?? 0) - a.threshold', 1),
    ('half-cap', 'pension-splitting.ts', 'eligibleSplitIncome(fed, x) * f.params.maximumShare',
     'eligibleSplitIncome(fed, x) * 0.6', 1),
    ('boundary-neighbours', 'pension-splitting.ts', 'for (const d of [-1, 0, 1])', 'for (const d of [1])', -1),
    ('qc-retirement-pool', 'senior-credits.ts',
     'q.retirementMultiplier * (retirementCashOf(x) + (x.pensionElection?.provincial ?? 0))',
     'q.retirementMultiplier * retirementCashOf(x)', 1),
]
TESTS = [
    'tests/pension-splitting.test.ts', 'tests/pension-splitting-interactions.test.ts',
    'tests/senior-credits.test.ts', 'tests/senior-audit.test.ts', 'tests/senior-supplements.test.ts',
    'tests/gis-allowance.test.ts', 'tests/qc-health-fund.test.ts',
]

with tempfile.TemporaryDirectory(prefix='pension-mutants-', dir=os.environ.get('TMPDIR')) as temporary:
    root = Path(temporary)
    for directory in ('src', 'data', 'tests'):
        shutil.copytree(ROOT / directory, root / directory)
    for filename in ('package.json', 'tsconfig.json'):
        shutil.copy2(ROOT / filename, root / filename)
    (root / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
    command = ['fnm', 'exec', '--using=26', 'node', '--import', 'tsx', '--test', *TESTS]
    baseline = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=240)
    if baseline.returncode:
        raise RuntimeError('Pristine tests failed:\n' + baseline.stdout + baseline.stderr)
    print('Pristine targeted suite: passed', flush=True)
    survivors = []
    for name, filename, old, new, count in MUTANTS:
        path = root / 'src/engine' / filename
        original = path.read_text()
        assert old in original, f'{name}: mutation target missing'
        path.write_text(original.replace(old, new, count))
        try:
            result = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=240)
            output = result.stdout + result.stderr
            log = Path(os.environ.get('TMPDIR', '/tmp')) / f'pension-round1-mutant-{name}.log'
            log.write_text(output)
            killed = result.returncode != 0
            failures = [line for line in output.splitlines() if line.startswith('✖ ')][:4]
            print(json.dumps({'mutant': name, 'result': 'killed' if killed else 'SURVIVED', 'failures': failures, 'log': str(log)}), flush=True)
            if not killed:
                survivors.append(name)
        finally:
            path.write_text(original)
    print(f'{len(MUTANTS) - len(survivors)}/{len(MUTANTS)} killed; survivors: {survivors}', flush=True)
    if survivors:
        raise SystemExit(1)
