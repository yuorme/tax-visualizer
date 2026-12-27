// Invariant (property-style) tests: rules that must hold for every year in data/years/, every province and
// territory, and any household. Golden tests freeze today's numbers; these check the shape of the results, so they
// catch whole classes of engine and data mistakes (a sign error, a credit that can go negative, a phase-out that
// runs the wrong way) in years and households no golden scenario covers.
//
// Households come from a seeded generator, so a failure is reproducible: every message names the year, the
// province and the household as JSON, which can be passed straight to household() or compute().
import assert from "node:assert/strict";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";
import { listYears, loadYear } from "../src/data/load.ts";
import {
  blank,
  compute,
  type Household,
  household,
  type Person,
  type Province,
  payrollOf,
  type YearData,
} from "../src/engine/index.ts";

const YEARS = listYears().map(loadYear);
const EPS = 1e-6; // floating-point slack, in dollars

// ---- Seeded household generator -------------------------------------------------------------------------------

type Rng = () => number;

/** mulberry32: a small seeded PRNG, so every run draws the same households. */
function rng(seed: number): Rng {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
/** A dollar amount: zero with probability `zero`, otherwise log-uniform between $500 and `max`. */
const amount = (r: Rng, max: number, zero = 0.2) => (r() < zero ? 0 : Math.round(500 * (max / 500) ** r()));

function randomPerson(r: Rng, ro: Rng): Person {
  const ord = amount(r, 500_000, 0.1);
  const inv = r() < 0.3;
  return {
    ord,
    cg: inv ? (r() < 0.15 ? -amount(r, 50_000, 0) : amount(r, 200_000, 0.4)) : 0,
    ed: inv ? amount(r, 150_000, 0.5) : 0,
    nd: inv ? amount(r, 100_000, 0.6) : 0,
    fd: inv ? amount(r, 50_000, 0.6) : 0,
    ded: r() < 0.25 ? Math.round(r() * 0.18 * ord) : 0,
    // Drawn from a generator of its own (ro), so adding other income left every other draw as it was
    oth: ro() < 0.3 ? amount(ro, 200_000, 0) : 0,
  };
}
/** The generator for other income that goes with the main generator seeded with `seed`. */
const otherRng = (seed: number) => rng(seed + 1_000_003);

interface Shape {
  two?: boolean; // two people with income (otherwise one)
  spouse?: boolean; // the two are spouses (otherwise drawn)
  kids?: boolean; // at least one child (otherwise drawn)
}

function randomHousehold(r: Rng, ro: Rng, shape: Shape = {}): Household {
  const two = shape.two ?? r() < 0.45;
  const people = two ? [randomPerson(r, ro), randomPerson(r, ro)] : [randomPerson(r, ro)];
  const kids = shape.kids === undefined ? (r() < 0.5 ? 0 : int(r, 1, 6)) : shape.kids ? int(r, 1, 6) : 0;
  const owner = r() < 0.4;
  return {
    people,
    active: two ? int(r, 0, 1) : 0,
    spouse: shape.spouse ?? (two ? r() < 0.8 : r() < 0.5),
    adults: two ? int(r, 2, 4) : r() < 0.75 ? 1 : int(r, 2, 4),
    kids,
    under6: int(r, 0, kids),
    useBpa: r() < 0.9,
    whRate: pick(r, [0, 0.15, 0.3]),
    useCredits: r() < 0.85,
    homeValue: owner ? amount(r, 2_500_000, 0) : 0,
    rent: owner ? 0 : pick(r, [0, 700, 1500, 3000]),
    monthlySpending: int(r, 0, 100) * 100,
  };
}

/** Run `check` for every year × province × `n` households drawn from `seed`. The same households go to every
 *  province, so a difference between provinces is the province's rules, not the draw. */
function forAll(seed: number, n: number, shape: Shape, check: (y: YearData, p: Province, hh: Household) => void) {
  const r = rng(seed),
    ro = otherRng(seed);
  const households = Array.from({ length: n }, () => randomHousehold(r, ro, shape)).flatMap(hh => {
    const base = { ...hh, people: hh.people.map(x => ({ ...x, oth: 0 })) };
    // One check covers both versions only when the entire household matches, including which fields are present.
    return isDeepStrictEqual(base, hh) ? [base] : [base, hh];
  });
  for (const y of YEARS) for (const p of y.provinces) for (const hh of households) check(y, p, hh);
}

test("forAll checks equal pairs once and keeps the base first when other income differs", () => {
  // Seed 3 gives only the second person in the second draw any other income.
  const r = rng(3),
    ro = otherRng(3);
  const first = randomHousehold(r, ro, { two: true });
  const second = randomHousehold(r, ro, { two: true });
  assert.ok((second.people[1].oth ?? 0) > 0);
  const base = { ...second, people: [second.people[0], { ...second.people[1], oth: 0 }] };

  const households: Household[] = [];
  forAll(3, 2, { two: true }, (y, p, hh) => {
    if (y === YEARS[0] && p === y.provinces[0]) households.push(hh);
  });
  assert.deepEqual(households, [first, base, second]);
});

const where = (y: YearData, p: Province, hh: Household) => `${y.year} ${p.code}, household ${JSON.stringify(hh)}`;

// ---- What the engine returns, grouped -------------------------------------------------------------------------

type H = ReturnType<typeof household>;
const incomeTax = (h: H) => h.fed + h.prov + h.wh;

/** Every benefit and refundable credit line, keyed by program: "canada-child-benefit", the province's child
 *  benefit program, the federal "groceries-benefit" and "canada-workers-benefit", and each provincial credit's
 *  program id. A line the engine drops (under 50 cents) is absent; read it as 0. */
function benefitLines(p: Province, h: H): Map<string, number> {
  const lines = new Map<string, number>([["canada-child-benefit", h.ccb]]);
  if (p.childBenefit) lines.set(p.childBenefit.program, h.provBen);
  for (const [name, value] of h.credits) lines.set(creditProgram(p, name), value);
  return lines;
}
function creditProgram(p: Province, name: string): string {
  for (const cr of p.credits ?? [])
    if (name === (cr.name ?? cr.program) || ("nameRenter" in cr && name === cr.nameRenter)) return cr.program;
  for (const cr of p.carbon?.rebates ?? []) if (name === (cr.name ?? p.carbon?.name ?? cr.program)) return cr.program;
  for (const cr of p.propertyRelief ?? []) if (name === (cr.name ?? cr.program)) return cr.program;
  if (name === "Canada Workers Benefit") return "canada-workers-benefit";
  return "groceries-benefit"; // the federal sales tax credit, whose name changes with the year's data
}
const lineOf = (lines: Map<string, number>, key: string) => lines.get(key) ?? 0;
const keysOf = (...maps: Map<string, number>[]) => new Set(maps.flatMap(m => [...m.keys()]));
/** A qualified Halifax low-bill award credits nothing until both sources agree. Crossing a band can resolve that
 *  uncertainty at a SMALLER award: the known subtotal rises, but neither source's entitlement rose. Keep this narrow
 *  and check both preceding alternatives; do not call it an income phase-in or exempt a rising exact award. */
function resolvesQualifiedAward(a: H, b: H, key: string) {
  if (key !== "halifax-low-income-property-exemption") return false;
  const before = a.breakdown.propertyRelief?.lines.find(l => l.program === key);
  const after = b.breakdown.propertyRelief?.lines.find(l => l.program === key);
  return (
    before?.status === "incomplete" &&
    before.eligible.tableAward != null &&
    before.eligible.orderAward != null &&
    before.eligible.tableAward !== before.eligible.orderAward &&
    after?.status === "modelled" &&
    after.entitled !== null &&
    after.entitled <= Math.min(before.eligible.tableAward, before.eligible.orderAward)
  );
}

/** Program ids of the benefit lines a year can produce in province p. */
function programsIn(p: Province): Set<string> {
  const ids = ["canada-child-benefit", "groceries-benefit", "canada-workers-benefit"];
  if (p.childBenefit) ids.push(p.childBenefit.program);
  for (const cr of p.credits ?? []) ids.push(cr.program);
  for (const cr of p.carbon?.rebates ?? []) ids.push(cr.program);
  for (const cr of p.propertyRelief ?? []) ids.push(cr.program);
  return new Set(ids);
}

// ---- Employment income sweeps ---------------------------------------------------------------------------------

const SWEEP_STEP = 500;
const SWEEP_MAX = 250_000;

/** The other earner's income in the two-person sweep bases, in turn: none, low, middle and high, so the active
 *  person's income crosses theirs and the spouse amount, claimant and family income all come into play. */
const OTHER_EARNER = [0, 30_000, 70_000, 150_000];

/** Base households for the income sweeps: the shapes that matter for phase-ins and clawbacks (a single person,
 *  a single parent, a couple with or without children), with every other input drawn at random. Investment
 *  income is dropped so the sweep isolates employment income. */
function sweepBases(seed: number): Household[] {
  const r = rng(seed),
    ro = otherRng(seed);
  let pairs = 0;
  const shapes: Shape[] = [
    { two: false, kids: false },
    { two: false, kids: true },
    { two: false, kids: true },
    { two: true, spouse: true, kids: false },
    { two: true, spouse: true, kids: true },
    { two: true, spouse: true, kids: true },
    { two: true, spouse: false, kids: true },
  ];
  return shapes.flatMap(shape =>
    [0, 1].map(() => {
      const hh = randomHousehold(r, ro, shape);
      hh.people = hh.people.map(x => ({ ...blank(x.ord), ded: x.ded }));
      hh.useCredits = true; // the credits are what the sweeps examine
      if (!shape.two) hh.adults = 1;
      if (shape.two) hh.people[1 - hh.active].ord = OTHER_EARNER[pairs++ % OTHER_EARNER.length];
      return hh;
    }),
  );
}

const BASES = sweepBases(1);

/** One step of a sweep: the household before and after the active person's raise, and both results. */
interface Step {
  y: YearData;
  p: Province;
  from: Household;
  to: Household;
  a: H;
  b: H;
}
const describe = (s: Step) => `${where(s.y, s.p, s.from)} → active person's income ${s.to.people[s.to.active].ord}`;

/** What one sweep of every province found for a year. */
interface Findings {
  taxFell: string[]; // income tax fell as income rose
  grossFell: string[]; // income tax plus payroll fell
  rising: Map<string, Map<string, string>>; // province → benefit program seen rising with income → an example
  cliffs: Map<string, Set<string>>; // province → cliff programs seen cutting disposable income
  stacked: Step[]; // disposable income fell with no cliff: clawbacks stacked past 100%
}

/** Walk the active person's employment income from 0 to SWEEP_MAX in SWEEP_STEP steps, for every base household
 *  in every province, and note each step where a result moves the wrong way. One walk serves several tests. */
function sweepYear(y: YearData): Findings {
  const out: Findings = { taxFell: [], grossFell: [], rising: new Map(), cliffs: new Map(), stacked: [] };
  for (const p of y.provinces) {
    const rising = new Map<string, string>(),
      cliffs = new Set<string>();
    out.rising.set(p.code, rising);
    out.cliffs.set(p.code, cliffs);
    for (const base of BASES) {
      let from: Household | null = null,
        a: H | null = null;
      for (let ord = 0; ord <= SWEEP_MAX; ord += SWEEP_STEP) {
        const to = {
          ...base,
          people: base.people.map((x, i) => (i === base.active ? { ...x, ord, ded: Math.min(x.ded, ord) } : x)),
        };
        const b = household(y, p, to);
        if (from && a) {
          const s: Step = { y, p, from, to, a, b };
          if (incomeTax(b) < incomeTax(a) - EPS) out.taxFell.push(describe(s));
          if (b.total < a.total - EPS) out.grossFell.push(describe(s));
          const la = benefitLines(p, a),
            lb = benefitLines(p, b);
          let cliff = "";
          for (const key of keysOf(la, lb)) {
            const d = lineOf(la, key) - lineOf(lb, key);
            if (d < -EPS && !rising.has(key) && !resolvesQualifiedAward(a, b, key)) rising.set(key, describe(s));
            if (d > EPS && CLIFFS.has(key)) cliff = key; // a step benefit only falls at a step
          }
          // Disposable income (cash less net tax) fell: the extra income cost more than it paid
          if (b.cash - b.netTotal < a.cash - a.netTotal - EPS) {
            if (cliff) cliffs.add(cliff);
            else out.stacked.push(s);
          }
        }
        from = to;
        a = b;
      }
    }
  }
  return out;
}

const findings = new Map<number, Findings>();
function findingsFor(y: YearData): Findings {
  const f = findings.get(y.year) ?? sweepYear(y);
  findings.set(y.year, f);
  return f;
}

/** Benefits that grow with earned income over part of their range (a phase-in), so net tax after benefits falls
 *  there as income rises. Every other benefit only stays level or shrinks as income rises. */
const PHASE_IN = new Set([
  "groceries-benefit", // the single supplement phases in above a floor
  "canada-workers-benefit",
  "quebec-work-premium",
  "alberta-child-family-benefit", // the working component
  "alberta-child-family-benefit-by-child", // same statutory working phase-in
  "alberta-child-benefit-and-employment", // the separate historical employment credit phases in
  "nb-child-tax-benefit", // the working income supplement
  "nl-income-supplement", // the extra amount above a floor
  "pei-sales-tax-credit", // the supplement above a floor
]);

/** Benefits that end in a step rather than a taper, so one more dollar of income can cost a family hundreds. */
const CLIFFS = new Set([
  "nova-scotia-child-benefit",
  "nova-scotia-child-benefit-by-child",
  "income-band-per-child",
  "halifax-low-income-property-exemption", // Table T's five income bands reduce the exemption in steps
]);

/** A known place where a raise lowers disposable income without a cliff, pinned to a province, a household shape
 *  and a range of net income (and to a year, for an exception tied to one year's data). */
interface Stacked {
  code: string;
  year?: number;
  why: string;
  applies: (s: Step) => boolean;
}
const singleParent = (hh: Household, minKids: number) =>
  hh.people.length === 1 && hh.adults === 1 && hh.kids >= minKids;
/** The step's family net income lies within [lo, hi]. */
const netWithin = (s: Step, lo: number, hi: number) => s.a.famNet >= lo && s.b.famNet <= hi;
/** The step's net income overlaps one of the Ontario Health Premium's steepest bands, as the year's data sets them. */
function inSteepestOhpBand(s: Step): boolean {
  const bands = s.p.payroll?.healthPremium ?? [];
  const top = Math.max(0, ...bands.map(([, , rate]) => rate));
  return bands.some(
    ([from, base, rate, cap]) => rate === top && s.a.famNet < from + (cap - base) / rate && s.b.famNet > from,
  );
}

/** Independently check the declared MSP schedule before reconciling its household premium. */
function checkedMsp(p: Province, hh: Household, r: H): number {
  const q = p.householdPremium?.params;
  if (!q) return 0;
  const nets = r.breakdown.incomeBases.federal;
  const couple = hh.spouse && nets.length === 2;
  const kids = r.childcare.childCounts?.kids ?? hh.kids;
  const adjusted = couple
    ? [
        Math.max(
          0,
          nets[0] +
            nets[1] -
            q.spouseDeduction -
            kids * q.childDeduction +
            r.childcare.claims.reduce((a, b) => a + b, 0) * q.childcareAddbackRate,
        ),
      ]
    : nets.map((net, i) =>
        Math.max(0, net - (i === 0 ? kids * q.childDeduction : 0) + r.childcare.claims[i] * q.childcareAddbackRate),
      );
  const expected = adjusted.map(net => {
    const band = q.bands.find(([limit]) => net <= limit);
    assert.ok(band, "MSP needs an unlimited final band");
    const adults = couple ? 2 : 1;
    return { adjusted: net, perAdult: band[1], adults, total: band[1] * adults };
  });
  assert.deepStrictEqual(r.breakdown.householdPremium?.families, expected);
  const total = expected.reduce((sum, f) => sum + f.total, 0);
  assert.equal(r.breakdown.householdPremium?.total, total);
  return total;
}

/** The ordinary generated Halifax owner has no GIS election. Check both published floors independently before
 *  reconciling this all-resident award with #74's first-person benefit calculation. */
function checkedHalifax(y: YearData, p: Province, hh: Household, r: H): number {
  const id = "halifax-low-income-property-exemption";
  const rule = p.propertyRelief?.find(c => c.program === id);
  if (!rule || !hh.useCredits) return 0;
  const line = r.breakdown.propertyRelief?.lines.find(l => l.program === id);
  assert.ok(line);
  assert.equal(hh.propertyTaxBills, undefined, "this independent check covers generated reference-city bills");
  assert.equal(hh.propertyRates, undefined);
  assert.ok(hh.people.every(x => x.age === undefined && !x.gis && !x.allowance));
  const q = rule.params;
  const income = hh.people.reduce(
    (sum, x) =>
      sum +
      Math.max(
        0,
        x.ord +
          (x.oth ?? 0) +
          Math.max(0, x.cg) * y.federal.investment.capitalGainsInclusion +
          x.ed * y.federal.investment.grossUp.eligible +
          x.nd * y.federal.investment.grossUp.nonEligible +
          x.fd,
      ),
    0,
  );
  if (hh.homeValue > 0 && hh.adults > r.list.length) {
    assert.equal(line.status, "incomplete");
    assert.equal(line.remaining, null);
    return 0;
  }
  const band = q.current.bands.find(b => income <= b.through);
  const levy = hh.homeValue * p.propertyTax.rate;
  const taxBand = q.current.taxBands.find(b => levy <= b.through);
  let expected = 0;
  if (hh.homeValue > 0 && band && taxBand && (q.assessmentLimit === null || hh.homeValue <= q.assessmentLimit)) {
    const award = (floor: number) =>
      Math.round(Math.min(taxBand.maximum * band.share, Math.max(0, levy - floor)) * 100) / 100;
    const guide = award(band.tableFloor),
      order = award(band.orderFloor);
    if (guide !== order) {
      assert.equal(line.status, "incomplete");
      assert.deepEqual([line.eligible.tableAward, line.eligible.orderAward, line.remaining], [guide, order, null]);
      return 0;
    }
    expected = order;
  }
  assert.equal(line.status, "modelled");
  assert.equal(line.remaining, expected);
  assert.equal(line.entitled, expected);
  return expected;
}

/** Known sourced clawback overlaps or premium steps. Every entry must still be seen. */
const STACKED: Stacked[] = [
  {
    code: "BC",
    year: 2019,
    why:
      "the statutory MSP upper-inclusive income bands can raise the household premium in a step; " +
      "admit only an upward band crossing whose verified premium fully explains the disposable-income decline",
    applies: s => {
      if (s.p.householdPremium?.program !== "bc-msp-premiums") return false;
      const a = checkedMsp(s.p, s.from, s.a),
        b = checkedMsp(s.p, s.to, s.b);
      const before = s.a.breakdown.householdPremium?.families ?? [];
      const after = s.b.breakdown.householdPremium?.families ?? [];
      const crossed = before.some((f, i) =>
        s.p.householdPremium?.params.bands.some(([limit]) => f.adjusted <= limit && after[i]?.adjusted > limit),
      );
      return crossed && b > a && s.b.cash - s.b.netTotal + b >= s.a.cash - s.a.netTotal + a - EPS;
    },
  },
  {
    code: "NL",
    year: 2021,
    // Cached 2021 GST calculation, T4114, Schedule 6, NL428 and the 2016 supplement calculation.
    why:
      "a single parent with 4+ children between the NL supplement's $40,000 reduction onset and standard " +
      "family CWB exhaustion: CCB 23%, CWB 15%, GST 5%, NL supplement 9% and tax reduction 16%, plus tax " +
      "and payroll, yield a 102.49489% marginal burden. Provincial child benefit is already zero. Admit " +
      "only that source-derived overlap and steps straddling its boundaries",
    applies: s => {
      const cwb = s.y.federal.workersBenefit.standard;
      const end = cwb.threshold[1] + cwb.max[1] / cwb.phaseOut[1];
      return (
        singleParent(s.to, 4) &&
        s.a.famNet < end &&
        s.b.famNet > 40_000 &&
        netWithin(s, 40_000 - SWEEP_STEP, end + SWEEP_STEP)
      );
    },
  },
  {
    code: "NL",
    year: 2022,
    // Cached 2022 GST calculation, T4114, Schedule 6, NL428 and RC4210. NL child benefit is already zero.
    why:
      "a single parent with 4+ children between the NL supplement's $40,000 reduction onset and standard " +
      "family CWB exhaustion: CCB 23%, CWB 15%, GST 5%, NL supplement 9% and tax reduction 16%, plus tax " +
      "and payroll, yield a 102.50114% marginal burden. Admit only that source-derived overlap and steps " +
      "straddling its boundaries",
    applies: s => {
      const cwb = s.y.federal.workersBenefit.standard;
      const end = cwb.threshold[1] + cwb.max[1] / cwb.phaseOut[1];
      return (
        singleParent(s.to, 4) &&
        s.a.famNet < end &&
        s.b.famNet > 40_000 &&
        netWithin(s, 40_000 - SWEEP_STEP, end + SWEEP_STEP)
      );
    },
  },
  {
    code: "NL",
    year: 2023,
    // CRA GST calculation sheet (2022 base year), T4114-23, Schedule 6, RC4210-23 and NL428-23;
    // cached under docs/verification/2023/sources. The provincial child benefit is zero in this interval.
    why:
      "a single parent with 4+ children at the 2023 GST/HST clawback onset ($42,335 net income), below the " +
      "generic NL exception's $45,000 bound. CCB 23%, CWB 15%, GST 5%, NL supplement 9% and NL tax reduction " +
      "16%, plus income tax/payroll, yield a 102.54554% fully overlapping marginal burden. A $500 sweep " +
      "step can straddle the onset",
    applies: s =>
      singleParent(s.to, 4) &&
      s.a.famNet < 45_000 &&
      s.b.famNet > 42_335 &&
      netWithin(s, 42_335 - SWEEP_STEP, 45_000 + SWEEP_STEP),
  },
  {
    code: "ON",
    why:
      "a single parent with 3+ children in an Ontario Health Premium band charged at 25%, on top of the Canada " +
      "Child Benefit, Ontario Child Benefit, Canada Workers Benefit and sales tax credit clawbacks: up to about 110%",
    applies: s => singleParent(s.to, 3) && inSteepestOhpBand(s),
  },
  {
    code: "NL",
    why:
      "a single parent with 4+ children at $45,000 to $50,000 of net income: the Canada Child Benefit, Canada " +
      "Workers Benefit, sales tax credit, NL income supplement and NL low-income reduction clawbacks plus tax and " +
      "payroll come to about 102%",
    applies: s => singleParent(s.to, 4) && netWithin(s, 45_000, 50_000),
  },
  {
    code: "NL",
    year: 2024,
    // CRA GST calculation sheet (2023 base year), T4114-24, 5000-S6-24, RC4210-24 and NL428-24;
    // all cached under docs/verification/2024/sources. Keep the existing other-year exceptions unchanged.
    why:
      "a single parent with 4+ children at the onset of the 2024 GST/HST clawback ($44,324 net income), below " +
      "the generic NL exception's $45,000 bound. Published CCB (23%), CWB (15%), GST (5%), NL supplement (9%) " +
      "and NL low-income reduction (16%) clawbacks plus tax/payroll yield 102.56843% once fully overlapping. " +
      "A $500 sweep step can straddle that onset; the provincial child benefit is already zero here",
    applies: s =>
      singleParent(s.to, 4) &&
      s.a.famNet < 45_000 &&
      s.b.famNet > 44_324 &&
      netWithin(s, 44_324 - SWEEP_STEP, 45_000 + SWEEP_STEP),
  },
];
const stackedFor = (s: Step) =>
  STACKED.find(k => k.code === s.p.code && (k.year === undefined || k.year === s.y.year) && k.applies(s));

for (const y of YEARS) {
  test(`${y.year}: more employment income never lowers income tax, nor income tax plus payroll`, () => {
    const f = findingsFor(y);
    assert.deepEqual(f.taxFell.slice(0, 3), [], "income tax fell as income rose");
    assert.deepEqual(f.grossFell.slice(0, 3), [], "income tax plus payroll fell as income rose");
  });

  test(`${y.year}: net tax after benefits falls with more income only where a benefit phases in`, () => {
    const f = findingsFor(y);
    for (const p of y.provinces) {
      const rising = f.rising.get(p.code) ?? new Map<string, string>();
      for (const [key, step] of rising) assert.ok(PHASE_IN.has(key), `${key} rose with income: ${step}`);
      // The list stays exact per province: each phase-in program the province has is seen phasing in there.
      const expected = [...PHASE_IN].filter(k => programsIn(p).has(k)).sort();
      assert.deepEqual([...rising.keys()].sort(), expected, `${y.year} ${p.code}: programs seen phasing in`);
    }
  });

  test(`${y.year}: a raise lowers disposable income only at a benefit cliff or where clawbacks stack`, () => {
    const f = findingsFor(y);
    for (const s of f.stacked) assert.ok(stackedFor(s), `${s.p.code}: a raise cost more than it paid: ${describe(s)}`);
    for (const p of y.provinces) {
      const expected = [...CLIFFS].filter(k => programsIn(p).has(k)).sort();
      assert.deepEqual([...(f.cliffs.get(p.code) ?? [])].sort(), expected, `${y.year} ${p.code}: cliffs seen`);
    }
  });
}

// ---- Other income sweeps --------------------------------------------------------------------------------------

/** The phase-ins that run on net income rather than working income, so other income can raise them too. */
const NET_PHASE_IN = new Set(["groceries-benefit", "nl-income-supplement", "pei-sales-tax-credit"]);
/** Who claims the children and the spouse amount: the person with the higher net income (see household()). */
const claimant = (h: H) => (h.list.length === 2 && h.list[1].ti > h.list[0].ti ? 1 : 0);

for (const y of YEARS)
  test(`${y.year}: more other income never lowers tax, and raises no benefit that phases in with work`, () => {
    const taxFell: string[] = [];
    const rose = new Map<string, string>(); // program → an example
    for (const p of y.provinces)
      for (const base of BASES) {
        let a: H | null = null;
        for (let oth = 0; oth <= 150_000; oth += 1_000) {
          const to = { ...base, people: base.people.map((x, i) => (i === base.active ? { ...x, oth } : x)) };
          const b = household(y, p, to);
          if (a) {
            const step = `${where(y, p, to)} (other income ${oth - 1_000} → ${oth})`;
            // Skipped where the claimant changes: the children's and spouse credits move to the other person, whose
            // own credits differ (only employment income brings CPP and EI credits), so tax can step down there.
            const fell = incomeTax(b) < incomeTax(a) - EPS || b.total < a.total - EPS;
            if (fell && claimant(a) === claimant(b)) taxFell.push(step);
            const la = benefitLines(p, a),
              lb = benefitLines(p, b);
            for (const key of keysOf(la, lb))
              if (lineOf(lb, key) > lineOf(la, key) + EPS && !rose.has(key) && !resolvesQualifiedAward(a, b, key))
                rose.set(key, step);
          }
          a = b;
        }
      }
    assert.deepEqual(taxFell.slice(0, 3), [], "income tax, or income tax plus payroll, fell as other income rose");
    // A wrong reading that counts other income as working income makes the Workers Benefit, Quebec's work premium
    // or a working-income supplement rise here.
    for (const [key, step] of rose) assert.ok(NET_PHASE_IN.has(key), `${key} rose with other income: ${step}`);
  });

test("other income pays no payroll but the health premium, and doesn't change employment-only amounts", () => {
  forAll(10, 300, {}, (y, p, hh) => {
    const withOther = { ...hh, people: hh.people.map((x, i) => ({ ...x, oth: x.oth || 20_000 * (i + 1) })) };
    const without = { ...hh, people: hh.people.map(x => ({ ...x, oth: 0 })) };
    const a = household(y, p, without),
      b = household(y, p, withOther);
    b.list.forEach((rb, i) => {
      const ra = a.list[i],
        at = `person ${i}: ${where(y, p, withOther)}`;
      assert.deepEqual(rb.pay, ra.pay, `CPP/QPP, EI, QPIP or territorial payroll tax changed: ${at}`);
      for (const k of ["empAmt", "fEmpFull", "pEmpFull", "workerDed"] as const)
        assert.equal(rb[k], ra[k], `${k} changed: ${at}`);
      assert.ok(rb.ohp >= ra.ohp - EPS, `health premium fell: ${at}`);
      assert.ok(rb.ti >= ra.ti - EPS, `net income fell: ${at}`);
    });
    assert.ok(b.famNet >= a.famNet - EPS, `family net income fell: ${where(y, p, withOther)}`);
  });
});

test("every known stacked-clawback exception is still seen", () => {
  const seen = new Set(YEARS.flatMap(y => findingsFor(y).stacked.map(stackedFor)));
  for (const k of STACKED)
    assert.ok(seen.has(k), `${k.code}${k.year ? ` ${k.year}` : ""} no longer stacks (${k.why}): remove the entry`);
});

// ---- Rates, signs and caps ------------------------------------------------------------------------------------

/** Highest combined federal and provincial rate on the next dollar of ordinary income: the top bracket rates, the
 *  Quebec abatement, and any surtax charged on top of provincial tax. */
function topCombinedRate(y: YearData, p: Province): number {
  const k = p.system === "quebec" ? 1 - y.federal.quebecAbatement : 1;
  const top = (b: [number, number][]) => Math.max(...b.map(([, r]) => r));
  const surtax = (p.surtax ?? []).reduce((a, [, r]) => a + r, 0) + (p.postDividendSurtax?.params.rate ?? 0);
  return top(y.federal.brackets) * k + top(p.brackets) * (1 + surtax);
}
/** Income received, counting a capital loss as nothing: it can't offset other income. */
const received = (hh: Household) =>
  hh.people.reduce((a, x) => a + x.ord + (x.oth ?? 0) + Math.max(0, x.cg) + x.ed + x.nd + x.fd, 0);

test("the effective income tax rate is below the top combined marginal rate", () => {
  forAll(2, 300, {}, (y, p, hh) => {
    const base = received(hh);
    if (base === 0) return;
    const rate = incomeTax(household(y, p, hh)) / base;
    assert.ok(rate < topCombinedRate(y, p), `effective rate ${rate} ≥ top rate: ${where(y, p, hh)}`);
  });
});

/** The most an employee can pay of each capped payroll contribution: the published maximums, from the data. */
function payrollCaps(y: YearData, p: Province) {
  const pay = y.federal.payroll,
    qc = p.system === "quebec",
    plan = qc ? pay.qpp : pay.cpp;
  return {
    base: (plan.ympe - plan.exempt) * plan.base,
    enh: (plan.ympe - plan.exempt) * plan.enh1 + (plan.yampe - plan.ympe) * plan.enh2,
    ei: pay.ei.maxInsurable * (qc ? pay.ei.quebecRate : pay.ei.rate),
    qpip: qc ? pay.qpip.maxInsurable * pay.qpip.rate : 0,
    ohp: Math.max(0, ...(p.payroll?.healthPremium ?? []).map(band => band[3])),
  };
}

/** Each credit, reduction and benefit line in a result, by name. */
function signedLines(p: Province, h: H): [string, number][] {
  const lines: [string, number][] = [...benefitLines(p, h)];
  h.list.forEach((r, i) => {
    const per = { fed: r.fed, prov: r.prov, wh: r.wh, fCred: r.fCred, pCred: r.pCred, fSp: r.fSp, pSp: r.pSp };
    const more = { fEmp: r.fEmp, pEmp: r.pEmp, pKid: r.pKid, fDtc: r.fDtc, pDtc: r.pDtc, lowRed: r.lowRed };
    const rest = { surtax: r.surtax, onRed: r.onRed, lift: r.lift, bcRed: r.bcRed, fFtc: r.fFtc, pFtc: r.pFtc };
    for (const [k, v] of Object.entries({ ...per, ...more, ...rest, ...r.pay, ohp: r.ohp }))
      lines.push([`${k}[${i}]`, v]);
  });
  return lines;
}

test("every tax, credit, benefit and payroll line is ≥ 0, and capped payroll stays within its maximum", () => {
  forAll(3, 300, {}, (y, p, hh) => {
    const h = household(y, p, hh);
    for (const [name, v] of signedLines(p, h)) assert.ok(v >= -EPS, `${name} = ${v} < 0: ${where(y, p, hh)}`);
    const caps = payrollCaps(y, p);
    for (const r of h.list) {
      for (const k of ["base", "enh", "ei", "qpip"] as const)
        assert.ok(r.pay[k] <= caps[k] + EPS, `${k} ${r.pay[k]} over its cap ${caps[k]}: ${where(y, p, hh)}`);
      assert.ok(r.ohp <= caps.ohp + EPS, `health premium ${r.ohp} over its cap: ${where(y, p, hh)}`);
    }
  });
  // A very high earner pays exactly the maximum of each
  for (const y of YEARS)
    for (const p of y.provinces) {
      const caps = payrollCaps(y, p),
        pay = payrollOf(y.federal, p, blank(10_000_000));
      for (const k of ["base", "enh", "ei", "qpip"] as const)
        assert.ok(Math.abs(pay[k] - caps[k]) < EPS, `${y.year} ${p.code}: top earner's ${k} ${pay[k]} ≠ ${caps[k]}`);
    }
});

// ---- Household structure ---------------------------------------------------------------------------------------

test("a single person's results don't depend on partner-only fields", () => {
  forAll(4, 200, { two: false }, (y, p, hh) => {
    const single = { ...hh, adults: 1 };
    const expected = compute(y, p, { ...single, spouse: false });
    assert.deepStrictEqual(compute(y, p, { ...single, spouse: true }), expected, `spouse flag: ${where(y, p, single)}`);
  });
});

test("a second adult with no income entered is the same as a partner entered with zero income", () => {
  forAll(5, 200, { two: false }, (y, p, hh) => {
    const shared = { ...hh, active: 0, adults: Math.max(2, hh.adults) };
    const entered = { ...shared, people: [hh.people[0], blank(0)] };
    assert.deepStrictEqual(household(y, p, entered), household(y, p, shared), where(y, p, shared));
  });
});

const close = (a: number, b: number) => Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));

