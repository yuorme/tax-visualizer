// Whole-dollar expectations are derived in docs/verification/2026/us/p414-northeast.md.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import references from "../d6f9e0bbd0a8decc6c670a737664cc1d5de655f5/reference-values.json" with { type: "json" };
import { pilotAmount as amount, pilotFields as fields, pilotPrograms as programs } from "../p4-fed/pilot-parameters.ts";
import { inputFor as baseInput, complete as covered } from "../p6a-ne/helpers.ts";
import { type Fixture as CreditFixture, input as creditInput } from "../p6c-ne/helpers.ts";
import golden from "./golden-batch1.json" with { type: "json" };
import imports from "./imports-batch1.json" with { type: "json" };
import {
  column,
  forState,
  household,
  incomplete,
  near,
  registerPacketTest,
  type Status,
  schedule,
  stateResult,
  verifyHousehold,
  year,
} from "./production.ts";

const root = new URL("../../../", import.meta.url);
const states = ["CT", "ME", "NH"] as const;
type State = (typeof states)[number];
type Home = `US-${State}`;
const statuses = ["single", "married-filing-jointly", "married-filing-separately", "head-of-household"] as const;
const creditCalculator = createStateCreditCalculator({ federalData: year.federal });

interface Pin {
  path: string;
  sha256: string;
  collectorPath?: string;
  productionSha256?: string;
  change?: string;
}

test("Northeast batch 1 pins every collector import and the exact reviewed-change list", () => {
  assert.equal(imports.commit, "d6f9e0bbd0a8decc6c670a737664cc1d5de655f5");
  assert.deepEqual(imports.jurisdictions, states);
  assert.equal(imports.files.length, 69);
  const paths: string[] = [];
  const changed: string[] = [];
  for (const file of imports.files as Pin[]) {
    assert.match(file.sha256, /^[a-f0-9]{64}$/);
    assert.equal(file.productionSha256 === undefined, file.change === undefined, file.path);
    const actual = createHash("sha256")
      .update(readFileSync(new URL(file.path, root)))
      .digest("hex");
    assert.equal(actual, file.productionSha256 ?? file.sha256, file.path);
    if (actual !== file.sha256) {
      assert.equal(
        file.change,
        file.path.endsWith("/ME.yaml")
          ? "https://github.com/yuorme/tax-visualizer/issues/669 (dependent-care worksheets) and #838 senior returns"
          : "#598, #597 (Schedule 3 vehicle tax credit description) and #859 senior returns",
        file.path,
      );
      changed.push(file.path);
    }
    if (file.collectorPath) {
      assert.equal(file.path, file.collectorPath.replace("tests/us/p4-ne/", `tests/us/${imports.commit}/`));
    }
    paths.push(file.path);
  }
  assert.equal(new Set(paths).size, imports.files.length);
  assert.deepEqual(changed, ["data/us/2026/northeast/CT.yaml", "data/us/2026/northeast/ME.yaml"]);
  for (const code of states) {
    assert.ok(paths.includes(`data/us/2026/northeast/${code}.yaml`));
    for (const kind of ["driving", "housing", "irs-spending", "local-income"])
      assert.ok(paths.includes(`tests/us/${imports.commit}/packets/${code}-${kind}.json`));
  }
});

for (const code of states) {
  const home = `US-${code}` as const;
  for (const [id, expected] of Object.entries(golden[code])) {
    test(`Northeast batch 1 ${code} moved P8b household ${id}`, () => verifyHousehold(home, id, expected));
  }
  registerPacketTest(home);
}

function rows(parameter: Parameter | undefined) {
  assert.ok(Array.isArray(parameter));
  return parameter.map(fields);
}

function program(set: ProgramSet, id: string) {
  const match = programs(set).find(p => p.id === id);
  assert.ok(match, id);
  return match;
}

function checkSources(ids: string[]) {
  for (const id of ids) assert.ok(year.sources[id], id);
}

