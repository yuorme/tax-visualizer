import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, input } from "../p6c-sc/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const year = productionYear(2026);
const pa = "US-PA";
const joint = "married-filing-jointly";

interface RenterCase {
  ages: number[];
  widow: boolean;
  disabled: boolean | null;
  days?: number;
  paid?: number;
  monthlyRent?: number;
  months?: number;
  income?: number;
  totals?: number[]; // Pennsylvania at home, then from Florida
  landlord?: boolean;
  spouse?: number;
  rebate?: number;
  gap?: string;
}

interface OwnerCase {
  ages: number[];
  widow: boolean;
  disabled: boolean | null;
  bill: number;
  days?: number;
  paid?: number;
  city?: boolean;
  spouse?: number;
  rebate?: number;
  gap?: string;
}

for (const home of [pa, "US-FL"] as const) {
  const destination = home === pa ? "US-FL" : pa;
  const view = viewSchema.parse({ destination });
  for (const tenure of ["renter", "owner"] as const) {
    const renter = tenure === "renter";
    const payment = renter ? "qualifyingRentPaid" : "qualifyingPropertyTaxPaid";
    const cases: (RenterCase | OwnerCase)[] = renter ? golden.renters : golden.owners;
    for (const row of cases) {
      test(`PA-1000 Schedule B from ${home}, ${tenure} ${JSON.stringify(row)}`, () => {
        const s = changeHome(defaultUsScenario(), home);
        s.filingUnit.filingStatus = row.ages.length === 2 ? joint : "single";
        const income = "income" in row && row.income !== undefined ? row.income : 16000;
        s.filingUnit.adults = row.ages.map((age, i) => ({
          id: `adult-${i + 1}`,
          grossAnnualWages: income / row.ages.length,
          eligibleSsn: true,
          age,
        }));
        s.filingUnit.dependents = [];

        function edit(values: Record<string, string>) {
          const fields = fieldsFor("Home", s, view);
          for (const id of Object.keys(values))
            assert.ok(
              fields.some(f => f.id === id && f.set),
              id,
            );
          applyTopicPending("Home", s, view, new Map(Object.entries(values)));
        }

        edit({ tenure });
        if (renter) {
          const r = row as RenterCase;
          edit({
            monthlyQualifyingRent: String(r.monthlyRent ?? 800),
            ...(r.months !== undefined && { qualifyingRentMonths: String(r.months) }),
            widowedDuringYear: String(r.widow),
            permanentlyDisabledUnableToWork: r.disabled?.toString() ?? "",
            householdIncomeLine13: String(income),
            landlordPaidTaxOrPilt: String(r.landlord ?? true),
          });
        } else {
          const o = row as OwnerCase;
          edit({
            annualPropertyBill: String(o.bill),
            [home === pa ? "flComparisonPropertyBill" : "paComparisonPropertyBill"]: String(o.bill),
            widowedDuringYear: String(o.widow),
            permanentlyDisabledUnableToWork: o.disabled?.toString() ?? "",
            householdIncomeLine13: String(income),
            supplementalCityResident: String(o.city ?? false),
          });
        }

        if (row.spouse !== undefined) s.pa1000 = { ...s.pa1000, coResidentSpouseAge: row.spouse };
        if (row.days !== undefined) s.pa1000 = { ...s.pa1000, widowedDays: row.days };

        function estimate(paidValue: string) {
          edit({ [payment]: paidValue });
          const scenario = row.spouse !== undefined ? restoreUsScenario(s) : parseScenario(s);
          const e = topicEstimate({ scenario, destination }, year);
          assert.equal(e.home.status, "available");
          assert.equal(e.destination.status, "available");
          return home === pa ? [e.home.tax, e.destination.tax] : [e.destination.tax, e.home.tax];
        }

        const [base, other] = estimate("0");
        assert.equal(base.status, "complete");
        assert.equal(other.status, "complete");

        const entry = row.paid !== undefined ? String(row.paid) : "";
        for (let order = 0; order < row.ages.length; order++) {
          const [tax, unchanged] = estimate(entry);
          assert.equal(unchanged.netYearlyTax, other.netYearlyTax);
          if (row.gap) {
            assert.equal(tax.status, "incomplete");
            assert.equal(tax.netYearlyTax, null);
            assert.equal(tax.eligibleForRanking, false);
            assert.ok(
              tax.gaps.some(g => g.reason.includes(`pa1000.${row.gap}`)),
              JSON.stringify(tax.gaps),
            );
            if (row.gap === "qualifyingRentPaid" || row.gap === "qualifyingPropertyTaxPaid") {
              assert.ok(
                tax.gaps.some(
                  g =>
                    g.reason.includes(
                      renter ? "PA-1000 eligible rent, line 16 (USD)" : "PA-1000 eligible tax, line 14 (USD)",
                    ) &&
                    g.reason.includes(
                      `full year's ${renter ? "rent" : "property tax"} if you were still widowed at year end`,
                    ) &&
                    g.reason.includes(
                      "If you remarried this year (Schedule B), divide the days you were widowed this year by 365 " +
                        "and round to two decimal places. Multiply the year's eligible " +
                        `${renter ? "rent" : "property tax"} by that fraction and enter the result ` +
                        "rounded to the nearest cent (half a cent rounds up).",
                    ) &&
                    !/enter (?:the )?(?:number of )?days|or days widowed/i.test(g.reason),
                ),
                JSON.stringify(tax.gaps),
              );
            }
          } else {
            assert.equal(tax.status, "complete", JSON.stringify(tax.status === "incomplete" ? tax.gaps : null));
            if ("totals" in row && row.totals)
              assert.equal(Number(tax.netYearlyTax.toFixed(2)), row.totals[home === pa ? 0 : 1]);
            assert.equal(Number((base.netYearlyTax - tax.netYearlyTax).toFixed(2)), row.rebate);
          }
          s.filingUnit.adults.reverse();
        }
      });
    }
  }
}

