# Pennsylvania dependent care benefits, 2026

[#1154](https://github.com/yuorme/tax-visualizer/issues/1154) reported that Pennsylvania never taxed "Excluded
employer dependent care benefits". Wages on the page are entered after this exclusion. The sources support two of
the four additions it proposed.

## What each tax counts

| Tax | Counts the benefit | Authority |
| --- | --- | --- |
| State income tax | No | [Act 34 of 2023](../sources/p1154-pa-act34.txt), Fiscal Code §202.3 |
| Act 32 earned income tax and Local Services Tax floors | No | [Local Tax Enabling Act §501](../sources/p1154-pa-local-wages.txt) uses state compensation |
| Philadelphia Wage Tax | Yes | [City guidance](../sources/p1154-philadelphia-fsa.txt) lists employee section 125 and FSA contributions as taxable |
| Employee unemployment tax | Yes | [Employer handbook, p. 9](../sources/p4-ne-fix-pa-uc-wages.txt) and [section 4(x)](../sources/p1154-pa-uc-law.txt) |

The [Gross Compensation guide](../sources/p4-ne-pa-base.txt) cited by the issue predates Act 34 and conflicts with it.
See [published-vs-law.md](../../../published-vs-law.md). Act 34 names no dollar limit. It refers to 26 U.S.C. §129, and
1 Pa.C.S. §1937(a) reads such references with later amendments, so the 2026 federal limit of $7,500 applies.
The city page names FSAs without separating dependent care accounts. Its regulations list no exclusion for them.

Tax forgiveness, Schedule DC and the Property Tax/Rent Rebate do not change. The first two use state income, and
Schedule DC already reduces its expense limit by the benefit. The Philadelphia petition refunds the excess over
1.5% on all pay taxed by the city, including the benefit.

## Calculation

Let c be the benefit. The Philadelphia share is 1,574,281 / 13,059,432 = 12.054743%. The day-weighted rate is
(3.74 × 181 + 3.735 × 184) / 36,500 = 3.7374795%. The unemployment rate is 0.07% without a wage cap.

- c = $5,000: 5,000 × 12.054743% × 3.7374795% = $22.5272, plus 5,000 × 0.07% = $3.50. The total is **$26.03**.
- c = $7,500: $33.7908 + $5.25 = **$39.04**.

Wages of $100,000 and $65,000 after a $5,000 exclusion give unemployment tax of 170,000 × 0.07% = $119.00 (was
$115.50). The issue's household moves from $33,393.70 to $33,419.73, not $33,628.07. Both rates are flat, so the
division between two earners cannot change a result. The page does not ask for one in Pennsylvania.

For forgiveness take one parent, two children, $24,000 of wages and c = $5,000. Eligibility income stays $24,000,
below $6,500 + 2 × $9,500 = $25,500. The city withholds 29,000 × 12.054743% × 3.7374795% = $130.66 and refunds
29,000 × 12.054743% × (3.7374795% − 1.5%) = $78.22.

[Golden cases](../../../../tests/us/p1154/golden.json) were computed with exact fractions outside the engine.

## Assumption and limits

The page does not ask how the benefit was funded. The engine assumes it was set aside from pay and says so on the
local tax line. Philadelphia does not tax nondiscriminatory employer contributions. If the employer paid, including
through its own facility, the statewide estimate is too high by up to $26.03 at $5,000 and $39.04 at $7,500.

An entered city rate remains a percentage of entered wages. This is right for Act 32 taxes. A Philadelphia resident
who enters the city's rate still leaves out the benefit: $186.87 at $5,000 and $280.31 at $7,500.