test("swapping two spouses' incomes leaves the household's totals unchanged", () => {
  forAll(6, 300, { two: true, spouse: true }, (y, p, hh) => {
    const swapped = { ...hh, people: [hh.people[1], hh.people[0]], active: 1 - hh.active };
    const a = compute(y, p, hh),
      b = compute(y, p, swapped);
    for (const k of ["fed", "prov", "wh", "payroll", "ccb", "provBen", "refund", "netTotal", "total"] as const)
      assert.ok(close(a[k], b[k]), `${k}: ${a[k]} vs ${b[k]} swapped: ${where(y, p, hh)}`);
    for (const k of ["ord", "cg", "ed", "nd", "fd"] as const)
      assert.ok(close(a.margBy[k], b.margBy[k]), `marginal rate on ${k} for the same person: ${where(y, p, hh)}`);
    const [ma, mb] = [a.breakdown.margOther, b.breakdown.margOther];
    assert.ok(close(ma, mb), `marginal rate on other income for the same person: ${where(y, p, hh)}`);
  });
});

test("swapping two unrelated adults leaves income tax and payroll unchanged (benefits: known exception #74)", () => {
  let benefitsDiffer = 0;
  forAll(9, 300, { two: true, spouse: false }, (y, p, hh) => {
    const swapped = { ...hh, people: [hh.people[1], hh.people[0]], active: 1 - hh.active };
    const a = household(y, p, hh),
      b = household(y, p, swapped);
    for (const k of ["fed", "prov", "wh"] as const)
      assert.ok(close(a[k], b[k]), `${k}: ${a[k]} vs ${b[k]} swapped: ${where(y, p, hh)}`);
    // MSP child deductions follow the first family, as benefits do. Verify each premium independently, then
    // retain symmetry for all person payroll; only the exact verified household-premium difference is removed.
    const premiumA = checkedMsp(p, hh, a),
      premiumB = checkedMsp(p, swapped, b);
    assert.ok(close(a.payroll - premiumA, b.payroll - premiumB), `person payroll changed: ${where(y, p, hh)}`);
    // Known exception, #74: benefits and refundable credits use only the first person's income, so the gap is
    // exactly the first person's benefits less the second's, each worked out with the other adult at $0.
    // When #74 is fixed these fail: add "ccb", "provBen" and "refund" to the keys above and delete this part.
    // Halifax instead tests ALL resident gross incomes. Preserve the individual-benefit assertions after
    // removing only its independently checked award, and require that award to be symmetric on swapping.
    const halifaxA = checkedHalifax(y, p, hh, a),
      halifaxB = checkedHalifax(y, p, swapped, b);
    assert.equal(halifaxA, halifaxB, `all-resident Halifax award changed on swapping: ${where(y, p, hh)}`);
    const firstOnly = (x: Person) => {
      const scenario = { ...hh, people: [x, blank(0)] };
      const r = household(y, p, scenario);
      return r.benefits - checkedHalifax(y, p, scenario, r);
    };
    const gap = firstOnly(hh.people[0]) - firstOnly(hh.people[1]);
    assert.ok(
      close(a.benefits - halifaxA, firstOnly(hh.people[0])),
      `#74: individual benefits not the first person's: ${where(y, p, hh)}`,
    );
    const individualGap = a.benefits - halifaxA - (b.benefits - halifaxB);
    assert.ok(close(individualGap, gap), `#74: swap gap ${individualGap} ≠ ${gap}`);
    if (!close(a.benefits, b.benefits)) benefitsDiffer++;
  });
  assert.ok(benefitsDiffer > 0, "unrelated adults' benefits are now symmetric: #74 looks fixed");
});