function creditLine(
  home: Home,
  id: string,
  fixture: Partial<CreditFixture> & Pick<CreditFixture, "income">,
  data = year,
) {
  const input = creditInput({ id, jurisdiction: home, tax: 10000, expected: {}, net: 0, ...fixture });
  if (home === "US-ME") input.filingUnit.meDisabledVeteran = false;
  return creditCalculator({ ...input, data: column(home, data) });
}

function creditAmount(
  home: Home,
  id: string,
  fixture: Parameters<typeof creditLine>[2],
  data = year,
  kind = "applied",
) {
  return covered(creditLine(home, id, fixture, data)).returnLines[`credit:${id}:${kind}`];
}

function base(home: Home, status: Status, agi: number, data = year) {
  const joint = status === "married-filing-jointly" || status === "married-filing-separately";
  const input = baseInput({
    jurisdiction: home,
    wages: joint ? [agi, 0] : [agi],
    status: joint ? "married-filing-jointly" : status,
    dependents: status === "head-of-household" ? 1 : 0,
  });
  const result = covered(calculateStateBase({ ...input, data: column(home, data) }));
  return result.find(unit => unit.adultIds.includes("adult-0")) ?? assert.fail(`Missing ${home} ${status} base`);
}

function bracketTax(brackets: number[][], taxable: number) {
  const [floor, rate, opening] = brackets.findLast(([from]) => from <= taxable) ?? assert.fail("Missing bracket");
  return opening + ((taxable - floor) * rate) / 100;
}

function rowAmount(table: number[][], agi: number) {
  const row = table.find(([over, through]) => agi > over && agi <= through);
  return row?.[2] ?? (agi === 0 ? 0 : table.at(-1)?.[2]);
}

const ct = references.CT;
const me = references.ME;
const nh = references.NH;

