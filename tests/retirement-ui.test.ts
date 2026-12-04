// The page's retirement-age inputs: how they reach the engine, which years can take them, and how damaged saved values
// fail. The engine's own calculation is covered by retirement-payroll.test.ts; these tests pin the UI's side of its
// input contract in docs/verification/146-retirement-payroll.md, including each way that contract can throw.
import assert from "node:assert/strict";
import test from "node:test";
import { calculateJob } from "../src/canada/calculation-jobs.ts";
import { listYears, loadCpi, loadYear } from "../src/data/load.ts";
import type { YearData } from "../src/data/schema.ts";
import { historyComparison, scaleHousehold } from "../src/engine/history.ts";
import { blank, compute, type Household, type Person } from "../src/engine/index.ts";
import type { RetirementPayroll } from "../src/engine/payroll.ts";
import { retirementTooltips } from "../src/ui/notes.ts";
import {
  compactRetirements,
  emptyRetirement,
  historyRetirementNote,
  normalizeRetirement,
  normalizeRetirements,
  parseWeight,
  parseYear,
  type Retirement,
  retirementActive,
  retirementCoverage,
  retirementGate,
  retirementHistory,
  retirementResult,
  retirementStatus,
  retirementSummary,
  retirementYears,
  withRetirement,
  yearList,
} from "../src/ui/retirement.ts";

const years = listYears().map(loadYear);
const cpi = loadCpi();
const data = (year: number) => years.find(y => y.year === year) as YearData;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;
const entry = (change: Partial<Retirement> = {}): Retirement => ({
  ...emptyRetirement(),
  birthYear: 1960,
  birthMonth: 6,
  ...change,
});
const household = (people: Person[]): Household => ({
  people,
  active: 0,
  spouse: false,
  adults: people.length,
  kids: 0,
  under6: 0,
  useBpa: true,
  whRate: 0,
  useCredits: true,
  homeValue: 0,
  rent: 0,
  monthlySpending: 2000,
});
const person = blank(100000);
const inputFor = (entries: (Retirement | null)[]) => (y: YearData) =>
  household([withRetirement(person, entries[0] ?? null, y)]);
const history = (entries: (Retirement | null)[], home = "ON", mode: "real" | "nominal" = "nominal") =>
  retirementHistory(years, cpi, entries, inputFor(entries), [home], mode);
const rowYears = (r: { rows: { year: number }[] }) => r.rows.map(row => row.year);

test("absent or incomplete inputs leave the very same person, so the engine stays on its legacy path", () => {
  const legacy = blank(50000);
  for (const y of years)
    for (const value of [null, emptyRetirement(), entry({ birthMonth: null }), entry({ birthYear: null })])
      assert.equal(withRetirement(legacy, value, y), legacy);
  assert.equal(retirementActive(null), false);
  assert.equal(retirementActive(entry()), true);
});

test("a birth date alone sets age and month, never a null or blank field", () => {
  const result = withRetirement(person, entry(), data(2026));
  assert.deepEqual(result, { ...person, age: 66, birthMonth: 6 });
  assert.equal(Object.hasOwn(result, "employeePayroll"), false);
});

test("the age follows the tax year; pension and election dates keep their calendar years", () => {
  const value = entry({
    pensionSince: { year: 2025, month: 1 },
    cppStop: { year: 2025, month: 6 },
    cppRestart: { year: 2027, month: 2 },
    qppStop: { year: 2026, month: 3 },
    weights: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
  });
  for (const year of [2025, 2026]) {
    const result = withRetirement(person, value, data(year));
    assert.equal(result.age, year - 1960);
    assert.deepEqual(result.employeePayroll, {
      retirementPensionSince: { year: 2025, month: 1 },
      cppElection: { stop: { year: 2025, month: 6 }, restart: { year: 2027, month: 2 } },
      qppElection: { stop: { year: 2026, month: 3 } },
      monthlyEarningsWeights: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
    });
  }
  // The contract's example: a valid June 2025 stop at 65, with no restart, is still stopped at 66.
  const on = data(2026).provinces.find(p => p.code === "ON");
  assert.ok(on);
  const once = entry({ pensionSince: { year: 2025, month: 1 }, cppStop: { year: 2025, month: 6 } });
  const stopped = compute(data(2026), on, household([withRetirement(person, once, data(2026))]));
  assert.equal(stopped.me.breakdown.retirementPayroll?.election, "stopped");
});

