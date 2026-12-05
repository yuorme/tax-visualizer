# Kansas K-40 line 8 and federal Schedule A

For 2026, the Kansas column carries forward the final 2025 resident table and worksheet. The 2026 K-40ES confirms
the 5.58% upper rate. Page 7 of the resident booklet directs taxpayers to use the table through $100,000 of K-40
line 7. On page 34, the worksheet multiplies all of line 7 by 5.58%, then subtracts $175 for married filing jointly
or $87 for single, head of household and married filing separately. Page 20 requires whole dollars on the return.
[Resident booklet, pp. 7, 20 and 34][return] · [2026 estimated schedule, p. 2][estimated]

## Filing statuses and boundaries

The new schedule goldens cover all four filing statuses. Both $99,999 and $100,000 fall in the final printed
table row, which gives $5,491 nonjoint and $5,404 joint. At $100,001 the worksheet product is $5,580.0558.
The two existing K-40 line 8 assertions at this income change as follows.

- **Single, $5,492.6558 → $5,493.** Subtract $87 from the product and round $5,493.0558 to whole dollars.
- **Joint, $5,405.2558 → $5,405.** Subtract $175 from the product and round $5,405.0558 to whole dollars.

At $100,010 nonjoint, the former bracket result was $5,493.158. The worksheet gives $5,580.558 − $87,
rounded to **$5,494**. At $100,006 joint, the worksheet gives $5,580.3348 − $175, rounded to **$5,405**.
Rounding the estimated schedule with its implicit $174.80 subtraction would give $5,406. At $102,500,
the product is $5,719.50. Both exact halves round up, to **$5,633** nonjoint and **$5,545** joint. [Page 34][return]

## Mutation assertions

The three previous single-filer probes used the estimated bracket result of $5,492.6558 at $100,001.
Each replacement first verifies the published amount, changes one parameter, then checks the specific failure.

- **Lower rate → worksheet rounding.** The old probe reduced 5.2% to 5.1% on the first $23,000.
  The new probe keeps cents on line 8. At $100,001 it returns $5,493.06 from $5,493.0558 instead of $5,493.
- **Top rate → worksheet cutoff.** The old probe reduced 5.58% to 5.5% on the excess over $23,000.
  Moving the worksheet start from $100,001 to $100,002 sends $100,001 to the table. Its final row ends at
  $100,000, so the probe requires a missing-row error in place of the correct $5,493.
- **Bracket boundary → final table row width.** The old probe moved the marginal threshold from $23,000 to $23,001.
  Shortening the printed $99,951–$100,000 row from 50 dollars to 49 leaves $100,000 uncovered. The probe requires
  a missing-row error in place of the printed $5,491. [Final table row and worksheet][return]

The Kansas production SHA-256 prefix changes from `54238e2371e4` to `ef5422eb8516` for the new schedule ID
and its evidence. The import test still compares the full hash and pins the Kansas change note to #596 and #603.

## Review homeowner

With $150,000 of wages, $36,276 mortgage interest, $4,000 real estate tax and a $9,160 exemption, the single
owner has $100,564 on K-40 line 7. The worksheet gives $100,564 × 5.58% − $87 = $5,524.4712, so line 8 is
**$5,524**. The previous schedule gave $5,524.0712. The 4% county override adds $6,000, bringing the state and
local income tax payment on Schedule A from $11,524.0712 to **$11,524**. [K-40 line 8][return]

After interest, property tax and this payment, federal taxable income moves from $98,199.9288 to **$98,200**.
The $50 federal table band now has a midpoint of $98,225. Its tax is $5,800 + 22% × ($98,225 − $50,400)
= $16,321.50, rounded to **$16,322**. The prior $98,175 midpoint gave $16,311. Adding $5,524 Kansas tax,
$6,000 county tax, $11,475 FICA and $4,000 property tax brings yearly tax from $43,310.0712 to **$43,321**.
[Federal rates](../sources/p4-fed-irs-inflation.txt) · [Draft tax table](../sources/p4-fed-irs-draft-tables.txt)

The two existing Kansas household goldens have $67,911 and $66,120 of Kansas taxable income. Both use the
published table. No existing household golden cells move. [Batch 1 calculations](p414-midwest.md)

[return]: ../sources/p4-mw-ks-instructions.txt
[estimated]: ../sources/p4-mw-ks-estimated.txt