for (const status of statuses) {
  const ctRef = ct.schedules[status];
  const meRef = me.schedules[status];

  test(`CT and ME published brackets and top rates, ${status}`, () => {
    for (const [home, reference, expected] of [
      ["US-CT", ct, ctRef],
      ["US-ME", me, meRef],
    ] as const) {
      const id = `${home.slice(3).toLowerCase()}-tax-${status}`;
      const data = program(column(home).incomeTax.schedule, id);
      assert.ok(data.evidence.sources.includes(reference.schedulesSource));
      checkSources(reference.topWageRate.sources);
      const brackets = rows(data.params.brackets);
      assert.equal(amount(data.params["top-wage-rate"]), reference.topWageRate.ratePercent);
      assert.deepEqual(
        brackets.map(r => [amount(r.from), amount(r.rate)]),
        expected.brackets.map(([from, rate]) => [from, rate]),
      );
      if (home === "US-ME") {
        assert.deepEqual(
          brackets.map(r => amount(r["tax-at-floor"] ?? r["base-tax"])),
          expected.brackets.map(r => r[2]),
        );
        assert.equal(amount(data.params["surcharge-rate"]), 2);
      }
      for (const [from] of expected.brackets) {
        for (const taxable of [Math.max(0, from - 1), from, from + 1, from + 1000]) {
          assert.equal(
            schedule(home, status, taxable).scheduleTax,
            Math.round(bracketTax(expected.brackets, taxable)),
            `${home} $${taxable}`,
          );
        }
      }
    }
    for (const [taxable, tax] of ctRef.examples) assert.equal(schedule("US-CT", status, taxable).scheduleTax, tax);
  });

  test(`CT Tables A, C, D and E at whole-dollar steps, ${status}`, () => {
    const [exemptionStart, full] = ctRef.exemption;
    const params = program(column("US-CT").incomeTax.base, `ct-base-${status}`).params;
    assert.deepEqual(
      [
        amount(params["exemption-phaseout-over"]),
        amount(params["personal-exemption"]),
        amount(params["exemption-phaseout-step"]),
        amount(params["exemption-reduction-per-step"]),
      ],
      [exemptionStart, full, 1000, 1000],
    );
    for (let step = 0; step <= full / 1000; step++) {
      const agi = exemptionStart + step * 1000;
      if (status !== "married-filing-separately") {
        assert.equal(base("US-CT", status, agi).exemptions, full - step * 1000);
        assert.equal(base("US-CT", status, agi + 1).exemptions, Math.max(0, full - (step + 1) * 1000));
      }
    }

    const bands = [ctRef.addback, ctRef.recapture].map(table =>
      table.map(row => (row.length === 2 ? [row[0], Number.POSITIVE_INFINITY, row[1]] : row)),
    );
    const cutoffs = new Set(bands.flatMap(table => table.map(([over]) => over)));
    for (const cutoff of cutoffs) {
      for (const agi of [cutoff, cutoff + 1]) {
        const expected = bands.reduce(
          (sum, table) => sum + (rowAmount(table, agi) ?? assert.fail(`Missing CT band $${agi}`)),
          0,
        );
        assert.equal(schedule("US-CT", status, agi).recapture, expected, `$${agi}`);
      }
    }

    const id = `ct-personal-credit-${status}`;
    for (const [over, through, fraction] of ctRef.personalCredit) {
      for (const agi of [over + 1, through]) {
        assert.equal(creditAmount("US-CT", id, { income: agi, stateStatus: status }), Math.round(fraction * 10000));
      }
    }
    const last = ctRef.personalCredit.at(-1)?.[1] ?? assert.fail("Missing last CT credit band");
    assert.equal(creditAmount("US-CT", id, { income: last + 1, stateStatus: status }), 0);
  });

  test(`CT Schedule 3 owner credit across the cap and all phaseout steps, ${status}`, () => {
    const [start, width] = ctRef.property;
    const id = "ct-property-tax-credit";
    for (const bill of [123, 1000]) {
      const capped = Math.min(bill, 300);
      for (let step = 0; step <= 6; step++) {
        const income = start + step * width;
        const before = capped - Math.round((capped * step * 15) / 100);
        const after = step === 6 ? 0 : capped - Math.round((capped * (step + 1) * 15) / 100);
        assert.equal(creditAmount("US-CT", id, { income, stateStatus: status, ownerTax: bill }), before);
        assert.equal(creditAmount("US-CT", id, { income: income + 1, stateStatus: status, ownerTax: bill }), after);
      }
    }
    assert.equal(creditAmount("US-CT", id, { income: start, stateStatus: status, ownerTax: 1000, tax: 20 }), 18);
  });

  test(`ME deduction, exemption and surcharge boundaries, ${status}`, () => {
    const params = program(column("US-ME").incomeTax.base, `me-base-${status}`).params;
    assert.deepEqual(
      [
        amount(params["standard-deduction"]),
        amount(params["deduction-phaseout-over"]),
        amount(params["deduction-phaseout-width"]),
      ],
      meRef.deduction,
    );
    assert.deepEqual(
      [
        amount(params["personal-exemption-per-adult"]) * (status === "married-filing-jointly" ? 2 : 1),
        amount(params["exemption-phaseout-over"]),
        amount(params["exemption-phaseout-width"]),
      ],
      meRef.exemption,
    );
    for (const [key, [full, start, width]] of [
      ["deduction", meRef.deduction],
      ["exemptions", meRef.exemption],
    ] as const) {
      if (status === "married-filing-separately") continue;
      for (const income of [
        start - 1,
        start,
        start + 1,
        start + 1000,
        start + width / 2,
        start + width - 1,
        start + width,
        start + width + 1,
      ]) {
        const fraction = Math.min(10000, Math.max(0, Math.round(((income - start) * 10000) / width)));
        assert.equal(
          base("US-ME", status, income)[key],
          full - Math.round((full * fraction) / 10000),
          `${key} $${income}`,
        );
      }
    }
    for (const excess of [-1, 0, 1, 24, 25, 1000]) {
      assert.equal(
        schedule("US-ME", status, meRef.surcharge + excess).surcharges,
        Math.max(0, Math.round(excess / 50)),
      );
    }
  });

  test(`ME dependent exemption credit, age six and indexed phaseout, ${status}`, () => {
    const start = meRef.dependent;
    for (const [age, full] of [
      [5, 630],
      [6, 315],
    ]) {
      for (const income of [
        start,
        start + 1,
        start + 500,
        start + 501,
        start + (Math.ceil(full / 20) - 1) * 500,
        start + Math.ceil(full / 20) * 500,
      ]) {
        const expected = Math.max(0, full - Math.max(0, Math.ceil((income - start) / 500)) * 20);
        assert.equal(
          creditAmount("US-ME", "me-dependent-credit", { income, stateStatus: status, childAges: [age] }),
          expected,
        );
      }
    }
  });
}