test("with no income there is no income tax and no payroll", () => {
  forAll(7, 200, {}, (y, p, hh) => {
    const none = { ...hh, people: hh.people.map(x => ({ ...blank(0), ded: x.ded })) };
    const h = household(y, p, none);
    assert.equal(incomeTax(h), 0, `income tax: ${where(y, p, none)}`);
    assert.equal(h.payroll, 0, `payroll: ${where(y, p, none)}`);
  });
});

/** Benefit lines that can shrink when a child is added, as "province: line". In Quebec the Canada Workers Benefit is
 *  harmonized with the work premium: with children its phase-in rate and maximum are lower (the work premium's are
 *  higher) and it phases out over a shorter range, so the CWB alone can fall. Total benefits still never fall. */
const CHILD_EXCEPTIONS = new Set(["QC: canada-workers-benefit"]);

// Alberta Personal Income Tax Act s.30.2(2) caps the earnings phase-in at each child count's maximum before
// subtracting its income-based reduction. Between the maxima, an extra child's higher reduction can outweigh
// the gain from the higher cap (#185). Subsection (4) applies the $10 minimum to the positive combined benefit.
function albertaWorkingReduction(p: Province, hh: Household, a: H, b: H): boolean {
  const program = p.childBenefit;
  if (p.code !== "AB" || program?.program !== "alberta-child-family-benefit-by-child") return false;
  if (hh.kids < 1 || hh.kids >= 4 || Math.abs(a.famNet - b.famNet) > EPS) return false;
  const q = program.params;
  const i = hh.kids - 1;
  const netOver = Math.max(0, a.famNet - q.workingThreshold);
  const baseOver = Math.max(0, a.famNet - q.baseThreshold);
  const earned = hh.people[0].ord + (hh.spouse ? (hh.people[1]?.ord ?? 0) : 0);
  const phaseIn = q.workingRate * Math.max(0, earned - q.workingFloor);
  const expected = (index: number) => {
    const base = Math.max(0, q.base[index] - q.baseRate[index] * baseOver);
    const work = Math.max(0, Math.min(q.working[index], phaseIn) - q.workingPhaseOut[index] * netOver);
    const total = base + work;
    return total > 0 ? Math.max(q.minAnnual, total) : 0;
  };
  const before = expected(i),
    after = expected(i + 1);
  return before > after && Math.abs(a.provBen - before) < EPS && Math.abs(b.provBen - after) < EPS;
}