test("half-entered dates and stray restarts never reach the engine", () => {
  const result = withRetirement(
    person,
    entry({
      pensionSince: { year: 2024, month: null },
      cppStop: { year: null, month: 6 },
      cppRestart: { year: 2026, month: 1 },
      qppRestart: { year: 2026, month: 1 },
    }),
    data(2026),
  );
  assert.equal(Object.hasOwn(result, "employeePayroll"), false);
});

test("a payable-from date joins the QPP stop only when both dates are whole, apart from the receipt date", () => {
  const payable = { year: 2025, month: 6 };
  const stop = { year: 2025, month: 5 };
  const payroll = (change: Partial<Retirement>) => withRetirement(person, entry(change), data(2025)).employeePayroll;
  assert.deepEqual(payroll({ qppStop: stop, qppPayableFrom: payable }), {
    qppElection: { stop, pensionPayableFrom: payable },
  });
  assert.deepEqual(
    payroll({
      pensionSince: { year: 2025, month: 7 },
      cppStop: stop,
      qppStop: stop,
      qppRestart: { year: 2027, month: 1 },
      qppPayableFrom: payable,
    }),
    {
      retirementPensionSince: { year: 2025, month: 7 },
      cppElection: { stop },
      qppElection: { stop, restart: { year: 2027, month: 1 }, pensionPayableFrom: payable },
    },
    "the receipt date stays separate, and the CPP stop never takes the payable date",
  );
  for (const partial of [
    { qppStop: stop, qppPayableFrom: { year: 2025, month: null } },
    { qppStop: stop, qppPayableFrom: { year: null, month: 6 } },
  ])
    assert.deepEqual(payroll(partial), { qppElection: { stop } });
  for (const unstopped of [
    { qppPayableFrom: payable },
    { qppStop: { year: 2025, month: null }, qppPayableFrom: payable },
    { cppStop: stop, qppPayableFrom: payable },
  ])
    assert.equal(payroll(unstopped)?.qppElection, undefined);
});

test("issue #270's example: a May 2025 QPP stop with June entitlement leaves $1,376 of QPP", () => {
  const qc = data(2025).provinces.find(p => p.code === "QC");
  assert.ok(qc);
  // Age 66 at the end of 2025, $60,000 earned evenly. Through May: ($25,000 − $3,500) × 6.4% = $1,376.
  const base = entry({ birthYear: 1959, birthMonth: 1, qppStop: { year: 2025, month: 5 } });
  const qpp = (value: Retirement) => {
    const r = compute(data(2025), qc, household([withRetirement(blank(60000), value, data(2025))]));
    return { election: r.me.breakdown.retirementPayroll?.election, total: r.me.pay.base + r.me.pay.enh };
  };
  assert.deepEqual(qpp({ ...base, qppPayableFrom: { year: 2025, month: 6 } }), { election: "stopped", total: 1376 });
  assert.deepEqual(qpp(base), { election: "ineligible-stop", total: 3616 }, "no pension date: no stop");
  assert.deepEqual(
    qpp({ ...base, pensionSince: { year: 2025, month: 6 } }),
    { election: "ineligible-stop", total: 3616 },
    "a June first payment alone doesn't qualify a May form",
  );
  assert.deepEqual(qpp({ ...base, qppPayableFrom: { year: 2025, month: 7 } }), {
    election: "ineligible-stop",
    total: 3616,
  });
});