test("CT and ME collector's calculated bracket reference rows match the transcribed published rates to cents", () => {
  for (const [home, reference] of [
    ["US-CT", ct],
    ["US-ME", me],
  ] as const) {
    for (const expected of reference.operativeCases) {
      const rowProgram = program(column(home).incomeTax.schedule, expected.program);
      const status = rowProgram.filingStatuses[0];
      checkSources([expected.source]);
      const [floor, rate, opening] =
        reference.schedules[status].brackets.findLast(([from]) => from <= expected.taxableIncome) ??
        assert.fail("Missing bracket");
      const cents = opening * 100 + Math.round(((expected.taxableIncome - floor) * Math.round(rate * 100)) / 100);
      assert.equal(cents, expected.initialTaxCents, expected.program);
    }
    for (const published of reference.publishedCases) checkSources(published.sources);
  }
});

test("CT refundable EITC adds $250 once and paid leave uses per-worker covered wages", () => {
  assert.equal(
    creditAmount("US-CT", "ct-earned-income", { income: 18000, federalEitc: 4427, childAges: [5, 8] }),
    2021,
  );
  assert.equal(creditAmount("US-CT", "ct-earned-income", { income: 10000, federalEitc: 664 }), 266);
  for (const [wages, premium] of [
    [184499, 922.495],
    [184500, 922.5],
    [184501, 922.5],
    [200000, 922.5],
  ]) {
    near(stateResult(household("US-CT", { wages: [wages] })).tax("ct-paid-leave"), premium, `CT $${wages} PFML`);
  }
});

test("ME published PFML examples, wage cap, childless and child EITC", () => {
  for (const { annualWages, annualPremium } of me.publishedCases) {
    const worker = household("US-ME", { wages: [annualWages] });
    worker.filingUnit.meDisabledVeteran = false;
    near(stateResult(worker).tax("me-pfml"), annualPremium, "ME PFML");
  }
  for (const [income, adultAge, federalEitc, childAges, expected] of [
    [10000, 17, 0, [], 0],
    [10000, 18, 0, [], 332],
    [10000, 40, 664, [], 332],
    [18000, 40, 4427, [8], 1107],
  ] as const) {
    assert.equal(
      creditAmount("US-ME", "me-earned-income", { income, adultAge, federalEitc, childAges: [...childAges] }),
      expected,
    );
  }
});

test("ME age-65 wage returns apply the expanded EITC and both fairness credits", () => {
  const scenario = household("US-ME", { wages: [10000] });
  scenario.filingUnit.adults[0].age = 65;
  scenario.filingUnit.meDisabledVeteran = false;
  const r = stateResult(scenario);
  assert.equal(r.income.stateReturn.bases[0].deduction, 17750);
  assert.equal(r.credit("me-earned-income"), 332);
  assert.equal(r.credit("me-property-fairness"), 1633);
  assert.equal(r.credit("me-sales-fairness-single"), 155);
});

