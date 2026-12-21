import test from "node:test";
import { context, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { topicEstimate } from "../../../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending } from "../../../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../../../src/us/ui/topics/view.ts";

const assert: StateAssertions = stateAssertions("NH");
const relief = "nh-low-moderate-property-relief";
const ctx = context();
const data = {
  ...ctx.data,
  jurisdictions: ctx.data.jurisdictions.filter(j => ["US-NH", "US-NE"].includes(j.jurisdiction)),
};
const propertyRate = 3070737400 / 224819817900;
const fuel = (miles: number) => (miles * 1.609344 * 0.09 * (0.184 + 0.23746)) / 3.785411784;

// Independent filed amounts and DP-8 line 17 in p736.md. No other household income.
const parcels: Record<string, [number, number, number]> = {
  "single-eitc": [13328, -475, 215.62],
  "hoh-eitc-two-children": [16529, -8714.35, 215.62],
  "hoh-child-care": [34529, -4428, 129.37],
  "mfj-eitc-two-children": [20529, -10020.35, 215.62],
};

function price(s: UsScenario) {
  const nh = calculateHousehold(s, data).results.find(r => r.jurisdiction === "US-NH");
  assert.ok(nh);
  assert.equal(nh.tax.status, "complete");
  return nh.tax.netYearlyTax;
}

// Single and joint two-child edits only. Neither case can qualify for DP-8.
// IRS midpoint row, nonitemizer gift deduction, Saver's Credit and combined CTC/ACTC.
function editTotal(edit: string, joint: boolean, owner: boolean) {
  const gross = joint ? 100000 : 60000;
  const wages = gross - (edit === "health-premium" ? 0 : joint ? 7471 : 1672);
  const traditional = edit === "traditional-401k";
  const agi = wages - (traditional ? (joint ? 20000 : 10000) : 0);
  const bill = !owner
    ? 0
    : edit.startsWith("property-bill")
      ? 6000
      : (edit === "home-value" ? 500000 : 487100) * propertyRate;
  const other = edit === "mortgage-interest" ? 15000 : edit === "medical-expenses" ? 15000 - agi * 0.075 : 0;
  const gift = edit === "charitable-gifts" ? (joint ? 2000 : 1000) : 0;
  const taxable = agi - Math.max((joint ? 32200 : 16100) + gift, bill + other);
  const midpoint = Math.floor(taxable / 50) * 50 + 25;
  const first = joint ? 24800 : 12400;
  const federal = Math.round(0.1 * first + 0.12 * (midpoint - first)) - (joint ? 4400 + (traditional ? 400 : 0) : 0);
  const miles = edit === "no-gasoline" ? 0 : edit === "driving-distance" ? 15000 : 11775.391977 * (joint ? 2 : 1);
  const local = gross * (edit === "county-rate" ? 0.01 : edit === "city-rate" ? 0.015 : 0);
  const sales = edit === "sales-rate" ? (joint ? 18613.465359 : 11378.016885) * 0.09 : 0;
  return federal + wages * 0.0765 + bill + fuel(miles) + local + sales;
}

test("NH prices each owner claim once, including the Nebraska-home column and all offered edits", () => {
  const { result, cases } = assert.preview(ctx);
  const { launch, tables } = result;
  const detail = summary(result);
  assert.deepEqual([detail.pass, detail.rawMismatch, detail.otherBlockers], [30, 0, 0]);
  assert.equal(detail.publication, "published");
  let edits = 0;
  let entries = 0;
  for (const sample of cases) {
    const { profile, tenure, filingUnit } = sample.input;
    const id = ["NH", profile, tenure].join("/");
    assert.check(id);
    const sheet = tables.hand.get(id);
    const pe = tables.oracle.get(id);
    const p = launch.profiles.find(x => x.id === profile);
    assert.ok(sheet && pe && p);
    const owner = tenure === "owner";
    const parcel = owner ? parcels[profile] : undefined;
    const senior = profile.includes("-senior-");
    const retired = profile === "single-senior-retired" ? 84.68 : profile === "mfj-senior-retired" ? 28.23 : 0;
    const award = owner ? (parcel?.[2] ?? retired) : 0;
    assert.equal(sheet[relief], award.toFixed(4), id);
    const n = filingUnit.adults.length;
    const home = profileScenario(p, tenure, "US-NH", "US-NH", data.nhDp8Towns);
    const column = profileScenario(p, tenure, "US-NE", "US-NH", data.nhDp8Towns);
    assert.deepEqual(home.nhHomesteadRelief, column.nhHomesteadRelief, id);
    assert.equal(!!home.nhHomesteadRelief, !!parcel, id);
    // NE shares its home value and mileage. Only the two high owners itemize.
    const billChange = owner && !senior ? (279200 - 487100) * propertyRate : 0;
    const marginal = profile.endsWith("-high-itemizing") ? (n === 1 ? 0.32 : 0.24) : 0;
    const change = billChange * (1 - marginal) + fuel((13122.681936 - 11775.391977) * n);
    const expected =
      Number(pe.income_tax) +
      Number(pe.employee_social_security_tax) +
      Number(pe.employee_medicare_tax) +
      Number(pe.additional_medicare_tax) +
      Number(sheet.property) +
      fuel(11775.391977 * n) -
      award;
    assert.ok(assert.atMost(price(column), expected + change, 15), id);
    if (parcel) {
      const [agi, federal] = parcel;
      assert.equal(Number(pe.adjusted_gross_income), agi, id);
      const full = federal + agi * 0.0765 + 487100 * propertyRate + fuel(11775.391977 * n) - award;
      for (const scenario of [home, column]) {
        const destination = scenario.home === "US-NH" ? undefined : "US-NH";
        const signed = full + (destination ? change : 0);
        assert.ok(assert.within(price(scenario), signed, 0.0001), id);
        delete scenario.nhHomesteadRelief;
        const estimate = topicEstimate({ scenario, destination }, data);
        const blank = destination ? estimate.destination : estimate.home;
        assert.equal(blank.status, "available");
        assert.equal(blank.tax.netYearlyTax, null, id);
        for (const share of [100, 10]) {
          applyTopicPending(
            "Home",
            scenario,
            viewSchema.parse({ destination }),
            new Map([
              ["nhDp8Town", "manchester"],
              ["nhDp8Assessment", "487100"],
              ["nhDp8Share", String(share)],
            ]),
            false,
            estimate.federalLimits,
            estimate.meCare,
            estimate.nhDp8,
          );
          const rebate = share === 100 ? award : profile === "hoh-child-care" ? 28.93 : 48.22;
          assert.ok(assert.within(price(scenario), signed + award - rebate, 0.0001), id);
          entries++;
        }
      }
      for (const replacement of ["", "0.0000", (-award).toFixed(4)]) {
        const hand = new Map(tables.hand).set(id, { ...sheet, [relief]: replacement });
        assert.ok(!acceptsRun(scoreCase(sample, { ...tables, hand }, readEvidence("NH"))), id);
      }
    }
    if (!launch.editableInputs.profiles.includes(profile)) continue;
    for (const edit of launch.editableInputs.edits) {
      if (!offered(edit, profile, tenure, "US-NH")) continue;
      const scenario = editedScenario(home, edit);
      assert.ok(!("invalid" in scenario));
      assert.ok(assert.within(price(scenario), editTotal(edit.id, n === 2, owner), 0.0001), `${id}/${edit.id}`);
      edits++;
    }
  }
  assert.equal(edits, 58);
  assert.equal(entries, 16);
});
