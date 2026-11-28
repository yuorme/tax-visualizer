# Automatic pension income splitting (#20)

Coverage: 2025–2026. Research checked 2026-11-27. Historical back-fill needs a separate History issue after merge.

This implements the pension-splitting portion of [the #135 sizing study](16-seniors-sizing.md#pension-splitting),
after [public pensions](18-oas-cpp.md), [senior credit classification](138-senior-credit-rules.md) and the
[Alberta supplemental-credit study](147-alberta-supplemental-credit.md). The sizing study's $30,000 election
is a feasible illustration, not an independently established optimum for the complete current model.

## Primary sources and supported receipts

The following official publications were downloaded with `npm run fetch-source`; their cached headers record
the URL, retrieval date, publication metadata and original-file SHA-256:

- [CRA pension income splitting](20-pension-splitting/sources/pension-split-cra.txt).
- [2025 T1032, all four pages](20-pension-splitting/sources/pension-split-t1032.txt).
- [Quebec 2025 guide, pages 22–23 and 35](20-pension-splitting/sources/pension-split-qc-guide.txt).
- [2025 Quebec Schedule Q](20-pension-splitting/sources/pension-split-qc-q.txt).

Revenu Québec's HTML endpoint returned HTTP 403 to the downloader; its official PDF guide and Schedule Q
were accessible and are the cached filing evidence. Existing credit classification also uses CRA's
[line 31400 chart](2025/sources/seniors-pension.txt). The continuing rule is used for 2026 pending final forms;
that continuation is marked estimated in the new annual program entries.

| Receipt already supported by the model | Federal transferor under 65 | Federal transferor 65+ | Quebec transfer |
| --- | --- | --- | --- |
| RPP lifetime pension | Eligible | Eligible | Eligible only if transferor 65+ |
| RRIF/LIF | Only eligible survivor receipts | Eligible | Eligible only if transferor 65+ |
| RRSP annuity | Only eligible survivor receipts | Eligible | Eligible only if transferor 65+ |
| Ordinary RRSP withdrawal | Ineligible | Ineligible | Eligible line 122 income if transferor 65+ |
| OAS, CPP/QPP, GIS/Allowance | Ineligible | Ineligible | Ineligible |

The supported receipts are domestic cash retained after rollovers. An ordinary RRSP withdrawal is not an
RRSP annuity. RRIF amounts rolled to an RRSP, another RRIF or an annuity are excluded federally; Schedule Q
also subtracts specified transfers, refunds and deductions from its eligible line-122 amount. Special slips,
foreign pensions, RCA receipts, death-year/part-year marriage and cross-province spouses remain outside the
existing input model. Do not infer eligibility for those cases from these four receipt types.

## Elections, credits and cash

T1032 permits at most **50%** of the transferor's eligible pension income. There is only one federal joint
election per year: where both spouses have pensions, consider either direction, not two simultaneous transfers.
The recipient may be any age. The election reduces the transferor's line 23600/26000 income through line 21000
and adds line 11600 income to the recipient. Pension cash stays with the original payee.

Recompute credits and unused-credit transfers after the election. T1032 step 4 reduces the transferor's
eligible pension-credit base. A recipient 65+ may count the received eligible amount. For a recipient under
65, step 4 note 1 excludes the older transferor's ordinary RRIF/annuity receipts from its eligible subset;
eligible survivor receipts are excepted. The younger recipient's creditable incoming amount is capped by
half of that qualifying subset, as well as the amount actually elected. This is not a pro-rata allocation
of an arbitrarily selected pension type. Existing own pension income and each jurisdiction's cap still apply.

Quebec Schedule Q is a separate provincial election. The transferor must be 65+ even for an RPP lifetime
pension; the recipient has no minimum age. Within the supported domestic inputs its eligible base includes
ordinary RRSP withdrawals, unlike the federal election. The elections may have different amounts or directions.
Use the provincial election for Quebec income, Schedule B's retirement amount and Schedule F, while importing
the actual federal OAS repayment deduction on TP-1 line 250. Preserve federal income bases for federal benefits.

T1032 step 5 transfers the pension's tax withheld in proportion to the elected income. Schedule Q part B
does the equivalent for Quebec withholding. This engine models final annual liability, not pension withholding
or return balances. Its `wh` is foreign dividend withholding. Consequently no pension-withholding adjustment
is added to tax or cash, and foreign withholding is untouched.

## Optimization design

Each province evaluates the complete household objective, including OAS recovery and its deduction,
GIS/Allowance, provincial cash supplements, refundable credits, childcare and property relief. Sales, fuel
and the gross property bill are constant for a given province and election. Include zero explicitly and
retain it on a tie; a chosen result must never be worse than the evaluated no-election household.

The search must handle non-convex tax reductions, rounded payments and benefit cliffs. It will combine a
global grid with data-derived income/credit breakpoints and cent-level refinement, evaluating both sides
of discontinuities. A single equalizing transfer, tax-only objective or an unconstrained local minimizer
would not meet the issue. Quebec requires a joint search over the independent federal and provincial
elections, rather than optimizing the two tax subtotals in isolation. Final numerical resolution, search
coverage, differential checks and measured runtime are recorded below with the implementation results.

## Alberta #147 re-sizing

The earlier conservative bound already allows the claimant's full own pension credit and the spouse's
full unused pension and age credits together with a full spouse amount and maximum payroll credits.
Splitting cannot enlarge any of those annual caps. After splitting, claimant net income is still at least
taxable income and household pension cash is conserved. OAS adds nonnegative taxable cash; its recovery
deduction cannot enlarge the supported credit-base bound or create cash below taxable income.

Therefore the #147 inequalities continue to hold for the selected election, including the combination
of automatic OAS and splitting: `B <= 2p + a + 2k + w + A(t)` and `H >= q + 50u` for nonnegative income
components. The independently calculated maximum usable household relief remains $50.535304 in 2025
and $53.593391 in 2026; the effective-rate/gap bounds remain 0.080822 and 0.083897 percentage points.
They are below the 0.1-point scope rule. A freely chosen unrelated capital loss has the same disclosed
denominator sensitivity as #147 and is not new evidence of materiality. No Alberta supplement data is added.
Implementation checks will exercise the actual selected Alberta election as well as this invariant bound.