test("ME indexed sales fairness steps and dependent columns, including separate exclusion", () => {
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    const [threshold, width, reduction, awards] = me.schedules[status].sales as [number, number, number, number[]];
    const childCounts = { single: [0, 3], "head-of-household": [0, 1, 2, 3], "married-filing-jointly": [0, 1, 2, 3] }[
      status
    ];
    const id = `me-sales-fairness-${status}`;
    for (const count of childCounts) {
      const column =
        status === "single" ? 0 : Math.min(status === "head-of-household" ? Math.max(0, count - 1) : count, 2);
      const first = awards[column];
      for (const step of [0, 1, Math.ceil(first / reduction) - 1, Math.ceil(first / reduction)]) {
        for (const income of [threshold + step * width, threshold + step * width + 1]) {
          const expected = Math.max(0, first - Math.max(0, Math.ceil((income - threshold) / width)) * reduction);
          assert.equal(
            creditAmount("US-ME", id, { income, stateStatus: status, childAges: Array(count).fill(8) }),
            expected,
            `${id}, ${count} dependents, $${income}`,
          );
        }
      }
    }
  }
  const separated = covered(
    creditLine("US-ME", "me-sales-fairness", { income: 20000, stateStatus: "married-filing-separately" }),
  );
  assert.ok(Object.keys(separated.returnLines).every(line => !line.startsWith("credit:me-sales-fairness")));
});

test("ME property fairness cap, household-size bands, rent equivalent and whole-dollar income cutoffs", () => {
  const id = "me-property-fairness";
  for (const [status, dependents, benefitBase] of [
    ["single", 0, 2600],
    ["head-of-household", 1, 3350],
    ["head-of-household", 2, 4150],
    ["married-filing-jointly", 0, 3350],
    ["married-filing-jointly", 1, 4150],
  ] as const) {
    const stateStatus = status;
    const childAges = Array(dependents).fill(8);
    for (const income of [benefitBase * 25 - 13, benefitBase * 25 - 12, benefitBase * 25, benefitBase * 25 + 1]) {
      assert.equal(
        creditAmount("US-ME", id, { income, stateStatus, childAges, ownerTax: 5000, reliefIncluded: false }),
        Math.max(0, benefitBase - Math.round(income / 25)),
      );
    }
    const capCrossing = (benefitBase - 1500) * 25;
    for (const income of [capCrossing - 13, capCrossing, capCrossing + 13]) {
      assert.equal(
        creditAmount("US-ME", id, { income, stateStatus, childAges, ownerTax: 5000, reliefIncluded: false }),
        Math.min(1500, benefitBase - Math.round(income / 25)),
      );
    }
  }
  const rent = { income: 20000, tenure: "renter", annualRent: 12000 } as const;
  assert.equal(creditAmount("US-ME", id, rent), 1000);
  assert.equal(creditAmount("US-ME", id, { ...rent, rentBasis: "acs-gross-rent-proxy" }), 730);
  assert.equal(creditAmount("US-ME", id, { income: 20000, ownerTax: 500, reliefIncluded: false }), 0);
});

test("NH wage and interest/dividend rates are zero, including the repealed RSA 77 rate", () => {
  checkSources([...nh.topWageRate.sources, nh.repeal.source]);
  assert.equal(nh.repeal.effective, "2025-01-01");
  const zero = program(column("US-NH").incomeTax.schedule, "nh-wages-untaxed");
  assert.equal(amount(zero.params.rate), nh.topWageRate.ratePercent);
  assert.equal(amount(zero.params["interest-and-dividends-rate"]), nh.repeal.ratePercent);
  for (const status of statuses) {
    for (const wages of [0, 1, 2400, 2401, 4800, 4801, 1000000]) {
      assert.equal(schedule("US-NH", status, wages).taxBeforeCredits, 0);
    }
  }
});