test("another child never raises income tax and benefit declines follow documented rules", () => {
  const albertaReductionYears = new Set<number>();
  const excepted = new Set<string>();
  forAll(8, 300, {}, (y, p, hh) => {
    const a = household(y, p, hh),
      la = benefitLines(p, a);
    for (const under6 of [hh.under6, hh.under6 + 1]) {
      const more = { ...hh, kids: hh.kids + 1, under6 };
      const b = household(y, p, more),
        lb = benefitLines(p, b);
      const step = `${where(y, p, hh)} → ${more.kids} children, ${under6} under 6`;
      assert.ok(incomeTax(b) <= incomeTax(a) + EPS, `income tax rose: ${step}`);
      assert.ok(b.benefits >= a.benefits - EPS, `total benefits fell: ${step}`);
      for (const key of keysOf(la, lb)) {
        if (lineOf(lb, key) >= lineOf(la, key) - EPS) continue;
        if (key === "alberta-child-family-benefit-by-child" && albertaWorkingReduction(p, hh, a, b)) {
          albertaReductionYears.add(y.year);
          continue;
        }
        assert.ok(CHILD_EXCEPTIONS.has(`${p.code}: ${key}`), `${key} fell: ${step}`);
        excepted.add(`${p.code}: ${key}`);
      }
    }
  });
  assert.deepEqual([...excepted].sort(), [...CHILD_EXCEPTIONS].sort(), "CHILD_EXCEPTIONS lists exactly what falls");
  for (const year of [2023, 2024, 2025, 2026])
    if (YEARS.some(y => y.year === year))
      assert.ok(albertaReductionYears.has(year), `${year} Alberta working-reduction exception is still seen`);
});

