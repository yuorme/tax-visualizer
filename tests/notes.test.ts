// The page notes and tooltips are built from the year's data: they render for every year, cover every info button
// that asks for them, and change when a data value changes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";
import { chromium } from "playwright";
import { listYears, loadYear } from "../src/data/load.ts";
import type { YearData } from "../src/data/schema.ts";
import { DEFAULT_INCOME, spendEst } from "../src/ui/defaults.ts";
import {
  footerNotes,
  type PageDefaults,
  portfolioTooltips,
  retirementTooltips,
  roundPercent,
  tooltips,
} from "../src/ui/notes.ts";
import { portfolioAssumptions } from "../src/ui/portfolio.ts";

// The page's own starting values, so the notes are checked against what the page uses.
const page: PageDefaults = { defaultIncome: DEFAULT_INCOME, spendEst };
const render = (y: YearData) => [footerNotes(y, page), ...Object.values(tooltips(y))].join("\n");
const html = fs.readFileSync(new URL("../src/ui/index.html", import.meta.url), "utf8");
const noteKeys = [...html.matchAll(/data-note="([^"]+)"/g)].map(m => m[1]);

for (const year of listYears())
  test(`${year}: Health Services Fund notes follow the installed program`, () => {
    const y = loadYear(year);
    const tips = tooltips(y);
    const rule = y.provinces.find(p => p.code === "QC")?.healthServicesFund;
    const active = !!rule;
    assert.equal(tips.otherIncome.includes("contribution on non-employment income is not modelled"), !active);
    assert.equal(tips.otherIncome.includes("calculated separately for each person"), active);
    assert.equal(tips.otherDeductions.includes("do not reduce Quebec's Health Services Fund"), active);
    assert.equal(footerNotes(y, page).includes("Health Services Fund contribution"), active);
    if (active) {
      assert.match(tips.otherIncome, /taxable capital gains and actual dividends/);
      assert.match(tips.otherIncome, /RRSP, FHSA and childcare deductions do not reduce it/);
      assert.match(tips.otherIncome, /OAS and taxable support receipts are excluded/);
      assert.equal(tips.otherIncome.includes("caps and income rules provisionally continue"), year === 2026);
      assert.ok(tips.otherIncome.includes(`$${rule.params.threshold.toLocaleString("en-CA")}`));
      assert.ok(tips.otherIncome.includes(`$${rule.params.upperThreshold.toLocaleString("en-CA")}`));
      assert.equal(tips.otherIncome.includes("TP-1 line 248 also deducts employee enhanced QPP"), year === 2019);
    }
  });

test("Health Services Fund wording follows program presence and changed parameters, not the calendar year", () => {
  const y = structuredClone(loadYear(2026));
  const qc = byCode(y, "QC");
  assert.ok(qc.healthServicesFund);
  qc.healthServicesFund.params.threshold = 19000;
  y.year = 2030;
  assert.match(tooltips(y).otherIncome, /above \$19,000/);
  delete qc.healthServicesFund;
  assert.match(tooltips(y).otherIncome, /contribution on non-employment income is not modelled/);
});