test("NH RSA 198:57 property relief band coordinates and missing town inputs at each cutoff", () => {
  const id = "nh-low-moderate-property-relief";
  const p = program(column("US-NH").housingCredits, id);
  checkSources([nh.property.source]);
  assert.equal(amount(p.params["homestead-equalized-value-cap"]), nh.property.valueCap);
  for (const [kind, status] of [
    ["single", "single"],
    ["joint", "married-filing-jointly"],
    ["joint", "head-of-household"],
  ] as const) {
    const bands = nh.property[kind];
    const data = rows(p.params[kind === "single" ? "single-bands" : "joint-head-bands"]);
    assert.deepEqual(
      data.map(r => amount(r.from)),
      [0, ...bands.map(([cutoff]) => cutoff)],
    );
    assert.deepEqual(
      data.map(r => amount(r.rate) / 100),
      [...bands.map(([, rate]) => rate), 0],
    );
    const limit = (bands.at(-1)?.[0] ?? assert.fail("Missing NH property cap")) - 1;
    for (const income of bands.flatMap(([cutoff]) => [cutoff - 2, cutoff - 1, cutoff])) {
      const owner = household("US-NH", {
        status,
        wages: status === "married-filing-jointly" ? [income, 0] : [income],
        tenure: "owner",
        overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false },
      });
      if (income <= limit)
        assert.ok(
          incomplete(owner, forState("US-NH")).some(gap => gap.path === id),
          `${status} $${income}`,
        );
      else assert.equal(stateResult(owner).credit(id), 0);
    }
  }
  const net = household("US-NH", {
    wages: [37000],
    tenure: "owner",
    overrides: {
      annualPropertyBill: 3000,
      propertyReliefAlreadyIncluded: true,
      nhHomesteadRelief: {
        assessedValueAfterExemptions: 220000,
        qualifyingHomesteadPercent: 100,
        equalizationRatio: 0.851,
        stateEducationTaxPerThousand: 1.15,
      },
    },
  });
  const result = stateResult(net);
  assert.equal(result.tax("property"), 3000);
  assert.equal(result.credit(id), 43.06);
  const zero = household("US-NH", { wages: [37000], tenure: "owner", overrides: { annualPropertyBill: 0 } });
  assert.ok(incomplete(zero, forState("US-NH")).some(gap => gap.path === id));
});

type Data = typeof year;
type ResultCheck = (data: Data) => number | null | undefined;

