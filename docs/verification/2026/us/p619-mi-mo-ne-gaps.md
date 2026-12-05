# Michigan, Missouri and Nebraska engine corrections for 2026

The six existing moved-household goldens have the same inputs and results. The new rule probes use filed or certified
claim facts. An omitted heating claim, farmland agreement, staff classification or federal line 29 contributes zero.

## Michigan

At $75,000 of wages, one adult and one claimed permanently disabled dependent receive two $5,900 ordinary exemptions
and one estimated $3,500 special exemption. Taxable income falls from $63,200 to $59,700. Multiplying by 4.25% gives
$2,537.25, filed as **$2,537** (previously $2,686). The $3,500 is $1,800 × 319.997 ÷ 165.500 rounded to $100.
The federal dependent flags establish a claimed dependent, including an eligible ITIN holder. The ordinary assumption
is that the household claims the special exemption. A dependent filing their own claim can opt out. The age screen
carries forward from the last booklet. At exactly the cutoff age, year-end age alone cannot establish eligibility
on the cutoff date, so the engine requires confirmation. These probes concern permanent disability.
[MI-1040 line 9b][mi-return] · [MCL 206.30][mi-special] · [CPI-U][cpi] · [base CPI-U][base-cpi]

MI-1040CR-5 lines 4 and 6 take the qualifying taxes on and off the certified agreement. Within the wage-only model,
loss and depletion adjustments are zero. At $10,000 of resources and a $3,000 homestead bill, the homestead award is
($3,000 − $320) × 60% = $1,608. With all tax under agreement, line 15 is $3,000 − $350 = $2,650. Lines 16–20 leave
only $3,000 − $1,608 = **$1,392** for farmland, previously zero. Moving $600 off the agreement gives a $2,050
tentative credit and the same combined cap. With $1,600 on agreement and $1,400 off, the $1,250 tentative award fits.
A $350 agreement bill exactly meets the contribution and earns zero. [Guide, CR-5 lines 4–20][mi-guide]

For an eligible full-year heating claim, enter the line 15h exemption count and either qualifying fuel bills for the
12 months ending in October or heat included in rent. The count includes eligible resident children, dependent adults
and special exemptions under the form's rules. It can differ from the federal dependent count. The claim assumes
the household meets the residency and immigration tests. The wage-only resource measure deducts eligible after-tax
health premiums. The 2026 allowances and income and fuel ceilings are estimates. Funding proration carries forward.
[MI-1040CR-7 lines 13, 15 and 35–45][mi-guide] · [MCL 206.527a][mi-heat]

With one exemption and $10,000 of resources, line 38 is $615 − $350 = $265. Separate billing gives **$159** after
60% proration. Heat included in rent gives round($265 × 50%) = $133, then round($133 × 60%) = **$80**. With $5,000
of billed fuel, line 40 caps the cost at $4,005. Line 43 is round(($4,005 − $1,100) × 70%) = $2,034. The larger
amount gives **$1,220** on line 45. With $18,000 income and $1,995 billed, line 43 rounds $10.50 to $11 before
line 45 rounds $6.60 to $7. Heating assistance counts toward the household benefit and is paid separately from
MI-1040 income tax. Partial-year and shared-homestead apportionment are outside the full-year claim input.
[Form and payment instructions][mi-guide] · [Poverty guidelines][hhs] · [Household energy CPI-U][energy] · [CPI-U][cpi]

## Missouri

For spouses earning $42,000 and $5,000 with two qualifying children, $47,000 − $32,200 = $14,800. The 89% and 11%
AGI shares allocate $13,172 and $1,628. Column taxes round to $439 and $6 under the chart. The federal EIC table gives
$3,975, so MO-WFTC line 6 is $795. With no preceding credits, line 9 is $445. Line 10 uses **$445**, leaving **$0**
and a rankable return. The engine fills the first spouse's liability before applying the balance to the second.
This is an internal allocation of a single return credit. For two $30,000 earners the EIC row midpoint gives
round($7,316 − ($60,025 − $31,160) × 21.06%) = $1,237. Each $13,900 column owes $473, so the $247 credit leaves $699.
[MO-WFTC lines 5–10][wftc] · [Resident instructions][mo-return] · [2026 chart][mo-chart] · [Federal tables][irs]

At $75,000 Missouri AGI, $8,000 federal line 22 and $1,000 refundable AOTC, the federal subtraction is
($8,000 − $1,000) × 15% = **$1,050**, versus $1,200 with zero line 29. Line 28 ACTC is excluded. An aggregate with
unidentified refundable credits still needs detail. The optional filing-unit input is the already determined Form
1040 line 29 amount. It also reduces federal net liability once. For a $75,000 single wage earner, taxable federal
income is $58,900. The $58,925 table midpoint gives $7,676 federal tax. Entering $1,000 lowers federal net tax to
$6,676 and changes the subtraction from $1,151 to $1,001. Missouri taxable income rises from $57,749 to $57,899.
The chart gives $2,534 and $2,541, a **$7** increase. [MO-1040 lines 9–10][mo-return] · [Form 1040 line 29][irs]

## Nebraska

Enter the approved School Readiness staff level on each eligible adult. Written approval accounts for the employment
and training requirements, certification, application ordering and shared statewide authorization. Level 1 through 5
pays **$2,436, $2,754, $3,072, $3,389 or $3,707** per approved person. The credit is refundable. Two spouses with
level 1 and level 5 approvals receive **$6,143**, including when their state liability is smaller. A provider award
uses a different program. [2026 level table][ne-table] · [DOR staff approval instructions][ne-staff]

[mi-return]: ../sources/p414-mi-return-rounding.txt
[mi-special]: ../sources/p607-mi-special-exemption.txt
[cpi]: ../sources/p607-bls-all-items.txt
[base-cpi]: ../sources/p607-bls-all-items-base.txt
[mi-guide]: ../sources/p4-mw-mi-guide.txt
[mi-heat]: ../sources/p607-mi-heating-law.txt
[energy]: ../sources/p607-bls-household-energy.txt
[hhs]: ../sources/p607-hhs-poverty.txt
[wftc]: ../sources/p619-mo-wftc.txt
[mo-return]: ../sources/p4-mw-mo-book.txt
[mo-chart]: ../sources/p4-mw-mo-estimated.txt
[irs]: ../sources/p4-fed-irs-draft-tables.txt
[ne-table]: ../sources/p607-ne-readiness.txt
[ne-staff]: ../sources/p4-mw-r1-ne-staff.txt