for (const year of [2019, 2020, 2021, 2022, 2023, 2024]) {
  test(`${year}: child amount notes describe the back-filled claimant rules`, () => {
    const text = footerNotes(loadYear(year), page);
    assert.match(
      text,
      /follow each program's rules for who can claim them and whether unused amounts can transfer to a spouse\./,
    );
    assert.doesNotMatch(text, /are claimed by the parent who claims the children/);
    assert.match(text, /Manitoba's non-refundable family tax benefit adds a base of \$2,065/);
    assert.match(text, /9% of the claimant's own net income and converts at 10.8%/);
    assert.match(text, /The higher-net-income spouse claims the children/);
  });
}

for (const year of [2025, 2026]) {
  test(`${year}: child amount notes describe program-specific claimants and transfers`, () => {
    const text = footerNotes(loadYear(year), page);
    assert.match(
      text,
      /follow each program's rules for who can claim them and whether unused amounts can transfer to a spouse\./,
    );
    assert.doesNotMatch(text, /are claimed by the parent who claims the children/);
    assert.match(text, /Manitoba's non-refundable family tax benefit adds a base of \$2,065/);
    assert.match(
      text,
      /\$2,752 per qualifying child through age 18, excluding a child claimed as an eligible dependant/,
    );
    assert.match(text, /9% of the claimant's own net income and converts at 10.8%/);
    assert.match(text, /The higher-net-income spouse claims the children/);
    assert.match(text, /On equal incomes, the model interprets the Act's silence as allowing either spouse/);
    assert.match(text, /age alone does not establish eligibility/);
    assert.match(text, /on equal incomes, the model elects the eligible claimant giving the lower household tax/);
    assert.equal(text.includes("filing conditions provisionally continue"), year === 2026);
  });
}

test("2019 notes describe the historical benefits, levy, MSP premiums and flat personal amount", () => {
  const text = render(loadYear(2019));
  assert.match(text, /is \$12,069 at every income/);
  assert.match(text, /Alberta pays separate child and employment benefits/);
  assert.match(text, /Each positive component has its own \$10 annual minimum/);
  assert.match(text, /ordered maximum amounts \$2,472, \$1,735, \$1,735 and \$1,852/);
  assert.match(text, /early childhood tax benefit pays \$660 annually only for children under six/);
  assert.match(text, /Nova Scotia pays annual amounts of \$625, \$825 and \$900/);
  assert.match(text, /temporary deficit reduction levy is added after provincial credits/);
  assert.match(text, /MSP premiums are assessed per adult on family net income/);
  assert.match(text, /adding back 50% of claimed childcare deductions/);
  assert.doesNotMatch(text, /NaN|undefined/);
});

test("2020 notes distinguish BC's young-child and all-child periods", () => {
  const text = render(loadYear(2020));
  assert.match(text, /early childhood benefit covers 3 months for children under six/);
  assert.match(text, /reduced by 1.32% per child on family income above \$100,000/);
  assert.match(text, /child opportunity benefit covers 9 months for all children under 18/);
  assert.match(text, /Household ages are held fixed across both periods/);
  assert.match(text, /20% of rent paid for renters, capped at \$700/);
  assert.doesNotMatch(text, /school tax rebate \(0%/);
});

test("2021 notes explain ordered NS child amounts and MB's rental share before its cap", () => {
  const text = render(loadYear(2021));
  assert.match(text, /Nova Scotia pays annual amounts of \$925, \$825 and \$900/);
  assert.match(text, /first child's amount stays whole and later children's amounts are paid at 50%/);
  assert.match(text, /up to \$525, 15% of rent paid before applying the cap/);
  assert.match(text, /school tax rebate \(25% of estimated school taxes\)/);
  assert.match(
    text,
    /Saskatchewan's low-income tax credit includes estimated parameters; its modelled reduction rate is 2.75%/,
  );
  assert.doesNotMatch(text, /Saskatchewan's reduction rate.*worked out from CRA/);
  assert.doesNotMatch(text, /B.C.'s renter's tax credit/);
});

test("2022 notes explain BC's separate periods and omit the later renter credit", () => {
  const text = render(loadYear(2022));
  assert.match(text, /9 months at annual maximum amounts of \$1,600/);
  assert.match(text, /3 months at annual maximum amounts of \$2,300/);
  assert.match(text, /Each period applies its own income reduction, minimum and zero floor/);
  assert.doesNotMatch(text, /B.C.'s renter's tax credit/);
  assert.match(text, /the published straight-line taper to \$80,000/);
});

for (const year of [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
  test(`${year}: NWT notes describe the selected age-group program and published taper`, () => {
    const y = loadYear(year);
    assert.equal(byCode(y, "NT").childBenefit?.program, "nwt-child-benefit-age-groups");
    const text = render(y);
    assert.match(
      text,
      /counts children under six and aged 6–17 separately, then adds the two annual table entitlements/,
    );
    assert.match(text, /full amount up to \$30,000 of family net income/);
    assert.match(text, /the published straight-line taper to \$80,000, where the benefit reaches zero/);
    assert.doesNotMatch(text, /blends the age-specific table amounts/);
  });
}

test("NWT wording follows thresholds and estimate status", () => {
  const y = structuredClone(loadYear(2026));
  const nt = byCode(y, "NT");
  const selected = nt.childBenefit;
  assert.ok(selected?.program === "nwt-child-benefit-age-groups");
  const text = render(y);
  assert.ok(text.includes("counts children under six and aged 6–17 separately"));
  assert.ok(!text.includes("blends the age-specific table amounts by the share of children under six"));
  assert.match(text, /the published straight-line taper to \$80,000/);
  assert.match(text, /Nunavut's uses the 3% \/ 5% rates in its 2026 Bill 4\./);

  selected.params.fullUpTo = 31000;
  selected.params.endsAt = 81000;
  selected.estimated = true;
  const changed = render(y);
  assert.match(changed, /full amount up to \$31,000 of family net income/);
  assert.match(changed, /an estimated straight-line taper to \$81,000/);
  assert.doesNotMatch(changed, /the published straight-line taper to \$80,000/);
});

test("flat federal basic personal amounts render without a fictitious federal phase-out", () => {
  const y = structuredClone(loadYear(2025));
  y.federal.basicPersonalAmount = 12069;
  const text = render(y);
  assert.match(text, /\$12,069 federally/);
  assert.match(text, /is \$12,069 at every income/);
  assert.doesNotMatch(text, /federal amount[^.]*drops from/);
});

test("2023 notes describe PEI surtax and separate NL periods without later programs", () => {
  const text = render(loadYear(2023));
  assert.match(text, /Prince Edward Island adds a surtax of 10% of provincial tax above \$12,500/);
  assert.match(text, /after dividend tax credits and before the low-income tax reduction/);
  assert.match(text, /calculate each period separately, then weight its entitlement/);
  assert.match(text, /Period 1 \(50% of the year\): annual amounts \$447/);
  assert.match(text, /Period 2 \(50% of the year\): annual amounts \$1,788/);
  assert.match(text, /no second additional contribution applies/);
  assert.doesNotMatch(text, /the PEI Child Benefit|and 0% on earnings/);
});

test("historical notes distinguish school-tax relief and statutory NL reductions from later approximations", () => {
  const y = structuredClone(loadYear(2025));
  const mb = y.provinces.find(p => p.code === "MB");
  const nl = y.provinces.find(p => p.code === "NL");
  assert.ok(mb && nl);
  // This specimen supplies the historical school-credit rule, before the replacement relief programs.
  delete mb.propertyRelief;
  mb.credits = [
    {
      program: "mb-school-tax-credits",
      name: "School relief",
      nameRenter: "Renters tax credit",
      estimated: true,
      params: { schoolTaxShare: 0.5, schoolRebateRate: 0.5, educationCreditMax: 350, renterMax: 525 },
    },
  ];
  nl.childBenefit = {
    program: "nl-child-benefit-reduction",
    params: {
      perChild: [1788, 1896, 2036, 2188],
      threshold: 17397,
      rate: [0.161, 0.3318, 0.5151],
      additionalRate: 0.1971,
    },
  };
  y.federal.workersBenefit.estimated = true;
  y.federal.workersBenefit.estimationNote = "Quebec thresholds are derived from published maxima and rates";
  const text = render(y);
  assert.match(text, /school tax rebate \(50% of estimated school taxes\)/);
  assert.match(text, /up to \$350 of remaining school taxes/);
  assert.match(text, /up to \$525, capped by rent paid/);
  assert.match(text, /school taxes are estimated as 50%/);
  assert.match(text, /published reduction rates are 16.1%, 33.18% and 51.51%/);
  assert.match(text, /plus 19.71% for each additional child/);
  assert.match(text, /Quebec thresholds are derived from published maxima and rates/);
  assert.doesNotMatch(
    text,
    /until CRA publishes them|homeowners affordability|Newfoundland and Labrador benefits are tapered/,
  );
});

for (const year of listYears()) {
  test(`${year}: notes and tooltips render from the data`, () => {
    const y = loadYear(year);
    // The page adds the Portfolio and retirement tooltips to every year's, from data that doesn't follow the selection.
    const all = listYears().map(loadYear);
    const tips = { ...tooltips(y), ...portfolioTooltips(portfolioAssumptions(all)), ...retirementTooltips(all) };
    assert.ok(noteKeys.length > 0);
    for (const k of noteKeys) assert.ok(tips[k], `no tooltip for data-note="${k}"`);
    const text = render(y);
    assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/);
    assert.match(text, new RegExp(`\\b${year}\\b`));
  });
}

test("2026: notes quote the year's figures", () => {
  const text = render(loadYear(2026));
  for (const s of [
    "federal: 14% of $16,452",
    "up to the 2026 dollar limit of $33,810",
    "drops from $16,452 to $14,829 between $181,440 and $258,482",
    "Manitoba's $15,780 phases out to zero between $200,000 and $400,000",
    "phased out between $25,570 and $44,952 of net income",
    "New Brunswick's is based on 2025 figures indexed by 2%",
    "Newfoundland and Labrador's individual ($24,191) and family ($40,905) thresholds are provisional",
    "They use the 2025 figures with 1.1% provincial indexation (CRA T4032NL)",
    "from $11,932 in Nova Scotia to $22,769 in Alberta",
    "from 5% GST in Alberta and the territories to 15% HST in New Brunswick, Newfoundland and Labrador and PEI",
    "from 0.34% in Vancouver to 1.67% in Charlottetown",
    "the Northwest Territories and Nunavut withhold a 2% payroll tax",
    "Vancouver 0.34%, Whitehorse 1.10%, Calgary 0.66%, Yellowknife 0.96%",
    "its April 2026 budget increase to $13,094, effective January 1, 2026",
    "$2,000 for one person, $2,800 for two, $3,500 for three, $4,000 for four, $4,500 for five and $4,900 for six",
    "(15% for the U.S. under the tax treaty)",
  ])
    assert.ok(text.includes(s), `missing: ${s}`);
});

// Program names, former names, benefit periods and rate sources come from each year's data: 2026 renamed the GST/HST
// credit and replaced PEI's sales tax credit, so neither year's names may show up in the other's notes.
const PROGRAMS: Record<number, { has: string[]; not: string[] }> = {
  2025: {
    has: [
      "for July 2025 to June 2026: the GST/HST credit ($349 per adult",
      "household above: the GST/HST credit, the Canada Workers Benefit",
      "the Nova Scotia affordable living tax credit; the PEI sales tax credit; and",
      "Nunavut's uses the 3% / 5% rates in its 2026 Bill 4 (no 2025 source gives them).",
      "using July 2025 to June 2026 amounts",
    ],
    not: ["Groceries", "essentials benefit", "formerly", "renamed", "July 2026 to", "2025 Bill 4"],
  },
  2026: {
    has: [
      "household above: the Canada Groceries and Essentials Benefit (formerly the GST/HST credit), the Canada Workers",
      "for July 2026 to June 2027: the Canada Groceries and Essentials Benefit (the renamed GST/HST credit: $445 per adult",
      "the Nova Scotia affordable living tax credit; the PEI essentials benefit; and",
      "Nunavut's uses the 3% / 5% rates in its 2026 Bill 4.",
    ],
    not: ["PEI sales tax credit", "July 2025", "no 2025 source"],
  },
};
for (const [year, { has, not }] of Object.entries(PROGRAMS))
  test(`${year}: notes name that year's programs and benefit period`, () => {
    const text = render(loadYear(Number(year)));
    for (const s of has) assert.ok(text.includes(s), `missing: ${s}`);
    for (const s of not) assert.ok(!text.includes(s), `should not include: ${s}`);
  });

// Real data: every listed city rate appears with its own value; derived rates are named once, in province order.
const PROPERTY_NOTES = {
  2025: {
    list: "Home value × the typical residential rate in each province's largest city for 2025: Vancouver 0.31%, Whitehorse 1.12%, Calgary 0.62%, Yellowknife 1.03%, Saskatoon 1.00%, Winnipeg 1.24%, Iqaluit 1.57%, Toronto 0.75%, Montreal 0.66% (school tax is billed separately), Moncton 1.38%, Charlottetown 1.67%, Halifax 1.12% and St. John's 0.91%. The Yellowknife, Saskatoon, Winnipeg, Iqaluit and Moncton rates are estimates derived from published 2025 municipal rates. Land transfer tax is a one-time cost and isn't included.",
    tip: "from 0.31% in Vancouver to 1.67% in Charlottetown; the Yellowknife, Saskatoon, Winnipeg, Iqaluit and Moncton rates are estimates derived from published 2025 municipal rates. Editing",
  },
  2026: {
    list: "Home value × the typical residential rate in each province's largest city for 2026: Vancouver 0.34%, Whitehorse 1.10%, Calgary 0.66%, Yellowknife 0.96%, Saskatoon 1.05%, Winnipeg 1.32%, Iqaluit 1.57%, Toronto 0.77%, Montreal 0.66% (school tax is billed separately), Moncton 1.38%, Charlottetown 1.67%, Halifax 1.14% and St. John's 0.91%. The Yellowknife, Saskatoon, Winnipeg, Iqaluit, Moncton and Halifax rates are estimates derived from published 2026 municipal rates. Land transfer tax is a one-time cost and isn't included.",
    tip: "from 0.34% in Vancouver to 1.67% in Charlottetown; the Yellowknife, Saskatoon, Winnipeg, Iqaluit, Moncton and Halifax rates are estimates derived from published 2026 municipal rates. Editing",
  },
};
for (const [year, { list, tip }] of Object.entries(PROPERTY_NOTES))
  test(`${year}: notes list every city rate and name the derived estimates`, () => {
    const text = render(loadYear(Number(year)));
    assert.ok(text.includes(list), `missing: ${list}`);
    assert.ok(text.includes(tip), `missing: ${tip}`);
    assert.doesNotMatch(text, /territorial rates are rough estimates|use a rough|not yet checked/);
  });

test("property-rate rounding is decimal-safe: halves round up despite binary floating point", () => {
  assert.equal(roundPercent(0.012345, 3).toFixed(3), "1.235");
  assert.equal(roundPercent(0.01004999999999, 2).toFixed(2), "1.00");
  assert.equal(roundPercent(0.01005, 2).toFixed(2), "1.01");
  for (const [rate, shown] of [
    [0.00955, 0.96],
    [0.01115, 1.12],
    [0.013808, 1.38],
    [0.00311827, 0.31],
    [0.0167, 1.67],
  ] as const)
    assert.equal(roundPercent(rate, 2), shown, String(rate));
  assert.equal(roundPercent(0.01, 1), 1);
});

for (const year of listYears())
  test(`${year}: the notes display every city rate at two decimal places`, () => {
    const y = loadYear(year);
    const text = render(y);
    for (const p of y.provinces) {
      if (p.propertyTax.rough) continue;
      const city = p.propertyTax.city.replace(/ \(est\.\)$/, "");
      assert.ok(text.includes(`${city} ${roundPercent(p.propertyTax.rate, 2).toFixed(2)}%`), `${year} ${city}`);
    }
  });

test("the property-rate field, comparison and breakdown round the edited home rate at their own precision", async () => {
  // Build from this checkout so an older dist/index.html cannot mask a regression in app.ts.
  execFileSync(process.execPath, ["--import", "tsx", "scripts/build.ts"], { cwd: new URL("..", import.meta.url) });
  await using browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, reducedMotion: "reduce" });
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  await page.selectOption("#tax-year", "2026");
  await page.selectOption("#home", "NS");
  await page.selectOption("#compare-dest", "NT");
  await page.click("#tab-home");
  await page.click("#advanced-level");
  await page.fill("#hv", "500000");

  const settle = () => page.waitForFunction(() => document.body.dataset.calculating === "false");
  const comparison = page.getByRole("cell", { name: /^Property tax \(/ });
  await settle();
  assert.equal(await comparison.textContent(), "Property tax (1.14% vs 0.96%)");

  const field = page.getByRole("textbox", { name: "Municipal rate" });
  for (const [typed, shown, summary] of [
    ["1.2345", "1.235", "1.23%"],
    ["1.004999999999", "1.005", "1%"],
    ["1.005", "1.005", "1.01%"],
  ]) {
    await field.fill(typed);
    await field.blur();
    await settle();
    assert.equal(await field.inputValue(), shown, `${typed}% in the field`);
    assert.equal(await comparison.textContent(), `Property tax (${summary} vs 0.96%)`, `${typed}% in the comparison`);
    await page.click("#col-NS .stack .h");
    const tooltip = page.locator("#tip .t-sub").first();
    assert.equal(await tooltip.textContent(), `${summary} on a $500,000 home (your rate).`, `${typed}% in the tooltip`);
  }
});

test("rough property tax placeholders are listed apart and flagged in the tooltip", () => {
  // Synthetic: no current year has a rough rate, so two territories are made placeholders to keep the wording covered.
  const y = structuredClone(loadYear(2026));
  for (const p of y.provinces) {
    delete p.propertyTax.estimated;
    if (p.code === "YT" || p.code === "NU") Object.assign(p.propertyTax, { rate: 0.01, rough: true, estimated: true });
  }
  const text = render(y);
  assert.ok(text.includes("Halifax 1.14% and St. John's 0.91%. Whitehorse and Iqaluit use a rough 1.0% estimate."));
  assert.ok(text.includes("from 0.34% in Vancouver to 1.67% in Charlottetown; territorial rates are rough estimates."));
  assert.ok(!text.includes("Whitehorse 1.00%") && !text.includes("Iqaluit 1.00%"));
});

test("published city rates carry no estimate caveat", () => {
  const y = structuredClone(loadYear(2026));
  for (const p of y.provinces) delete p.propertyTax.estimated;
  const text = render(y);
  assert.ok(text.includes("from 0.34% in Vancouver to 1.67% in Charlottetown. Editing"));
  assert.ok(text.includes("Halifax 1.14% and St. John's 0.91%. Land transfer tax"));
  assert.doesNotMatch(text, /derived from published 2026 municipal rates/);
});

test("a single estimated property tax rate is named, and stays in the list", () => {
  const y = structuredClone(loadYear(2026));
  for (const p of y.provinces) p.propertyTax.estimated = p.code === "ON";
  const text = render(y);
  assert.ok(text.includes("Iqaluit 1.57%, Toronto 0.77%, Montreal"));
  assert.ok(
    text.includes("St. John's 0.91%. The Toronto rate is an estimate derived from published 2026 municipal rates."),
  );
  assert.ok(
    text.includes("1.67% in Charlottetown; the Toronto rate is an estimate derived from published 2026 municipal"),
  );
});

test("when every provincial property tax rate is estimated, the notes say so once", () => {
  const y = structuredClone(loadYear(2026));
  for (const p of y.provinces) p.propertyTax.estimated = true;
  const text = render(y);
  assert.ok(
    text.includes("St. John's 0.91%. Provincial rates are estimates derived from published 2026 municipal rates."),
  );
  assert.ok(
    text.includes("1.67% in Charlottetown; provincial rates are estimates derived from published 2026 municipal"),
  );
});

for (const year of listYears())
  test(`${year}: rough property tax placeholders are also marked estimated`, () => {
    for (const p of loadYear(year).provinces)
      if (p.propertyTax.rough) assert.equal(p.propertyTax.estimated, true, `${p.code} rough but not estimated`);
  });

// Each case changes one data value and names text that must appear (and text that must go) as a result.
const CASES: [string, (y: YearData) => void, string, string][] = [
  [
    "federal basic personal amount",
    y => {
      assert.equal(typeof y.federal.basicPersonalAmount, "object");
      if (typeof y.federal.basicPersonalAmount === "object") y.federal.basicPersonalAmount.max = 17000;
    },
    "$17,000",
    "$16,452",
  ],
  [
    "RRSP dollar limit",
    y => {
      y.federal.rrsp.limit = 35000;
    },
    "limit of $35,000",
    "$33,810",
  ],
  [
    "EI rate",
    y => {
      y.federal.payroll.ei.rate = 0.0171;
    },
    "EI: 1.71% of earnings",
    "1.63%",
  ],
  [
    "capital gains inclusion",
    y => {
      y.federal.investment.capitalGainsInclusion = 0.6;
    },
    "Only 60% of a net gain",
    "half of a net gain",
  ],
  [
    "indexation factor",
    y => {
      y.federal.indexation = 0.027;
    },
    "indexed by 2.7%",
    "indexed by 2%",
  ],
  [
    "Ontario surtax threshold",
    y => {
      byCode(y, "ON").surtax = [
        [6000, 0.2],
        [7446, 0.36],
      ];
    },
    "20% of Ontario tax over $6,000",
    "$5,818",
  ],
  [
    "Vancouver property rate",
    y => {
      byCode(y, "BC").propertyTax.rate = 0.0025;
    },
    "Vancouver 0.25%",
    "Vancouver 0.34%",
  ],
  [
    "Nova Scotia basic personal amount",
    y => {
      byCode(y, "NS").basicPersonalAmount = 12500;
    },
    "from $12,500 in Nova Scotia",
    "$11,932",
  ],
  [
    "Ontario child benefit",
    y => {
      const b = byCode(y, "ON").childBenefit;
      if (b?.program === "ontario-child-benefit") b.params.perChild = 1800;
    },
    "up to $1,800 per child",
    "$1,760",
  ],
  [
    "tax year",
    y => {
      y.year = 2030;
      y.federal.year = 2030;
    },
    "July 2030 to June 2031",
    "July 2026",
  ],
];
function byCode(y: YearData, code: string) {
  const p = y.provinces.find(x => x.code === code);
  assert.ok(p, code);
  return p;
}

for (const [what, change, expect, gone] of CASES)
  test(`changing the ${what} changes the notes`, () => {
    const y = structuredClone(loadYear(2026));
    assert.ok(render(y).includes(gone), `2026 text should include ${gone}`);
    change(y);
    const text = render(y);
    assert.ok(text.includes(expect), `expected ${expect}`);
    assert.ok(!text.includes(gone), `${gone} should be gone`);
  });