function changeValue(parameter: Parameter | undefined, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function kill(name: string, expected: number, check: ResultCheck, mutate: (data: Data) => void) {
  test(`isolated mutation changes ${name}`, () => {
    near(check(year), expected, name);
    const data = structuredClone(year);
    mutate(data);
    assert.throws(() => near(check(data), expected, name), { name: "AssertionError", message: new RegExp(name) });
  });
}

const ctSchedule = (data: Data) => program(column("US-CT", data).incomeTax.schedule, "ct-tax-single").params;
const meSchedule = (data: Data) => program(column("US-ME", data).incomeTax.schedule, "me-tax-single").params;
const stateCredits = (home: Home, id: string, data: Data) => program(column(home, data).incomeTax.credits, id).params;
const housing = (home: Home, id: string, data: Data) => program(column(home, data).housingCredits, id).params;
const bases = (home: Home, id: string, data: Data) => program(column(home, data).incomeTax.base, id).params;

kill(
  "CT middle bracket",
  335,
  data => schedule("US-CT", "single", 13000, 13000, data).scheduleTax,
  data => changeValue(rows(ctSchedule(data).brackets)[1].rate, 5),
);
kill(
  "CT addback",
  25,
  data => schedule("US-CT", "single", 56501, 56501, data).recapture,
  data => changeValue(ctSchedule(data)["addback-agi-over"], 56501),
);
kill(
  "CT recapture open band",
  3650,
  data => schedule("US-CT", "single", 540001, 540001, data).recapture,
  data => changeValue(ctSchedule(data)["recapture-last-open-amount"], 0),
);
kill(
  "CT personal exemption",
  14000,
  data => base("US-CT", "single", 30001, data).exemptions,
  data => changeValue(bases("US-CT", "ct-base-single", data)["exemption-reduction-per-step"], 500),
);
kill(
  "CT personal credit",
  1000,
  data => creditAmount("US-CT", "ct-personal-credit-single", { income: 60000 }, data),
  data => {
    const band = rows(stateCredits("US-CT", "ct-personal-credit-single", data)["fraction-table"]).find(
      r => amount(r["agi-through"]) === 60000,
    );
    changeValue(band?.rate, 0);
  },
);
kill(
  "CT Schedule 3 reduction",
  255,
  data => creditAmount("US-CT", "ct-property-tax-credit", { income: 49501, ownerTax: 1000 }, data),
  data => changeValue(housing("US-CT", "ct-property-tax-credit", data)["phaseout-per-step"], 10),
);
kill(
  "CT EITC child amount",
  2021,
  data => creditAmount("US-CT", "ct-earned-income", { income: 18000, childAges: [8], federalEitc: 4427 }, data),
  data =>
    changeValue(stateCredits("US-CT", "ct-earned-income", data)["additional-with-one-or-more-qualifying-child"], 0),
);
kill(
  "CT paid leave rate",
  500,
  data => stateResult(household("US-CT", { wages: [100000] }), data).tax("ct-paid-leave"),
  data => changeValue(program(column("US-CT", data).employeePayroll, "ct-paid-leave").params.rate, 0.4),
);

kill(
  "ME 2026 top rate",
  4707,
  data => schedule("US-ME", "single", 73105, 100000, data).scheduleTax,
  data => changeValue(rows(meSchedule(data).brackets)[2].rate, 7),
);
kill(
  "ME surcharge",
  20,
  data => schedule("US-ME", "single", 1001000, 1001000, data).surcharges,
  data => changeValue(meSchedule(data)["surcharge-over-taxable"], 1001000),
);
kill(
  "ME standard deduction phaseout",
  7850,
  data => base("US-ME", "single", 139750, data).deduction,
  data => changeValue(bases("US-ME", "me-base-single", data)["deduction-phaseout-width"], 80000),
);
kill(
  "ME personal exemption phaseout",
  2650,
  data => base("US-ME", "single", 403500, data).exemptions,
  data => changeValue(bases("US-ME", "me-base-single", data)["exemption-phaseout-over"], 343000),
);
kill(
  "ME indexed dependent credit",
  610,
  data => creditAmount("US-ME", "me-dependent-credit", { income: 102351, childAges: [5] }, data),
  data => changeValue(stateCredits("US-ME", "me-dependent-credit", data)["under-six-multiplier"], 1),
);
kill(
  "ME sales fairness first step",
  145,
  data => creditAmount("US-ME", "me-sales-fairness-single", { income: 26051 }, data),
  data => {
    const band = rows(stateCredits("US-ME", "me-sales-fairness-single", data)["income-table"]).find(
      r => amount(r["income-through"]) === 26550,
    );
    assert.ok(Array.isArray(band?.amounts));
    changeValue(band.amounts[0], 155);
  },
);
kill(
  "ME sales fairness dependent columns",
  250,
  data =>
    creditAmount(
      "US-ME",
      "me-sales-fairness-married-filing-jointly",
      { stateStatus: "married-filing-jointly", income: 52100, childAges: [8] },
      data,
    ),
  data =>
    changeValue(
      rows(stateCredits("US-ME", "me-sales-fairness-married-filing-jointly", data)["dependent-columns"])[1].from,
      2,
    ),
);
kill(
  "ME property fairness two-dependent threshold",
  1150,
  data =>
    creditAmount(
      "US-ME",
      "me-property-fairness",
      {
        income: 75000,
        stateStatus: "head-of-household",
        childAges: [8, 9],
        ownerTax: 5000,
      },
      data,
    ),
  data => changeValue(housing("US-ME", "me-property-fairness", data)["head-higher-base-minimum-dependents"], 3),
);
kill(
  "ME property fairness refundable maximum",
  1500,
  data => creditAmount("US-ME", "me-property-fairness", { income: 10000, ownerTax: 5000 }, data),
  data => changeValue(housing("US-ME", "me-property-fairness", data)["maximum-credit-under-65"], 1000),
);
kill(
  "ME PFML cap",
  922.5,
  data => stateResult(household("US-ME", { wages: [200000] }), data).tax("me-pfml"),
  data => changeValue(program(column("US-ME", data).employeePayroll, "me-pfml").params["annual-wage-cap"], 180000),
);

kill(
  "NH repealed I&D rate",
  0,
  data =>
    amount(program(column("US-NH", data).incomeTax.schedule, "nh-wages-untaxed").params["interest-and-dividends-rate"]),
  data =>
    changeValue(
      program(column("US-NH", data).incomeTax.schedule, "nh-wages-untaxed").params["interest-and-dividends-rate"],
      3,
    ),
);
kill(
  "NH property relief income cap",
  37000,
  data => amount(housing("US-NH", "nh-low-moderate-property-relief", data)["single-income-cap"]),
  data => changeValue(housing("US-NH", "nh-low-moderate-property-relief", data)["single-income-cap"], 36999),
);
kill(
  "NH owner property estimate",
  5463.463903997763,
  data =>
    stateResult(household("US-NH", { wages: [100000], tenure: "owner", entries: { homeValue: 400000 } }), data).tax(
      "property",
    ),
  data => changeValue(column("US-NH", data).housing.ownerEffectiveRate, 0.02),
);

test("NH DP-8 published rebate illustrates the missing town inputs", () => {
  const [example] = nh.publishedCases;
  checkSources(example.sources);
  assert.ok(example.jointAgi < nh.property.joint[0][0]);
  const base = Math.min(example.assessment, example.equalizedMaximum);
  assert.equal(Math.round((base * example.educationRatePerThousand) / 10) / 100, example.rebate);
  const owner = household("US-NH", {
    status: "married-filing-jointly",
    tenure: "owner",
    wages: [example.jointAgi, 0],
    overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false },
  });
  assert.ok(incomplete(owner, forState("US-NH")).some(gap => gap.path === "nh-low-moderate-property-relief"));
});