test("Alberta working-reduction exception requires both statutory amounts when adding a child (#185)", () => {
  // Single parent with other income topping up family net income. Expected amounts are annual, before rounding.
  const points = [
    // 2025, 1→2: min(767, 768) − 3.40% × 49 → min(1,465, 768) − 6.49% × 49
    { year: 2025, kids: 1, net: 46_240, earned: 7_880, before: 765.334, after: 764.8199 },
    // 2025, 2→3: min(1,465, 1,467) − 6.49% × 200 → min(1,883, 1,467) − 8.34% × 200
    { year: 2025, kids: 2, net: 46_391, earned: 12_540, before: 1_452.02, after: 1_450.32 },
    // 2024, 1→2: min(752, 753) − 3.40% × 49 → min(1,437, 753) − 6.49% × 49
    { year: 2024, kids: 1, net: 45_334, earned: 7_780, before: 750.334, after: 749.8199 },
    // 2024, 2→3: 1,437 − 6.49% × 4.80 → 1,437.015 − 8.34% × 4.80 plus 2,939 − 16.09% × 18,265.80 of base.
    { year: 2024, kids: 2, net: 45_289.8, earned: 12_340.1, before: 1_436.68848, after: 1_436.64746 },
    // 2023, 1→2: min(722, 723) − 3.40% × 49 → min(1,379, 723) − 6.49% × 49
    { year: 2023, kids: 1, net: 43_509, earned: 7_580, before: 720.334, after: 719.8199 },
    // 2023, 2→3: 1,379 − 6.49% × 21,248 = 0.0048 pays the $10 minimum; 1,772 − 8.34% × 21,248 is exhausted.
    { year: 2023, kids: 2, net: 64_708, earned: 15_000, before: 10, after: 0, bothCapped: true },
    // Same schedule in 2020–2022: 681 − 3.40% × 49 → 681.75 − 6.49% × 49.
    ...[2020, 2021, 2022].map(year => ({
      year,
      kids: 1,
      net: 41_049,
      earned: 7_305,
      before: 679.334,
      after: 678.5699,
    })),
  ];
  for (const pt of points) {
    const y = YEARS.find(x => x.year === pt.year);
    assert.ok(y, `missing Alberta regression year ${pt.year}`);
    const p = y.provinces.find(x => x.code === "AB");
    assert.ok(p?.childBenefit?.program === "alberta-child-family-benefit-by-child", `${pt.year} AB program`);
    const shape = (oth: number, kids: number): Household => ({
      people: [{ ...blank(pt.earned), oth }],
      active: 0,
      spouse: false,
      adults: 1,
      kids,
      under6: 0,
      useBpa: true,
      whRate: 0,
      useCredits: true,
      homeValue: 0,
      rent: 0,
      monthlySpending: 0,
    });
    const oth = pt.net - household(y, p, shape(0, pt.kids)).famNet;
    const hh = shape(oth, pt.kids);
    const a = household(y, p, hh),
      b = household(y, p, shape(oth, pt.kids + 1));
    const label = where(y, p, hh);
    assert.ok(Math.abs(a.famNet - pt.net) < EPS, `net income ${a.famNet}: ${label}`);
    const q = p.childBenefit.params,
      phaseIn = q.workingRate * (pt.earned - q.workingFloor);
    assert.ok(q.working[pt.kids - 1] < phaseIn, `before maximum must bind: ${label}`);
    if ("bothCapped" in pt) assert.ok(phaseIn > q.working[pt.kids], `after maximum must bind: ${label}`);
    else assert.ok(phaseIn < q.working[pt.kids], `after maximum must exceed phase-in: ${label}`);
    assert.ok(Math.abs(a.provBen - pt.before) < EPS, `before ${a.provBen} ≠ ${pt.before}: ${label}`);
    assert.ok(Math.abs(b.provBen - pt.after) < EPS, `after ${b.provBen} ≠ ${pt.after}: ${label}`);
    assert.ok(albertaWorkingReduction(p, hh, a, b), `lawful decline rejected: ${label}`);
    assert.ok(!albertaWorkingReduction(p, hh, { ...a, provBen: a.provBen + 0.01 }, b), `off-statute before: ${label}`);
    assert.ok(!albertaWorkingReduction(p, hh, a, { ...b, provBen: b.provBen - 0.01 }), `off-statute after: ${label}`);
  }
});
