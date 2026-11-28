"""Independent arithmetic for #20. No production engine, data loader or snapshot imports."""
import json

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
    senior_oeptc = 290 + 617 + 380 - .02 * (58000 - 43571)
    cancellation = 3800
    benefits = geb + sales_credit + homeowner + senior_oeptc + cancellation
    # Recipient's $202 Ontario bracket tax is entirely removed by Ontario's tax reduction.
    donor_provincial = 53891 * .0505 + (54000 - 53891) * .0915
    out['2026-ON-property-cliff'] = 58000 * .14 + donor_provincial + 600 - benefits
    assert abs(out['2026-ON-property-cliff'] - 6274.349) < 1e-8
    # The two Quebec elections at the retirement cap, and the repayment/pool interaction.
    assert 3000 - 3470 / 1.25 == 224
    assert abs(3000 - 3541 / 1.25 - 167.2) < 1e-8
    assert 1500 * .15 * .1875 == 42.1875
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