test("ME itemized cap adds federal medical above the floor to the $37,100 nonmedical limit", () => {
  const owner = household("US-ME", {
    wages: [100000],
    tenure: "owner",
    entries: { annualMortgageInterest: 40000, annualUnreimbursedMedical: 10000 },
    overrides: { annualPropertyBill: 5000 },
  });
  const { income } = stateResult(owner);
  const [state] = income.stateReturn.bases;
  assert.deepEqual(income.elections, { federal: "itemized-income-tax", state: "itemized" });
  assert.equal(state.returnLines.medicalDeduction, 2500);
  assert.equal(state.deduction, 39600);
  assert.equal(state.taxableIncome, 55100);
});

test("CT Schedule 3 credits a renter's qualifying motor-vehicle payment", () => {
  const p = housing("US-CT", "ct-property-tax-credit", year);
  assert.equal(amount(p["motor-vehicle-limit-joint"]), 2);
  assert.equal(amount(p["motor-vehicle-limit-other"]), 1);
  const renter = household("US-CT", { wages: [40000], overrides: { ctVehiclePropertyTaxPaid: [300] } });
  // One eligible $300 payment, no phaseout at $40,000, and at least $300 of remaining income tax.
  assert.equal(stateResult(renter).credit("ct-property-tax-credit"), 300);
});