test("history rows keep the payable-from date on its calendar month", () => {
  const value = entry({ birthYear: 1959, birthMonth: 1, qppStop: { year: 2025, month: 5 } });
  const rows = (v: Retirement) => {
    const input = (y: YearData) => household([withRetirement(blank(60000), v, y)]);
    return retirementHistory(years, cpi, [v], input, ["QC"], "nominal").rows;
  };
  const without = rows(value);
  const withPayable = rows({ ...value, qppPayableFrom: { year: 2025, month: 6 } });
  const qc = data(2025).provinces.find(p => p.code === "QC");
  assert.ok(qc);
  const expected = compute(
    data(2025),
    qc,
    household([withRetirement(blank(60000), { ...value, qppPayableFrom: { year: 2025, month: 6 } }, data(2025))]),
  );
  const tax = (list: typeof without, year: number) => list.find(row => row.year === year)?.provinces[0].tax;
  assert.equal(tax(withPayable, 2025), expected.total);
  for (const year of [2025, 2026])
    assert.ok((tax(without, year) ?? 0) - (tax(withPayable, year) ?? 0) > 1000, `the stop lowers ${year}'s QPP`);
  assert.equal(tax(withPayable, 2024), tax(without, 2024), "a 2025 stop leaves 2024 alone");
});

test("pay timing that totals zero is left out rather than sent to the engine, which rejects it", () => {
  const value = entry({ weights: Array(12).fill(0) });
  assert.equal(Object.hasOwn(withRetirement(person, value, data(2026)), "employeePayroll"), false);
});