for (const tenure of ["renter", "owner"] as const) {
  test(`PA-1000 ${tenure} following the Schedule B prompt matches saved days`, () => {
    const s = changeHome(defaultUsScenario(), pa);
    const destination = "US-FL";
    const view = viewSchema.parse({ destination });
    s.filingUnit.filingStatus = joint;
    s.filingUnit.adults = [53, 61].map((age, i) => ({
      id: `adult-${i + 1}`,
      age,
      eligibleSsn: true,
      grossAnnualWages: 9100,
    }));
    s.filingUnit.dependents = [];
    const renter = tenure === "renter";
    const payment = renter ? "qualifyingRentPaid" : "qualifyingPropertyTaxPaid";
    const facts = {
      widowedDuringYear: true,
      permanentlyDisabledUnableToWork: false,
      householdIncomeLine13: 18200,
      ...(renter ? { landlordPaidTaxOrPilt: true } : { supplementalCityResident: false }),
    };
    s.tenure = tenure;
    function total() {
      const { home } = topicEstimate({ scenario: parseScenario(s), destination }, year);
      assert.equal(home.status, "available");
      assert.equal(home.tax.status, "complete");
      return home.tax.netYearlyTax;
    }

    // 42/365 is as close to a half percentage point as any whole day gets.
    for (const days of [1, 2, 41, 42]) {
      const monthlyRent = days === 2 ? 1460.05 : 1460;
      const annual = renter ? monthlyRent * 12 : days === 2 ? 23725.5 : 23725;
      if (renter) s.household.monthlyQualifyingRent = monthlyRent;
      else s.homeOverrides = { home: pa, year: s.year, annualPropertyBill: annual };
      s.pa1000 = { ...facts, widowedDays: days };
      const expected = total();

      const hundredths = Math.round((days / 365) * 100);
      const cents = Math.round((Math.round(annual * 100) * hundredths) / 100);
      s.pa1000 = { ...facts };
      applyTopicPending("Home", s, view, new Map([[payment, (cents / 100).toFixed(2)]]));
      assert.equal(s.pa1000?.[payment], cents / 100);
      assert.equal(total(), expected, `${days} days`);
    }
  });
}

