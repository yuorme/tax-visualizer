import test from "node:test";
import { context, preview, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, type Row, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("CT");

const ctx = context();
type State = "CT" | "WI";
const homes = {
  CT: {
    neighbour: "US-CO",
    value: 423900,
    otherValue: 567600,
    ratio: 7449597500 / 550296230700,
    rate: 6.35,
    otherRate: 7.89,
    gasoline: 0.4609,
    miles: 10820.753592,
  },
  WI: {
    neighbour: "US-WA",
    value: 316500,
    otherValue: 605600,
    ratio: 7411078800 / 647179027200,
    rate: 5.72,
    otherRate: 9.51,
    gasoline: 0.329,
    miles: 13715.103546,
  },
} as const;

// Wisconsin Form 1, high joint. First price the payment without an income
// tax deduction, then allocate Schedule I again with that uncapped payment.
function jointItemizer(bill: number) {
  const interest = bill ? 36000 : 0;
  const gifts = 30000;
  const basic = Math.round((450000 - 7471 - 4 * 700) * 0.053 - 804.69);
  const net = (credit: number) => basic - credit - 300 - 480;
  function schedule1(paid: number) {
    const total = gifts + interest + Math.round(bill) + paid;
    const reduction = Math.round(Math.min(0.8 * total, 0.03 * (442529 - 408750)));
    const kept = Math.floor((10000 * (total - reduction)) / total);
    return Math.round((Math.round((interest * kept) / 10000) + Math.round((gifts * kept) / 10000)) / 20);
  }
  const payment = net(schedule1(0));
  const credit = schedule1(payment);
  return { payment, credit, net: net(credit) };
}

// Only single and joint wage earners without care are editable. The six
// Wisconsin deduction and tax pairs are from the tables on pp. 35-43.
function editorTotal(s: UsScenario, state: State) {
  const h = homes[state];
  const { adults } = s.filingUnit;
  const joint = adults.length === 2;
  const owner = s.tenure === "owner";
  const gross = joint ? 100000 : 60000;
  const after = adults[0].healthPremiumTreatment === "after-tax";
  const trad = adults[0].traditional401kAnnual ?? 0;
  const wages = gross - (after ? 0 : joint ? 7471 : 1672);
  const agi = wages - adults.length * trad;
  const hh = s.household;
  const o = s.homeOverrides;
  const bill = owner ? (o?.annualPropertyBill ?? (hh.homeValue ?? h.value) * h.ratio) : 0;
  const local = (gross * ((o?.countyEffectivePercentOfGross ?? 0) + (o?.cityEffectivePercentOfGross ?? 0))) / 100;
  const gifts = hh.annualCharitableGifts ?? 0;
  const interest = hh.annualMortgageInterest ?? 0;
  const medical = Math.max(0, (hh.annualUnreimbursedMedical ?? 0) - 0.075 * agi);
  const leave = state === "CT" ? 0.005 * wages : 0;
  let net: number;
  let proxy: number;
  if (state === "CT") {
    const initial = joint
      ? 400 + (agi - 20000) * 0.045
      : agi <= 50000
        ? 200 + (agi - 10000) * 0.045
        : 2025 + (agi - 50000) * 0.055;
    const basic = Math.round(initial);
    const personal = Math.round(basic * (agi === 100000 ? 0.02 : 0.1));
    const steps = Math.max(0, Math.ceil((agi - (joint ? 70500 : 49500)) / 10000));
    net = basic - personal - (owner ? 300 - 45 * steps : 0);
    proxy = joint ? (after ? 1091 : trad ? 950 : 1036) : after ? 742 : trad ? 647 : 698;
  } else {
    const income = agi - (after ? adults.length * 3000 : 0);
    const table: Record<number, number[]> = {
      48328: [10584, 1494],
      57000: [9504, 1921],
      58328: [9384, 1987],
      72529: [17195, 2131],
      92529: [13239, 3247],
      94000: [12943, 3343],
    };
    const [standard, basic] = table[income];
    const itemized = Math.round(0.05 * Math.max(0, interest + gifts + Math.round(medical) - standard));
    net = basic - itemized - 300 - (joint ? 480 : 0);
    proxy = ((joint ? (after ? 1056 : trad ? 917 : 1002) : after ? 653 : trad ? 568 : 613) * 5.72) / 5;
  }
  const sales = ((hh.annualTaxableSpending ?? (proxy * 100) / h.rate) * (o?.combinedSalesPercent ?? h.rate)) / 100;
  const gallons =
    ((hh.annualMiles ?? h.miles * adults.length) * 1.609344 * (hh.litresPer100Km ?? 9)) / 100 / 3.785411784;
  const standard = joint ? 32200 : 16100;
  const itemized = interest + medical + Math.max(0, gifts - 0.005 * agi) + bill + Math.max(sales, net + leave + local);
  const taxable = agi - Math.max(standard + Math.min(gifts, joint ? 2000 : 1000), itemized);
  const midpoint = Math.floor(taxable / 50) * 50 + 25;
  const first = joint ? 24800 : 12400;
  assert.ok(midpoint > first && midpoint <= (joint ? 100800 : 50400));
  const federal = Math.round(first / 10 + (midpoint - first) * 0.12) - (joint ? 4400 : 0) - (joint && trad ? 400 : 0);
  return federal + net + wages * 0.0765 + leave + sales + local + bill + gallons * (0.184 + h.gasoline);
}

function columnChange(state: State, profile: string, sheet: Row) {
  const h = homes[state];
  const other = ctx.base.hand.get([h.neighbour.slice(3), profile, sheet.tenure].join("/"));
  assert.ok(other);
  const spending = (Number(other.sales) * h.rate) / h.otherRate - Number(sheet.sales);
  const fuel = ((Number(other.federal_gasoline) - Number(sheet.federal_gasoline)) * (0.184 + h.gasoline)) / 0.184;
  const bill = sheet.tenure === "owner" && !profile.includes("-senior-") ? (h.otherValue - h.value) * h.ratio : 0;
  let income = 0;
  if (bill && profile.endsWith("-high-itemizing")) {
    const joint = profile.startsWith("mfj");
    income = -bill * (joint ? 0.24 : 0.32);
    if (joint && state === "WI") {
      const a = jointItemizer(h.value * h.ratio);
      const b = jointItemizer(h.otherValue * h.ratio);
      income += b.net - a.net - 0.24 * (b.payment - a.payment);
    }
  }
  return spending + fuel + bill + income;
}

function wisconsinCredits(profile: string, bill: number) {
  // Schedule H lines 12c-14, both tenures reach the $1,460 cap.
  const homestead: Record<string, number> = {
    "single-eitc": 804,
    "hoh-eitc-two-children": 644,
    "mfj-eitc-two-children": 364,
  };
  const eitc: Record<string, number> = {
    "hoh-one-child": 26,
    "hoh-eitc-two-children": 727,
    "hoh-child-care": 109,
    "mfj-eitc-two-children": 805,
  };
  const school: Record<string, number> = {
    "single-senior-retired": 180,
    "mfj-senior-retired": 86,
    "single-senior-working-pension": 0,
  };
  const high = profile === "mfj-high-itemizing";
  const care = profile.endsWith("-child-care");
  return {
    "wi-homestead": homestead[profile] ?? 0,
    "wi-eitc": eitc[profile] ?? 0,
    "wi-blind-worker-transport": 0,
    "wi-dependent-care": care ? (profile.startsWith("mfj") ? 3883 : 671) : 0,
    "wi-school-property-credit": care || homestead[profile] ? 0 : (school[profile] ?? 300),
    "wi-married-couple-credit": high || ["mfj-no-children", "mfj-two-children"].includes(profile) ? 480 : 0,
    "wi-itemized-credit": high
      ? jointItemizer(bill).credit
      : profile === "single-high-itemizing"
        ? bill
          ? 2250
          : 1000
        : 0,
  };
}

for (const state of ["CT", "WI"] as const) {
  const home = `US-${state}` as const;
  const column = ctx.data.jurisdictions.find(c => c.jurisdiction === home);
  const neighbour = ctx.data.jurisdictions.find(c => c.jurisdiction === homes[state].neighbour);
  assert.ok(column && neighbour);
  test(`${state} signed totals on each offered edit and gaps on legacy gross bills`, () => {
    let count = 0;
    let legacy = 0;
    for (const profile of ctx.launch.profiles.filter(p => ctx.launch.editableInputs.profiles.includes(p.id))) {
      for (const tenure of profile.tenures) {
        for (const edit of ctx.launch.editableInputs.edits) {
          const savedGross = state === "WI" && tenure === "owner" && edit.id === "property-bill-before-relief";
          if (!offered(edit, profile.id, tenure, home) && !savedGross) continue;
          const id = [home, profile.id, tenure, edit.id].join("/");
          const scenario = editedScenario(profileScenario(profile, tenure, home), edit);
          assert.ok(!("invalid" in scenario), id);
          const { tax, incomeTax }: HouseholdJurisdictionResult = calculateHousehold(scenario, {
            ...ctx.data,
            jurisdictions: [column],
          }).results[0];
          count++;
          if (savedGross) {
            assert.equal(offered(edit, profile.id, tenure, home), false);
            legacy++;
            assert.equal(tax.status, "incomplete", id);
            assert.equal(tax.lines.find(l => l.id === "property")?.status, "missing");
            assert.ok(
              incomeTax.status === "incomplete" &&
                incomeTax.gaps.some(g => g.path === "annualPropertyBill" && g.reason.includes("#794")),
              id,
            );
            continue;
          }
          assert.equal(tax.status, "complete", id);
          const expected = editorTotal(scenario, state);
          assert.ok(assert.within(tax.netYearlyTax, expected, 0.01), `${id} ${tax.netYearlyTax} vs ${expected}`);
        }
      }
    }
    assert.equal(count, 58);
    assert.equal(legacy, state === "WI" ? 2 : 0);
  });

  test(`${state} raw discrepancies, cash claims, credits and both publication views`, t => {
    const result = preview(state, ctx);
    const detail = summary(result);
    const { exceptions, ...counts } = detail;
    t.diagnostic(JSON.stringify(counts));
    assert.equal(exceptions.length, detail.rawMismatch);
    assert.equal(detail.pass, 30);
    assert.equal(detail.rawMismatch, state === "CT" ? 4 : 2);
    assert.equal(detail.otherBlockers, 0);
    assert.equal(result.status.status, "published");
    const evidence = readEvidence(state);
    for (const sample of assert.cases(new Set([state]), result.launch, ctx.data)) {
      const { profile, tenure, county, incomeTaxPayment } = sample.input;
      assert.equal(county, null);
      const id = [state, profile, tenure].join("/");
      assert.check(id);
      const { tax, incomeTax } = sample.result;
      assert.equal(tax.status, "complete", id);
      assert.equal(incomeTax.status, "complete", id);
      const sheet = result.tables.hand.get(id);
      assert.ok(sheet);
      const checks: Record<string, number> =
        state === "WI"
          ? wisconsinCredits(profile, Number(sheet.property))
          : {
              "ct-earned-income": Number(sheet["ct-earned-income"]),
              "ct-property-tax-credit": Number(sheet["ct-property-tax-credit"]),
              [`ct-personal-credit-${sample.input.filingUnit.filingStatus}`]: Number(sheet["ct-personal"]),
              "ct-senior-disabled-renter": Number(sheet["review-ct-grant"]),
            };
      const { refundableCredits, nonrefundableCredits } = incomeTax.value.stateTaxes[0];
      for (const [program, expected] of Object.entries(checks)) {
        const amount = [...refundableCredits, ...nonrefundableCredits].find(c => c.programId === program)?.amount;
        // Schedule SB line 16 forfeits all credits. Schedule 2 is joint only.
        if (
          state === "WI" &&
          (profile === "single-senior-working-pension" ||
            (program === "wi-married-couple-credit" && !profile.startsWith("mfj")))
        ) {
          assert.equal(amount, undefined, id);
        } else assert.equal(amount, expected, `${id}/${program}`);
      }
      if (state === "CT")
        assert.equal(tax.lines.find(l => l.id === "ct-paid-leave")?.amount, Number(sheet["ct-paid-leave"]), id);
      if (state === "WI" && profile === "mfj-high-itemizing") {
        const itemizer = jointItemizer(Number(sheet.property));
        assert.equal(incomeTaxPayment, itemizer.payment);
        assert.equal(Number(sheet["review-wi-net"]), itemizer.net, id);
      }
      const p = result.launch.profiles.find(p => p.id === profile);
      assert.ok(p);
      const s = profileScenario(p, tenure, neighbour.jurisdiction, home);
      const other: HouseholdJurisdictionResult["tax"] = calculateHousehold(s, {
        ...ctx.data,
        jurisdictions: [neighbour, column],
      }).results[1].tax;
      assert.equal(other.status, "complete", id);
      const shift: number = other.netYearlyTax - tax.netYearlyTax - columnChange(state, profile, sheet);
      assert.ok(assert.within(shift, 0, 0.01), `${id} movement off by ${shift}`);
      const run = scoreCase(sample, result.tables, evidence);
      assert.ok(acceptsRun(run) && run.comparable && run.handDelta !== undefined, id);
      assert.ok(assert.atMost(run.comparable.delta + run.handDelta + shift, 0, 15), id);
      // The signed total can hide a missing zero or two offsetting charges (#915).
      const rescore = (changes: Row) => {
        const hand = new Map(result.tables.hand).set(id, { ...sheet, ...changes });
        return acceptsRun(scoreCase(sample, { ...result.tables, hand }, evidence));
      };
      for (const field of ["sales", "property", "federal_gasoline", "state_gasoline", "county-income", "city-income"]) {
        assert.ok(sheet[field]?.trim(), `${id}/${field}`);
        const line: HouseholdJurisdictionResult["tax"]["lines"][number] | undefined = tax.lines.find(
          l => l.id === field.replace("_", "-"),
        );
        assert.ok(line, `${id}/${field}`);
        const amount: number | undefined = line.status === "inapplicable" ? 0 : line.amount;
        assert.ok(amount !== undefined && assert.within(amount, Number(sheet[field]), 0.01), `${id}/${field}`);
      }
      const plus = { property: String(Number(sheet.property) + 14) };
      const minus = { state_gasoline: String(Number(sheet.state_gasoline) - 14) };
      for (const changes of [plus, minus, { ...plus, ...minus }])
        assert.ok(!rescore(changes), `${id} accepted ${JSON.stringify(changes)}`);
      const zeros: string[] = [];
      for (const field of new Set(evidence.coverage.flatMap(c => c.fields))) {
        // Only the two reviewed joint returns carry a replacement net tax.
        if (field === "review-wi-net" && profile !== "mfj-high-itemizing") continue;
        assert.ok(sheet[field]?.trim() && Number.isFinite(Number(sheet[field])), `${id}/${field}`);
        // Neither state substitutes a county, so the scorer has no second return for the default cells.
        if (Number(sheet[field]) === 0 && !field.startsWith("default-")) zeros.push(field);
      }
      // The scorer never reads this WI cell, so a wrong amount would otherwise pass.
      if (state === "WI") assert.equal(Number(sheet["default-local-refund"]), 0, `${id}/default-local-refund`);
      assert.ok(zeros.includes("county-income") && zeros.includes("city-income"), id);
      for (const field of zeros) assert.ok(!rescore({ [field]: "" }), `${id} accepted a blank ${field}`);
      const finding = evidence.findings.find(f => f.id === id);
      const raw = scoreCase(sample, result.tables, { ...evidence, findings: [] });
      assert.equal(acceptsRun(raw), !finding, id);
      assert.equal(run.delta, raw.delta, id);
      if (!finding) continue;
      for (const mutation of [
        { "county-income": "" },
        { [finding.replacement]: String(-Number(sheet[finding.replacement])) },
      ]) {
        const hand = new Map(result.tables.hand).set(id, { ...sheet, ...mutation });
        assert.equal(acceptsRun(scoreCase(sample, { ...result.tables, hand }, evidence)), false, id);
      }
    }
  });
}
