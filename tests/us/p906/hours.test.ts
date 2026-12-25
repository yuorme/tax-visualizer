// Oregon Workers' Benefit Fund entries behind the publication check (#906). Expected totals are worked out by hand in
// docs/verification/2026/us/p736-or.md#worker-hours-check.
import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { PublicationProfilesFile } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { checkJurisdiction, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { oregonHoursFindings } from "../../../src/us/publication/oregon-hours.ts";
import { applyCareDrafts } from "../../../src/us/ui/topics/care.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };

const data = loadYear(2026);
const launch = loadProfiles(2026);
const index = data.jurisdictions.findIndex(j => j.jurisdiction === "US-OR");
const [oklahoma, oregon] = data.jurisdictions.slice(index - 1, index + 1);
const columns = { ...data, jurisdictions: [oklahoma, oregon] };
const line = "or-workers-benefit-fund";
// The hand lines carry four decimals, so eight of them can differ from the engine by 0.0004 together.
const rounding = 0.0005;

function enter(s: UsScenario, hours: readonly string[]) {
  const view = viewSchema.parse(s.home === "US-OR" ? {} : { destination: "US-OR" });
  hours.forEach((entry, i) => {
    const pending = entry === "flat" ? [`orWbfMethod-${i + 1}`, "untracked-flat"] : [`orWbfHours-${i + 1}`, entry];
    applyTopicPending("Household", s, view, new Map([pending as [string, string]]));
  });
}

for (const name of ["single", "mfj-two-children"] as const)
  for (const place of ["home", "column"] as const)
    for (const tenure of ["owner", "renter"] as const)
      test(`Oregon ${place} totals follow each worker's hours: ${name}/${tenure}`, () => {
        const profile = launch.profiles.find(p => p.id === name);
        assert.ok(profile);
        const without = golden.withoutFund[name][place][tenure];
        for (const { hours, fund } of golden.answers[name]) {
          const id = JSON.stringify(hours);
          const s = profileScenario(profile, tenure, place === "home" ? "US-OR" : "US-OK", "US-OR");
          delete s.orWbfHours;
          enter(s, hours);
          const { tax } = calculateHousehold(s, columns).results[1];
          const paid = tax.lines.find(l => l.id === line);
          assert.ok(paid, id);
          assert.equal(paid.status, "estimated", id);
          const blank = hours.flatMap((h, i) => (h === "" ? [`earner ${i + 1}`] : []));
          if (blank.length) {
            assert.ok(paid.assumption?.includes(`Full-time work assumed for ${blank.join(" and ")} (2,080 hours`), id);
            assert.ok(
              paid.evidence.some(e => e.estimated && e.derivation?.includes("52 weeks")),
              id,
            );
          } else assert.equal(paid.assumption, undefined, id);
          assert.equal(tax.eligibleForRanking, true, id);
          assert.equal(tax.knownTaxSubtotal, tax.netYearlyTax, id);
          assert.equal(paid.amount, fund, id);
          assert.ok(
            Math.abs((tax.netYearlyTax ?? Number.NaN) - without - fund) < rounding,
            `${id} ${tax.netYearlyTax}`,
          );
          // The flat method hides the hours field, so only typed hours can be refused.
          if (hours[0] === "flat") continue;
          const answered = structuredClone(s.orWbfHours);
          assert.throws(() => enter(s, ["-1"]), FieldError);
          assert.deepEqual(s.orWbfHours, answered, id);
        }
      });

/** Findings for one profile, after changing the launch file or the Oregon data. */
function findings(
  id: string,
  change: (launch: PublicationProfilesFile, oregonData: typeof oregon) => void = () => {},
  editor?: Parameters<typeof oregonHoursFindings>[5],
) {
  const file = structuredClone(launch);
  file.profiles = file.profiles.filter(p => p.id === id);
  const column = structuredClone(oregon);
  change(file, column);
  const year = { ...data, jurisdictions: data.jurisdictions.map(j => (j === oregon ? column : j)) };
  return oregonHoursFindings(year, file, column, oklahoma, profileScenario, editor);
}
const entries = (file: PublicationProfilesFile) => {
  assert.ok(file.editableInputs.orWbfHours);
  return file.editableInputs.orWbfHours;
};

test("the hours check accepts estimated blanks and explicit entries", () => {
  for (const id of ["single", "mfj-two-children"]) assert.deepEqual(findings(id), []);
  assert.deepEqual(findings("single-senior-retired"), [], "no wages, no question");
});

test("only blanks use the estimated full-time datum, independently of the flat method and saved periods", () => {
  const column = structuredClone(oregon);
  assert.equal(column.employeePayroll.status, "available");
  const program = column.employeePayroll.programs.find(p => p.id === line);
  const hours = program?.params["full-time-annual-hours"];
  assert.ok(hours && typeof hours === "object" && "value" in hours);
  assert.equal(hours.value, 2080);
  assert.equal(hours.evidence.estimated, true);
  assert.deepEqual(hours.evidence.sources, ["p4-w-or-wbf-detail"]);
  // Stress the distinction between a full-time estimate and an explicit reporting method.
  hours.value = 1040;
  const profile = launch.profiles.find(p => p.id === "mfj-two-children");
  assert.ok(profile);
  const s = profileScenario(profile, "owner", "US-OR");
  const fund = (entries: UsScenario["orWbfHours"]) => {
    const saved = restoreUsScenario({ ...s, orWbfHours: entries });
    const { tax } = calculateHousehold(saved, { ...data, jurisdictions: [column] }).results[0];
    assert.equal(tax.status, "complete");
    return tax.lines.find(l => l.id === line)?.amount;
  };
  assert.equal(fund({}), 18.72);
  assert.equal(fund({ "adult-1": "untracked-flat" }), 28.08);
  assert.equal(fund({ "adult-2": 0 }), 9.36);
  assert.equal(fund({ "adult-1": Array(52).fill(8) }), 13);
  assert.equal(fund({ "adult-2": Array(52).fill(72) }), 43.16);
});

test("the hours check fails on a wrong charge, a wrong rate, a lost entry and a missing expectation", () => {
  const broken = (change: Parameters<typeof findings>[1], id = "mfj-two-children") =>
    findings(id, change).filter(f => f.check === "editable-inputs");
  // One cent on one entry is caught for each worker, tenure and view, typed fresh, over another answer or beside one.
  const cent = broken(file => {
    entries(file).annual[1].usd = 10.81;
  });
  assert.equal(cent.length, 32);
  for (const how of ["at", "changed to"])
    assert.equal(
      cent.filter(f => new RegExp(`^adult-[12] ${how} 1200 hours must add \\$29\\.53`).test(f.reason)).length,
      8,
    );
  assert.deepEqual(new Set(cent.map(f => f.view)), new Set(["home", "column:US-OK"]));
  // The full 1.8 cents instead of the employee's half.
  const rate = broken((_, column) => {
    assert.equal(column.employeePayroll.status, "available");
    const program = column.employeePayroll.programs.find(p => p.id === line);
    const hourly = program?.params["employee-hourly-amount"];
    assert.ok(hourly && typeof hourly === "object" && "value" in hourly);
    hourly.value = 0.018;
  }, "single");
  assert.ok(rate.some(f => f.reason.startsWith("Weekly flat reporting must add $18.72")));
  // Text the field takes as hours cannot be listed as rejected.
  const accepted = broken(file => entries(file).rejected.push("40"), "single");
  assert.ok(accepted.length && accepted.every(f => f.reason === 'adult-1 accepts "40" as hours (#906).'));
  const missing = broken(file => {
    delete file.editableInputs.orWbfHours;
  }, "single");
  assert.equal(missing.length, 4);
});

test("the hours check fails on capped, exchanged, ignored and missing answers", () => {
  const real = { applyTopicPending, fieldsFor };
  type Apply = typeof applyTopicPending;
  // Rewrite what the page saves for one typed answer.
  const typing =
    (change: (pending: Map<string, string>, s: UsScenario) => void): Apply =>
    (topic, s, view, pending, ...rest) => {
      const typed = new Map(pending);
      change(typed, s);
      applyTopicPending(topic, s, view, typed, ...rest);
    };
  const failures = (id: string, editor: Partial<typeof real>) =>
    findings(id, undefined, { ...real, ...editor }).filter(f => f.check === "editable-inputs");
  for (const id of ["single", "mfj-two-children"]) assert.deepEqual(failures(id, {}), []);

  const capped = typing(pending => {
    for (const [key, text] of pending) if (Number(text) > 2080) pending.set(key, "2080");
  });
  const over = failures("single", { applyTopicPending: capped });
  // $36.00 for 4,000 hours, against $18.72 at the cap.
  assert.ok(over.some(f => f.reason === "adult-1 at 4000 hours must add $36.00 to the Oregon total (#906)."));

  // Both totals stay right when the couple's answers trade places, so only the saved IDs show it.
  const exchanged: Apply = (topic, s, view, pending, ...rest) => {
    applyTopicPending(topic, s, view, pending, ...rest);
    const { "adult-1": first, "adult-2": second } = s.orWbfHours ?? {};
    if (typeof first === "number" && typeof second === "number") s.orWbfHours = { "adult-1": second, "adult-2": first };
  };
  assert.ok(failures("mfj-two-children", { applyTopicPending: exchanged }).some(f => /is saved as/.test(f.reason)));

  const ignored = typing((pending, s) => {
    for (const [key, text] of pending) {
      const saved = s.orWbfHours?.[`adult-${key.at(-1)}`];
      if (key.startsWith("orWbfHours-") && text && typeof saved === "number") pending.delete(key);
    }
  });
  const kept = failures("single", { applyTopicPending: ignored });
  assert.ok(kept.some(f => f.reason === "adult-1 changed to 0 hours must add $0.00 to the Oregon total (#906)."));

  for (const id of ["single", "mfj-two-children"]) {
    const noFlat = failures(id, {
      fieldsFor: (...args) =>
        fieldsFor(...args).map(f => (f.id.startsWith("orWbfMethod-") ? { ...f, choices: [] } : f)),
    });
    assert.equal(noFlat.length, 4);
    assert.ok(noFlat.every(f => f.reason.includes('does not offer "untracked-flat" in orWbfMethod-1')));
  }
});

/** A launch household typed into the page from its starting scenario, with no state question answered. */
function openPage(profile: (typeof launch)["profiles"][number], tenure: UsScenario["tenure"]) {
  const s = changeHome(defaultUsScenario(), "US-OR");
  const view = viewSchema.parse({});
  const set = (topic: Topic, answers: Record<string, string | number | undefined>) =>
    applyTopicPending(
      topic,
      s,
      view,
      new Map(Object.entries(answers).flatMap(([id, v]) => (v === undefined ? [] : [[id, String(v)]]))),
    );
  const { filingStatus, adults, dependents, dependentCare } = profile.filingUnit;
  s.filingUnit.filingStatus = filingStatus;
  // The wage form's own fields.
  s.filingUnit.adults = adults.map(({ id, age, eligibleSsn, grossAnnualWages }) => ({
    id,
    age,
    eligibleSsn,
    grossAnnualWages,
  }));
  s.filingUnit.dependents = dependents.map(({ dcChildCare: _dc, ...child }) => child);
  set("Home", {
    tenure,
    annualMortgageInterest: tenure === "owner" ? profile.ownerHousehold?.annualMortgageInterest : undefined,
  });
  set("Household", { annualCharitableGifts: profile.household.annualCharitableGifts });
  if (dependentCare)
    applyCareDrafts(
      s.filingUnit,
      dependentCare.persons.map(c => ({
        personId: c.personId,
        ageAtCare: String(c.ageAtCare),
        netExpenses: String(c.netExpenses),
        incapableOfSelfCare: false,
      })),
    );
  for (const [i, a] of adults.entries()) {
    const n = i + 1;
    set("Household", { [`premium-${n}`]: a.annualHealthPremium });
    set("Retirement", { [`annualQualifyingPension-${n}`]: a.annualQualifyingPension });
    const b = a.socialSecurityBenefits;
    if (b)
      set("Retirement", {
        [`socialSecurityGross-${n}`]: b.gross,
        [`socialSecurityTaxable-${n}`]: b.taxable,
        [`socialSecurityNontaxable-${n}`]: b.gross - b.taxable,
      });
  }
  const tax = () => calculateHousehold(restoreUsScenario(s), { ...data, jurisdictions: [oregon] }).results[0].tax;
  return { s, set, tax };
}

test("23 of 26 wage returns open complete, entering full-time hours preserves other gaps and all complete once answered", () => {
  const totals = { opened: 0, hours: 0, answered: 0 };
  let wageReturns = 0;
  for (const profile of launch.profiles)
    for (const tenure of profile.tenures) {
      const { s, set, tax } = openPage(profile, tenure);
      const id = `${profile.id}/${tenure}`;
      const wages = s.filingUnit.adults.some(a => a.grossAnnualWages > 0);
      const add = (key: keyof typeof totals) => {
        if (wages && tax().netYearlyTax !== null) totals[key]++;
      };
      wageReturns += Number(wages);
      assert.equal(s.seniorResidence, undefined);
      const opened = tax();
      if (!wages) assert.equal(opened.netYearlyTax, null, id);
      const expected = !profile.id.includes("senior") || (profile.id === "mfj-senior-working" && tenure === "renter");
      assert.equal(opened.eligibleForRanking, expected, id);
      add("opened");
      for (const [i, a] of s.filingUnit.adults.entries())
        if (a.grossAnnualWages) set("Household", { [`orWbfHours-${i + 1}`]: 2080 });
      const entered = tax();
      assert.equal(opened.netYearlyTax, entered.netYearlyTax, id);
      assert.equal(opened.knownTaxSubtotal, entered.knownTaxSubtotal, id);
      assert.deepEqual("gaps" in opened && opened.gaps, "gaps" in entered && entered.gaps, id);
      add("hours");
      for (const [i, a] of s.filingUnit.adults.entries()) {
        set("Household", { [`orSevereDisability-${i + 1}`]: "false" });
        if (a.annualQualifyingPension) set("Retirement", { [`orPension-${i + 1}`]: "ordinary" });
      }
      // The launch file's assumed senior assessment is $150,000 at 12 mills.
      if (tenure === "owner" && profile.id.includes("senior")) set("Home", { annualPropertyBill: 1800 });
      add("answered");
      const launched = calculateHousehold(profileScenario(profile, tenure, "US-OR"), {
        ...data,
        jurisdictions: [oregon],
      }).results[0].tax.netYearlyTax;
      assert.ok(Math.abs((tax().netYearlyTax ?? Number.NaN) - (launched ?? Number.NaN)) < 1e-6, id);
    }
  assert.equal(wageReturns, 26);
  assert.deepEqual(totals, { opened: 23, hours: 23, answered: 26 });
});

test("the default preserves the personal disability question and clearing zero restores only the hours", () => {
  const { s, set, tax } = openPage(launch.profiles[0], "owner");
  const known = tax();
  assert.equal(known.status, "complete");
  assert.equal(known.eligibleForRanking, true);
  const state = known.lines.find(l => l.id === "state-income");
  assert.ok(state?.status === "estimated" && state.assumption?.includes("Oregon severe disability"));
  const beforeIncome = (r: ReturnType<typeof tax>) =>
    Math.round(r.lines.reduce((sum, l) => sum + (l.category === "income" ? 0 : (l.amount ?? 0)), 0));
  assert.equal(beforeIncome(known), 9192);
  assert.equal(Math.round(known.netYearlyTax), 17755);
  set("Household", { "orWbfHours-1": 0 });
  assert.equal(beforeIncome(tax()), 9173);
  set("Household", { "orWbfHours-1": "" });
  assert.equal(s.orWbfHours, undefined);
  assert.deepEqual(tax(), known);
  set("Household", { "orSevereDisability-1": "false" });
  assert.equal(Math.round(tax().netYearlyTax ?? NaN), 17755);
});

test("Oregon alone rejects a missing hours check in the publication file", () => {
  const file = { ...launch, profiles: launch.profiles.filter(p => ["single", "mfj-two-children"].includes(p.id)) };
  file.editableInputs = { ...file.editableInputs };
  delete file.editableInputs.orWbfHours;
  const paths = (code: "US-OR" | "US-OK") =>
    checkJurisdiction(data, file, code).findings.filter(f => f.path === "orWbfHours").length;
  assert.equal(paths("US-OR"), 8);
  assert.equal(paths("US-OK"), 0);
});
