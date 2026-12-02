# P4-SA: South Atlantic 2026 collection — contract blocker

Issue [#417](https://github.com/yuorme/tax-visualizer/issues/417), tax year **2026 only**.
Dispatched role: data-collector; class: Data; model: Codex `gpt-6.1-sol`; effort: `xhigh`.
Base: `b5f5c67` (P3a merged in #441). Collection is incomplete and has stopped under the brief's explicit
instruction to stop and report when the contract cannot express a rule. This is evidence for a scope/contract
decision, not a production regional data submission.

## Delaware paid leave requires facts absent from the contract

[19 Del. C. § 3701(7)](https://delcode.delaware.gov/title19/c037/index.html#3701) distinguishes employers
with 10–24 Delaware employees, covered for parental leave only, from those with at least 25, covered for
parental, medical and family caregiving leave. Employers with fewer than 10 employees and qualifying seasonal
businesses are excluded. The [Department of Labor](https://labor.delaware.gov/delaware-paid-leave/)
independently confirms those coverage groups.

[19 Del. C. § 3705(b), (d)–(f)](https://delcode.delaware.gov/title19/c037/index.html#3705) publishes these
enacted 2026 total contribution rates and permits the employer to deduct **up to** half from employees:

| Program | Total contribution | Maximum employee contribution |
| --- | ---: | ---: |
| Parental leave | 0.32% | 0.16% |
| Medical leave | 0.40% | 0.20% |
| Family caregiving leave | 0.08% | 0.04% |

The total rates are published statutory parameters, not projections. Each maximum employee rate is derived
(`estimated: true`): statutory total rate multiplied by the permitted 50% employee share. It is a maximum,
not proof that an employer charges that amount. An employer may pay all or part of the employee share.

Consider two otherwise identical single full-year workers, each with $75,000 of contribution wages and no
health or retirement salary reductions, with employers charging the permitted maximum employee share:

| Employer coverage | Independent annual employee charge |
| --- | ---: |
| 10–24 employees, parental only | $75,000 × 0.32% × 50% = $120 |
| At least 25 employees, all three programs | $75,000 × (0.32% + 0.40% + 0.08%) × 50% = $300 |

Both jobs are covered private-sector employment. The $180 difference is 0.24 percentage points of gross wages,
above the plan's 0.1-point materiality threshold. These are independently calculated examples (`estimated: true`),
not publisher-worked returns, production defaults, or captured engine outputs.

`src/us/contracts/household.ts` accepts only the `ordinary-covered-private-sector` employment literal and has
no per-worker employer coverage group or employee contribution share. `EmployeePayrollCalculator` in
`src/us/contracts/stages.ts` receives the filing unit and wage bases, with no other route for those facts.
The open parameter objects can store both schedules; they cannot distinguish these workers. Treating every
covered job as full coverage with maximum employee cost would add an unapproved assumption.

The orchestrator must choose an explicit launch assumption for employer coverage and employee cost, or amend
the worker/payroll contracts to carry the required facts, including an unknown state. A formula encountering
unknown facts must preserve the coverage gap. Also decide how approved private plans are handled before
claiming universal Delaware paid-leave coverage.

## Handoff and evidence

The two publisher extracts were cached with `npm run fetch-source -- 2026 <url> p4-sa-<name>`:

- `sources/p4-sa-de-leave.txt`: statutory definitions, program rates and employee share authority.
- `sources/p4-sa-de-labor.txt`: Department of Labor's employer coverage table and program summary.

Both files contain the publisher URL, retrieval date and original-response SHA-256. The source records are
in `tests/us/p4-sa/sources.json` for later incorporation by P4-fed into the shared source registry. The shared
`sources/INDEX.md` was restored after the cache command's automatic update to preserve assigned ownership.

No production jurisdiction, reference suite or golden data has been added. DE, FL, GA, MD, NC, SC, VA, WV and DC
remain uncollected on this branch. No production value has been guessed, projected or carried forward.
The derivation scripts and loader have not been exercised against regional inputs because no such inputs
were produced before this stop. Source completeness for the remaining parameters has not been established.

Validation results and the draft review PR are recorded in the handoff. A contract/default decision is required
before continuing issue #417; this draft must not close it or be integrated as completed P4-SA data.
