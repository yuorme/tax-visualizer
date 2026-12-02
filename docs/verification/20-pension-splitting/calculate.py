"""Independent arithmetic for #20. No production engine, data loader or snapshot imports."""
import json
from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP

FEDERAL = {
    2025: [(57375, .145), (114750, .205), (177882, .26), (253414, .29), (float('inf'), .33)],
    2026: [(58523, .14), (117045, .205), (181440, .26), (258482, .29), (float('inf'), .33)],
}
ALBERTA = {
    2025: [(60000, .08), (151234, .10), (181481, .12), (241974, .13), (362961, .14), (float('inf'), .15)],
    2026: [(61200, .08), (154259, .10), (185111, .12), (246813, .13), (370220, .14), (float('inf'), .15)],
}
QUEBEC = {
    2025: [(53255, .14), (106495, .19), (129590, .24), (float('inf'), .2575)],
    2026: [(54345, .14), (108680, .19), (132245, .24), (float('inf'), .2575)],
}

def bracket_tax(bands, income):
    previous, total = 0, 0
    for upper, rate in bands:
        total += max(0, min(income, upper) - previous) * rate
        previous = upper
    return total

def checks():
    out = {}
    for year in (2025, 2026):
        f, a, q = FEDERAL[year], ALBERTA[year], QUEBEC[year]
        out[f'{year}-AB-cap-one'] = bracket_tax(f, 310000) + bracket_tax(f, 10000) + bracket_tax(a, 310000) + 800
        out[f'{year}-AB-cap-reverse'] = bracket_tax(f, 310000) + bracket_tax(f, 12000) + bracket_tax(a, 310000) + 960
        out[f'{year}-AB-excluded'] = bracket_tax(f, 335000) + bracket_tax(a, 335000)
        out[f'{year}-QC-ordinary'] = bracket_tax(f, 220000) * .835 + bracket_tax(q, 210000) + 1400 + 1000
        out[f'{year}-QC-younger-RPP'] = (bracket_tax(f, 210000) + bracket_tax(f, 10000)) * .835 + bracket_tax(q, 220000) + 1000
        oas = 6*727.67 + 3*734.95 + 3*740.09 if year == 2025 else 3*(742.31+743.05+751.97+762.50)
        out[f'{year}-ON-public-excluded'] = (oas + 10000) * (f[0][1] + .0505)
    # 2026 Toronto: no personal credits. The donor crosses Ontario's first bracket; federal is first-bracket.
    geb = 890 - .05 * (58000 - 46432)
    sales_credit = max(0, 756 - .04 * (58000 - 36309))
    homeowner = 500 - .0333 * (58000 - 45000)
    # Toronto's 2026 residential total 0.767311% on $500,000 (#87): $3,836.555, a $3,836.56 levy; 10% of it in the
    # senior OEPTC. The fixture states a $0 prior-year levy, so the whole levy is the cancelled increase; the
    # credit and the cancellation are each rounded to cents.
    levy = 3836.56
    senior_oeptc = round(290 + 617 + .1 * 3836.555 - .02 * (58000 - 43571), 2)
    cancellation = levy
    benefits = geb + sales_credit + homeowner + senior_oeptc + cancellation
    # Recipient's $202 Ontario bracket tax is entirely removed by Ontario's tax reduction.
    donor_provincial = 53891 * .0505 + (54000 - 53891) * .0915
    out['2026-ON-property-cliff'] = 58000 * .14 + donor_provincial + 600 - benefits
    assert senior_oeptc == 1002.08 and abs(benefits - 5217.34) < 1e-8
    assert abs(out['2026-ON-property-cliff'] - 6234.129) < 1e-8
    # The two Quebec elections at the retirement cap, and the repayment/pool interaction.
    assert 3000 - 3470 / 1.25 == 224
    assert abs(3000 - 3541 / 1.25 - 167.2) < 1e-8
    assert 1500 * .15 * .1875 == 42.1875
    # Review round 1: 2026 federal/AB age schedules, Quebec B/F, ASB's published period rates.
    out['2026-recipient-age-federal'] = 9208 - .15 * (60000 - 46432)
    out['2026-recipient-age-Alberta'] = 6345 - .15 * (60000 - 47234)
    pool = 2 * 3986 + min(3541, 1.25 * 28000) + min(3541, 1.25 * 2000) - .1875 * (90000 - 42955)
    out['2026-QC-pool'] = pool
    out['2026-QC-pool-credit'] = .14 * pool
    out['2026-QC-Schedule-F-saving'] = min(150, .01 * (30000 - 18500))
    def asb(income):
        # Four intermediate decimals, then each monthly payment rounded UP to cents, before summing.
        payments = [(Decimal(5918) - Decimal(income) * Decimal(rate)) / 24 for rate in ('.1554', '.1717')]
        return sum(p.quantize(Decimal('.0001'), rounding=ROUND_HALF_UP)
                   .quantize(Decimal('.01'), rounding=ROUND_CEILING) * 12 for p in payments)
    out['2026-ASB-after-election'] = float(asb(18000))
    out['2026-ASB-no-election'] = float(asb(20000))
    out['2026-ASB-saving'] = float(asb(18000) - asb(20000))
    assert asb(18000) == Decimal('2974.20')
    assert asb(18000) - asb(20000) == Decimal('327.12')
    # ISP3026 excludes OAS. Signed pension entries are retained per person, then combined before floors.
    assert (6000 - 2000) + (0 + 2000) == 6000
    # The only whole cent in [1234.56 − .01, 1234.56) is 1234.55, for scalar and joint search contracts.
    assert Decimal('1234.56') - Decimal('.01') == Decimal('1234.55')
    # #147 invariants continue to bound all supported split credit bases.
    for year, p, age, pension, payroll, threshold, offset in [
        (2025, 22323, 6221, 1719, 4433.58, 46308, 60000),
        (2026, 22769, 6345, 1753, 4642.52, 47234, 61200),
    ]:
        intersection = (2*p + 2*age + 2*pension + payroll + .15*threshold) / 1.15
        saving = .02 * (intersection - offset)
        rate_bound = 100 * saving / (offset + 50*saving)
        assert rate_bound < .1
        out[f'{year}-AB-supplement-bound'] = rate_bound
    return {k: round(v, 8) for k, v in out.items()}

if __name__ == '__main__':
    print(json.dumps(checks(), indent=2))