test("coverage comes from the year's data, not a list of years", () => {
  assert.deepEqual(retirementYears(years), [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
  assert.equal(retirementCoverage(null, data(2026)), "inactive");
  assert.equal(retirementCoverage(entry({ birthMonth: null }), data(2019)), "inactive");
  assert.equal(retirementCoverage(entry(), data(2024)), "applied");
  assert.equal(retirementCoverage(entry(), data(2025)), "applied");
  const added = structuredClone(data(2024));
  added.federal.payroll.employeeRetirement = data(2025).federal.payroll.employeeRetirement;
  assert.equal(retirementCoverage(entry(), added), "applied");
  assert.deepEqual(retirementYears([added, data(2025)]), [2024, 2025]);
  const removed = structuredClone(data(2026));
  delete removed.federal.payroll.employeeRetirement;
  assert.equal(retirementCoverage(entry(), removed), "no-data");
});

test("the contribution start boundary follows the data and the stricter plan", () => {
  const start = data(2026).federal.payroll.employeeRetirement?.cpp.params.contributionStartAge ?? 0;
  const atAge = (age: number) => entry({ birthYear: 2026 - age });
  assert.equal(retirementCoverage(atAge(start + 1), data(2026)), "applied");
  assert.equal(retirementCoverage(atAge(start), data(2026)), "young");
  assert.equal(retirementCoverage(atAge(-3), data(2026)), "young");
  const stricter = structuredClone(data(2026));
  const qpp = stricter.federal.payroll.employeeRetirement?.qpp;
  assert.ok(qpp);
  qpp.params.contributionStartAge = start + 1;
  assert.equal(retirementCoverage(atAge(start + 1), stricter), "young");
  assert.equal(withRetirement(person, atAge(start), data(2026)), person);
});

test("no birth year throws in any province of any year, including each boundary year", () => {
  const birthYears = [1900, 1955, 1956, 1960, 2006, 2007, 2008, 2025, 2026, 2030, 2100];
  for (const y of years)
    for (const province of y.provinces)
      for (const birthYear of birthYears) {
        const value = entry({ birthYear, pensionSince: { year: 2024, month: 1 }, qppStop: { year: 2025, month: 6 } });
        assert.doesNotThrow(() => compute(y, province, household([withRetirement(person, value, y)])));
      }
});

test("with no retirement inputs, history is exactly the single engine call it replaced", () => {
  const legacy = historyComparison(years, cpi, household([person]), ["ON"], "real");
  for (const entries of [[], [null], [entry({ birthMonth: null })]]) {
    const { noData, young, noSelfEmploymentData, ...rows } = retirementHistory(
      years,
      cpi,
      entries,
      () => household([person]),
      ["ON"],
      "real",
    );
    assert.deepEqual(rows, legacy);
    assert.deepEqual([noData, young], [[], []]);
    assert.deepEqual(noSelfEmploymentData, []);
  }
});

test("retirement inputs include every configured historical year", () => {
  const result = history([entry()]);
  assert.deepEqual(
    rowYears(result),
    years.map(y => y.year),
  );
  assert.deepEqual(result.noData, []);
  assert.deepEqual(result.young, []);
  assert.equal(historyRetirementNote(result, retirementYears(years)), "");
  const removed = structuredClone(data(2019));
  delete removed.federal.payroll.employeeRetirement;
  const missing = retirementHistory([removed, data(2026)], cpi, [entry()], inputFor([entry()]), ["ON"], "nominal");
  assert.deepEqual(rowYears(missing), [2026]);
  assert.deepEqual(missing.noData, [2019]);
  assert.match(historyRetirementNote(missing, [2026]), /only for 2026, so 2019 are left out/);
  assert.deepEqual(
    rowYears(history([entry()], "ON", "real")),
    years.filter(y => cpi.values[y.year] != null).map(y => y.year),
    "real mode still needs published CPI",
  );
});

test("a row at or below the contribution start age is left out, not thrown: born 2007 is 18 in 2025", () => {
  const result = history([entry({ birthYear: 2007 })]);
  assert.deepEqual(rowYears(result), [2026]);
  assert.deepEqual(result.young, [2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  assert.match(historyRetirementNote(result, [2025, 2026]), /2019–2025 left out/);
  assert.throws(() =>
    historyComparison([data(2025)], cpi, household([{ ...person, age: 18, birthMonth: 6 }]), ["ON"], "nominal"),
  );
});

test("real mode can have no rows at all, and still reports its base year", () => {
  const result = history([entry({ birthYear: 2007 })], "ON", "real");
  assert.deepEqual(result.rows, []);
  assert.equal(result.baseYear, Math.max(...Object.keys(cpi.values).map(Number)));
});

test("either person's coverage decides a history row", () => {
  const entries = [entry(), entry({ birthYear: 2007 })];
  const result = retirementHistory(
    years,
    cpi,
    entries,
    y => household([withRetirement(person, entries[0], y), withRetirement(blank(0), entries[1], y)]),
    ["ON"],
    "nominal",
  );
  assert.deepEqual(rowYears(result), [2026]);
});

test("each history row uses that year's age: born June 1955 contributes until June 2025, then not at all", () => {
  const value = entry({ birthYear: 1955 });
  const result = history([value]);
  const on = data(2025).provinces.find(p => p.code === "ON");
  assert.ok(on);
  for (const row of result.rows) {
    const y = data(row.year);
    const province = y.provinces.find(p => p.code === "ON");
    assert.ok(province);
    const age = row.year - 1955;
    const expected = compute(y, province, household([{ ...person, age, birthMonth: 6 }]));
    assert.equal(row.provinces[0].tax, expected.total);
    assert.equal(
      expected.me.breakdown.retirementPayroll?.contributoryMonths.length,
      row.year < 2025 ? 12 : row.year === 2025 ? 6 : 0,
    );
  }
  // A plausible wrong reading: every row at the selected year's age. 2025 would lose its six contributing months.
  const fixed = compute(data(2025), on, household([{ ...person, age: 71, birthMonth: 6 }]));
  assert.notEqual(result.rows.find(row => row.year === 2025)?.provinces[0].tax, fixed.total);
});

test("the history calculation job preserves the real-dollar retirement tax breakdown", () => {
  const retirement = [entry({ birthYear: 1955 })];
  const selectedYears = [data(2024), data(2025)];
  const input = inputFor(retirement);
  const answer = calculateJob({
    kind: "history",
    years: selectedYears,
    cpi,
    retirement,
    inputs: Object.fromEntries(selectedYears.map(y => [y.year, input(y)])),
    codes: ["ON", "QC"],
    mode: "real",
    selfEmployment: false,
    seniorIncome: false,
    publicPensions: false,
    seniorBenefits: false,
  });
  assert.equal(answer.kind, "history");
  assert.deepEqual(answer.comparison, retirementHistory(selectedYears, cpi, retirement, input, ["ON", "QC"], "real"));
  assert.deepEqual(rowYears(answer.comparison), [2024, 2025]);
  for (const { year, factor, provinces } of answer.comparison.rows) {
    const y = data(year);
    assert.deepEqual(
      provinces.map(p => p.code),
      ["ON", "QC"],
    );
    for (const { code, breakdown } of provinces) {
      const province = y.provinces.find(p => p.code === code);
      assert.ok(province);
      const expected = compute(y, province, scaleHousehold(input(y), factor));
      assert.equal(breakdown.payroll, expected.payroll / factor);
    }
  }
});

test("the selected year says when results don't use what was entered", () => {
  const names = ["you", "your partner"];
  assert.equal(retirementGate([], data(2023), [2025, 2026], names), "");
  assert.equal(retirementGate([null, entry({ birthMonth: null })], data(2023), [2025, 2026], names), "");
  assert.equal(retirementGate([entry()], data(2026), [2025, 2026], names), "");
  const removed = structuredClone(data(2023));
  delete removed.federal.payroll.employeeRetirement;
  assert.equal(retirementGate([entry()], data(2023), retirementYears(years), names), "");
  assert.match(
    retirementGate([entry()], removed, [2025, 2026], names),
    /modelled for 2025 and 2026 only, so these 2023 results use ordinary CPP\/QPP/,
  );
  assert.match(
    retirementGate([entry(), entry({ birthYear: 2008 })], data(2026), [2025, 2026], names),
    /isn't modelled for your partner \(age 18\) in 2026/,
  );
  assert.match(
    retirementGate([entry({ birthYear: 2040 })], data(2026), [2025, 2026], names),
    /modelled for you in 2026/,
  );
});

test("the section's summary and status follow the selected year", () => {
  assert.equal(retirementSummary(null, data(2026)), "not set");
  assert.equal(retirementSummary(entry({ birthYear: null }), data(2026)), "incomplete");
  assert.equal(retirementSummary(entry(), data(2026)), "age 66 in 2026");
  assert.equal(retirementSummary(entry(), data(2023)), "age 63 in 2023");
  assert.equal(retirementStatus(null, data(2026), undefined, "CPP", money), "");
  assert.match(retirementStatus(entry({ birthMonth: null }), data(2026), undefined, "CPP", money), /both the birth/);
  assert.equal(retirementStatus(entry(), data(2023), undefined, "CPP", money), "");
  const removed = structuredClone(data(2023));
  delete removed.federal.payroll.employeeRetirement;
  assert.match(retirementStatus(entry(), removed, undefined, "CPP", money), /2023 has no retirement-age/);
  assert.match(retirementStatus(entry({ birthYear: 2008 }), data(2026), undefined, "CPP", money), /isn't modelled/);
});

test("an election the engine rejected is reported, because it changes nothing", () => {
  const result: RetirementPayroll = {
    program: "cpp-employee-retirement",
    contributoryMonths: [1, 2, 3, 4, 5, 6],
    pensionableEarnings: 25000,
    election: "stopped",
    withheldBase: 0,
    withheldEnhanced: 0,
    overpayment: 0,
  };
  assert.match(retirementResult(result, "CPP", money), /CPP applies to 6 of 12 months, on \$25,000.*is valid/);
  assert.match(retirementResult({ ...result, election: "ineligible-stop" }, "CPP", money), /no effect/);
  assert.match(retirementResult({ ...result, election: "ineligible-restart" }, "CPP", money), /stop stays in force/);
  assert.doesNotMatch(retirementResult({ ...result, election: "none" }, "CPP", money), /;/);
  assert.match(retirementResult({ ...result, overpayment: 112 }, "QPP", money), /\$112 withheld/);
  assert.doesNotMatch(retirementResult(result, "QPP", money), /withheld/);
});

test("saved entries keep only valid values", () => {
  for (const value of [undefined, null, 7, "x", [], {}, { birthYear: "1960", birthMonth: 13, weights: "x", junk: 1 }])
    assert.equal(normalizeRetirement(value), null);
  const kept = normalizeRetirement({
    birthYear: 1960.5,
    birthMonth: 6,
    pensionSince: { year: 2024, month: 0 },
    cppStop: "2025",
    qppStop: { year: Number.POSITIVE_INFINITY, month: 3 },
    qppPayableFrom: { year: 2101, month: 12 },
    weights: [1, 2, 3],
    other: true,
  });
  assert.deepEqual(kept, {
    ...emptyRetirement(),
    birthMonth: 6,
    pensionSince: { year: 2024, month: null },
    qppStop: { year: null, month: 3 },
    qppPayableFrom: { year: null, month: 12 },
  });
  const edges = { qppPayableFrom: { year: 1900, month: 1 }, pensionSince: { year: 2100, month: 12 } };
  assert.deepEqual(normalizeRetirement(edges), { ...emptyRetirement(), ...edges }, "1900–2100, January–December");
  for (const bad of [{ year: 1899, month: 0 }, { year: 2025.5, month: 13 }, "2025-06"])
    assert.equal(normalizeRetirement({ qppPayableFrom: bad }), null, JSON.stringify(bad));
  for (const weights of [Array(11).fill(1), Array(13).fill(1), [...Array(11).fill(1), -1], [...Array(11).fill(1), 1e7]])
    assert.equal(normalizeRetirement({ ...entry(), weights })?.weights, null);
  assert.deepEqual(normalizeRetirement({ ...entry(), weights: Array(12).fill(0) })?.weights, Array(12).fill(0));
});

test("a saved list has at most one entry per person and no trailing empties", () => {
  assert.deepEqual(normalizeRetirements("x", 2), []);
  assert.deepEqual(normalizeRetirements([null, {}], 2), []);
  assert.deepEqual(normalizeRetirements([entry(), entry()], 1), [entry()]);
  assert.deepEqual(normalizeRetirements([null, entry()], 2), [null, entry()]);
});

test("the compact link form restores every entered field", () => {
  const value = [
    null,
    entry({ pensionSince: { year: 2024, month: null }, weights: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0] }),
  ];
  const compact = JSON.parse(JSON.stringify(compactRetirements(value)));
  assert.deepEqual(compact[1].pensionSince, { year: 2024 });
  assert.equal(Object.hasOwn(compact[1], "cppStop"), false);
  assert.deepEqual(normalizeRetirements(compact, 2), value);
});

test("typed years and monthly amounts", () => {
  assert.equal(parseYear("1960"), 1960);
  assert.equal(parseYear(" 2026 "), 2026);
  for (const text of ["", "196", "19600", "1899", "2101", "19a0", "-196"]) assert.equal(parseYear(text), null);
  assert.equal(parseWeight(""), 0);
  assert.equal(parseWeight("2.5"), 2.5);
  assert.equal(parseWeight("$1,200"), 1200);
  for (const text of ["x", "-1", "1e3", "9999999"]) assert.equal(parseWeight(text), null);
});

test("year lists read naturally", () => {
  assert.equal(yearList([2025]), "2025");
  assert.equal(yearList([2025, 2026]), "2025 and 2026");
  assert.equal(yearList([2019, 2020, 2021]), "2019–2021");
  assert.equal(yearList([2019, 2021, 2023]), "2019, 2021 and 2023");
});

test("tooltips quote the data's ages and years", () => {
  const tips = retirementTooltips(years);
  assert.match(tips.retirementAge, /turn 70/);
  assert.match(tips.retirementAge, /year they turn 72/);
  assert.match(tips.retirementAge, /Modelled for 2019, 2020, 2021, 2022, 2023, 2024, 2025 and 2026 only/);
  assert.match(tips.retirementQpp, /December 31 birthday can't use December: enter January/);
  assert.match(tips.retirementCpp, /reached the employer, not the month it takes effect/);
  const changed = structuredClone(years);
  const newest = changed.find(y => y.year === 2026)?.federal.payroll.employeeRetirement;
  assert.ok(newest);
  newest.cpp.params.mandatoryStopAge = 71;
  assert.match(retirementTooltips(changed).retirementAge, /turn 71/);
  assert.throws(
    () =>
      retirementTooltips(
        years.map(y => {
          const copy = structuredClone(y);
          delete copy.federal.payroll.employeeRetirement;
          return copy;
        }),
      ),
    /No year has retirement payroll rules/,
  );
});