test("Filed PA-1000 Schedule B handles married-filing-separately and validates days in claim year", () => {
  const mfs = input(
    {
      id: "pa1000-mfs",
      jurisdiction: pa,
      status: "single",
      adultAges: [56],
      wages: [16000],
      income: 16000,
      programs: ["pa-property-tax-rent-rebate-v2"],
      tax: 0,
      expected: {},
      net: 0,
      tenure: "renter",
    },
    year,
  );
  mfs.base.filingStatus = "married-filing-separately";
  mfs.quantities.rentBasis = "actual-qualifying-rent";
  mfs.jurisdictionInputs.annualQualifyingRent = {
    status: "available",
    value: 9600,
    unit: "USD/year",
    origin: "User-entered",
    estimated: false,
  };
  mfs.jurisdictionInputs.pa1000 = {
    householdIncomeLine13: 16000,
    widowedDuringYear: true,
    permanentlyDisabledUnableToWork: false,
    landlordPaidTaxOrPilt: true,
  };
  const unknown = calculateStateCredits(mfs);
  assert.equal(unknown.status, "incomplete");
  assert.equal(unknown.gaps[0].path, "pa1000.qualifyingRentPaid");

  mfs.jurisdictionInputs.pa1000.widowedDays = 36;
  assert.equal(complete(calculateStateCredits(mfs)).returnLines["credit:pa-property-tax-rent-rebate:applied"], 192);

  mfs.jurisdictionInputs.pa1000.widowedDays = 365;
  assert.equal(complete(calculateStateCredits(mfs)).returnLines["credit:pa-property-tax-rent-rebate:applied"], 770);

  // A proxy leaves the actual bill unknown. One day rounds to 0% regardless of the bill.
  mfs.quantities.rentBasis = "acs-gross-rent-proxy";
  delete mfs.jurisdictionInputs.pa1000.widowedDays;
  const missingBill = calculateStateCredits(mfs);
  assert.equal(missingBill.status, "incomplete");
  assert.match(JSON.stringify(missingBill.gaps), /still widowed at year end/);
  mfs.jurisdictionInputs.pa1000.widowedDays = 1;
  assert.equal(complete(calculateStateCredits(mfs)).returnLines["credit:pa-property-tax-rent-rebate:applied"], 0);
  mfs.jurisdictionInputs.pa1000.widowedDays = 2;
  assert.equal(calculateStateCredits(mfs).status, "incomplete");
  mfs.quantities.rentBasis = "actual-qualifying-rent";

  mfs.jurisdictionInputs.pa1000.widowedDays = 366;
  const invalid = calculateStateCredits(mfs);
  assert.equal(invalid.status, "incomplete");
  assert.equal(invalid.gaps[0].path, "pa1000.widowedDays");

  // Schema rejects widowedDays > 365 for non-leap year 2026.
  const bad = changeHome(defaultUsScenario(), pa);
  bad.pa1000 = { widowedDuringYear: true, widowedDays: 366 };
  assert.throws(() => parseScenario(bad), /days widowed/i);
});

test("PA-1000 Schedule B uses actual Dec 31 age even with January 1 birthday", () => {
  const stage = input(
    {
      id: "pa1000-jan1",
      jurisdiction: pa,
      status: joint,
      adultAges: [64, 50],
      wages: [8000, 8000],
      income: 16000,
      programs: ["pa-property-tax-rent-rebate-v2"],
      tax: 0,
      expected: {},
      net: 0,
      tenure: "renter",
    },
    year,
  );
  for (const adult of stage.filingUnit.adults) adult.januaryFirstBirthday = true;
  stage.quantities.rentBasis = "actual-qualifying-rent";
  stage.jurisdictionInputs.annualQualifyingRent = {
    status: "available",
    value: 9600,
    unit: "USD/year",
    origin: "User-entered",
    estimated: false,
  };
  stage.jurisdictionInputs.pa1000 = {
    householdIncomeLine13: 16000,
    widowedDuringYear: true,
    widowedDays: 36,
    permanentlyDisabledUnableToWork: false,
    landlordPaidTaxOrPilt: true,
  };
  for (let order = 0; order < 2; order++) {
    assert.equal(complete(calculateStateCredits(stage)).returnLines["credit:pa-property-tax-rent-rebate:applied"], 192);
    stage.filingUnit.adults.reverse();
  }
});

test("PA-1000 Schedule B exact-cent materiality and half-cent Line 4 rounding", () => {
  for (const row of golden.precision) {
    const renter = row.tenure === "renter";
    const stage = input(
      {
        id: "pa1000-precision",
        jurisdiction: pa,
        status: joint,
        adultAges: row.ages,
        wages: [8000, 8000],
        income: 16000,
        programs: ["pa-property-tax-rent-rebate-v2"],
        tax: 0,
        expected: {},
        net: 0,
        tenure: row.tenure as "owner" | "renter",
      },
      year,
    );
    const entry = {
      status: "available" as const,
      value: row.bill,
      unit: "USD/year" as const,
      origin: "User-entered" as const,
      estimated: false as const,
    };
    if (renter) {
      stage.quantities.rentBasis = "actual-qualifying-rent";
      stage.jurisdictionInputs.annualQualifyingRent = entry;
    } else {
      stage.jurisdictionInputs.annualOwnerTax = entry;
    }
    stage.jurisdictionInputs.pa1000 = {
      householdIncomeLine13: 16000,
      widowedDuringYear: true,
      ...(row.days !== undefined && { widowedDays: row.days }),
      ...(row.disabled !== null && { permanentlyDisabledUnableToWork: row.disabled }),
      ...(renter ? { landlordPaidTaxOrPilt: true } : { supplementalCityResident: false }),
    };
    for (let order = 0; order < 2; order++) {
      const result = calculateStateCredits(stage);
      if (row.gap) {
        assert.equal(result.status, "incomplete", JSON.stringify(row));
        assert.equal(result.gaps[0].path, `pa1000.${row.gap}`);
      } else {
        assert.equal(
          complete(result).returnLines["credit:pa-property-tax-rent-rebate:applied"],
          row.rebate,
          JSON.stringify(row),
        );
      }
      stage.filingUnit.adults.reverse();
    }
  }
});
