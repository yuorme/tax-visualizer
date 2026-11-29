import type { Federal } from "../data/schema.ts";
import { ElectionBound } from "./election-bounds.ts";
import { inheritPensionInputMemo } from "./pension-input-memo.ts";
import { validateSeniorInputs } from "./senior-credits.ts";
import { type Person, type Province, retirementCashOf } from "./types.ts";

/** Positive elections go from adult 0 to adult 1, negative elections reverse that direction. */
export interface PensionElection {
  federal: number;
  provincial?: number;
}

export interface ChosenPensionElection {
  amount: number;
  from: number | null;
  eligible: number;
  share: number;
}

export interface PensionSplitResult {
  federal: ChosenPensionElection;
  provincial?: ChosenPensionElection;
  saving: number;
}

const cents = (n: number) => Math.round(n * 100);
const capCents = (n: number) => Math.floor(n * 100 + Number.EPSILON * Math.max(1, n * 100) * 8);

/** T1032 step 1, restricted to the four receipt types the input model supports. */
export function eligibleSplitIncome(fed: Federal, x: Person) {
  const age = fed.seniorCredits?.pension.params.minimumRrifAge;
  return (x.retirementIncome ?? []).reduce(
    (sum, r) =>
      sum +
      (r.type === "rppLifetime" ||
      ((r.type === "rrif" || r.type === "rrspAnnuity") &&
        (r.survivorEligible || (age !== undefined && x.age !== undefined && x.age >= age)))
        ? r.amount
        : 0),
    0,
  );
}

/** Bounds include both legal transfer directions, but each election has just ONE transferor. */
export function pensionElectionBounds(fed: Federal, p: Province, people: Person[]) {
  const f = fed.pensionSplitting;
  const q = p.pensionSplitting;
  const federal = people.map(x => (f ? capCents(eligibleSplitIncome(fed, x) * f.params.maximumShare) : 0));
  const provincial = people.map(x =>
    q && x.age !== undefined && x.age >= q.params.minimumTransferorAge
      ? capCents(retirementCashOf(x) * q.params.maximumShare)
      : 0,
  );
  return { federal, provincial };
}

/** Fiscal income changes, not receipt reclassification. No cash, payroll or foreign withholding moves. */
export function pensionElectionPeople(
  fed: Federal,
  p: Province,
  people: Person[],
  election: PensionElection,
): Person[] {
  if (people.length !== 2) throw new RangeError("Pension splitting requires two spouses");
  for (const x of people) validateSeniorInputs(fed, x, p);
  const bounds = pensionElectionBounds(fed, p, people);
  const federal = cents(election.federal);
  const provincial = p.system === "quebec" ? cents(election.provincial ?? 0) : federal;
  const legal = (amount: number, caps: number[]) =>
    Number.isSafeInteger(amount) && amount >= -caps[1] && amount <= caps[0];
  if (!legal(federal, bounds.federal) || (p.system === "quebec" && !legal(provincial, bounds.provincial)))
    throw new RangeError("Pension election exceeds eligible income or its cap");
  const from = federal >= 0 ? 0 : 1;
  const to = 1 - from;
  const incoming = Math.abs(federal) / 100;
  const recipient = people[to];
  const donor = people[from];
  const age = fed.seniorCredits?.pension.params.minimumRrifAge;
  // Step 4 note 1: the younger recipient's qualifying subset has its OWN 50% cap, not a pro-rata share.
  const younger = recipient.age === undefined || (age !== undefined && recipient.age < age);
  const qualified = (donor.retirementIncome ?? []).reduce(
    (sum, r) => sum + (r.type === "rppLifetime" || ("survivorEligible" in r && r.survivorEligible) ? r.amount : 0),
    0,
  );
  const recipientCredit = younger
    ? Math.min(incoming, qualified * (fed.pensionSplitting?.params.maximumShare ?? 0))
    : incoming;
  return people.map((x, i) => {
    const elected = {
      ...x,
      pensionElection: {
        federal: (i === 0 ? -federal : federal) / 100,
        provincial: (i === 0 ? -provincial : provincial) / 100,
        federalCredit: i === from ? -incoming : recipientCredit,
      },
    };
    inheritPensionInputMemo(fed, x, elected);
    return elected;
  });
}

export function describePensionElection(amount: number, eligible: number[]): ChosenPensionElection {
  const from = amount === 0 ? null : amount > 0 ? 0 : 1;
  const base = from === null ? 0 : eligible[from];
  return { amount: Math.abs(amount), from, eligible: base, share: base ? Math.abs(amount) / base : 0 };
}

export interface ElectionSample<T> {
  value: number;
  values?: number[]; // simultaneous household/counterfactual objectives sharing one election surface
  objectiveCount?: number;
  objectiveValue?: (i: number) => number; // compute only the objective that needs an extra boundary sample
  coordinateValue?: (i: number) => number;
  coordinateObjectives?: number[];
  coordinates: number[];
  coordinateThresholds?: number[][];
  result: T;
}

/** Numerical settings are search precision, not tax parameters. Elections are searched in integer cents. */
const GRID_INTERVALS = 100;
const REFINE_CENTS = 10;
const roundoff = (a: number, b: number) => Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b)) * 32;
const objectiveIndices = (sample: ElectionSample<unknown>) =>
  Array.from({ length: sample.objectiveCount ?? sample.values?.length ?? 1 }, (_, i) => i);
const score = (sample: ElectionSample<unknown>, i: number) =>
  sample.objectiveValue?.(i) ?? sample.values?.[i] ?? sample.value;
const coordinate = (sample: BoundarySample, i: number) => sample.coordinateValue?.(i) ?? sample.coordinates[i];

/** Values from this year's rules seed income boundaries, including tabular and cliff thresholds. */
export function pensionSearchThresholds(...rules: unknown[]): number[] {
  const values = new Set<number>([0]);
  const visit = (v: unknown) => {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) values.add(v);
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") Object.values(v).forEach(visit);
  };
  rules.forEach(visit);
  return [...values].sort((a, b) => a - b);
}

/** Repeating income-table edges are not all literal numbers in YAML. Expand their sourced steps too. */
export function pensionBenefitBands(fed: Federal, p: Province) {
  const gis = new Set<number>([0]);
  const care = new Set<number>([0]);
  const q = fed.gisAllowance?.params;
  const oas = fed.publicPensions?.params.quarterlyMonthly;
  if (q && oas) {
    const step = Math.max(q.coupleIncomeStep, q.coupleTopUpStep);
    const maximum = Math.max(...q.quarterly.map(r => r.singleMaximum + r.coupleMaximum));
    const ceiling = Math.max(...oas.map(r => r[0])) * 12 + (maximum * step) / q.monthlyReduction;
    const series = (offset: number, width: number) => {
      for (let n = Math.max(0, Math.floor(-offset / width)); offset + n * width <= ceiling; n++)
        gis.add(offset + n * width);
    };
    series(0, q.coupleIncomeStep);
    series(q.coupleTopUpThreshold, q.coupleTopUpStep);
    for (const [monthly] of oas) {
      series(Math.ceil(monthly / q.pensionRounding) * q.pensionRounding * 12, q.coupleIncomeStep);
      series(Math.ceil(monthly / q.allowancePensionRounding) * q.coupleIncomeStep, q.coupleIncomeStep);
    }
    const gains = p.seniorSupplements?.find(
      rule => rule.program === "on-gains" || rule.program === "on-gains-quarterly-reduction",
    );
    if (gains && (gains.program === "on-gains" || gains.program === "on-gains-quarterly-reduction"))
      for (const quarter of gains.params.quarterly)
        for (const offset of [...quarter.youngerOffsets, ...quarter.olderOffsets])
          series(offset, gains.params.coupleStep);
  }
  const childcare = p.childcareCredit;
  if (childcare?.program === "ontario-care" || childcare?.program === "ontario-care-enhanced") {
    let from = childcare.params.fullThrough;
    care.add(from);
    for (const [through, width] of childcare.params.steps) {
      for (let value = from; value <= through; value += width) care.add(value);
      care.add(through);
      from = through;
    }
  }
  return { gis: [...gis].sort((a, b) => a - b), care: [...care].sort((a, b) => a - b) };
}

type BoundarySample = Pick<
  ElectionSample<unknown>,
  "coordinates" | "coordinateThresholds" | "coordinateValue" | "coordinateObjectives"
>;

function pensionBoundaries(
  left: number,
  right: number,
  at: (n: number, objective?: number) => BoundarySample,
  thresholds: number[],
  accept: (n: number, objective?: number) => void,
) {
  const initial = at(left);
  const final = at(right);
  for (let j = 0; j < initial.coordinates.length; j++) {
    const a = coordinate(initial, j),
      b = coordinate(final, j),
      owner = initial.coordinateObjectives?.[j];
    if (Math.abs(b - a) < 1e-9) continue;
    const low = Math.min(a, b),
      high = Math.max(a, b);
    const candidates = initial.coordinateThresholds?.[j] ?? thresholds;
    // The sourced thresholds are sorted. Values below this edge's image cannot affect its election.
    let from = 0,
      to = candidates.length;
    while (from < to) {
      const mid = (from + to) >>> 1;
      if (candidates[mid] < low) from = mid + 1;
      else to = mid;
    }
    for (let k = from; k < candidates.length; k++) {
      const threshold = candidates[k];
      if (threshold > high) break;
      let x = left,
        z = right;
      const predicted = Math.max(
        left,
        Math.min(right, Math.round(left + ((threshold - a) * (right - left)) / (b - a))),
      );
      const prediction = coordinate(at(predicted, owner), j);
      if (Math.abs(prediction - threshold) < 1e-8) {
        accept(predicted, owner);
        continue;
      }
      if ((b > a && prediction < threshold) || (b < a && prediction > threshold)) x = predicted;
      else z = predicted;
      while (z - x > 1) {
        const m = Math.round((x + z) / 2),
          v = coordinate(at(m, owner), j);
        if ((b > a && v < threshold) || (b < a && v > threshold)) x = m;
        else z = m;
      }
      accept(x, owner);
      accept(z, owner);
    }
  }
}

/** Global mesh plus income boundaries, then refine every sampled basin (never just the best tax bracket).
 * Both neighbours of a boundary are evaluated: inclusive and exclusive cliffs need different elections. */
export function minimizePensionElection<T>(
  bounds: number[],
  thresholds: number[],
  evaluate: (amount: number) => ElectionSample<T>,
  range?: [number, number],
) {
  const lo = range?.[0] ?? -bounds[1];
  const hi = range?.[1] ?? bounds[0];
  const cache = new Map<number, ElectionSample<T>>();
  const chosen: number[] = [];
  const at = (n: number, objective?: number) => {
    const key = Math.max(lo, Math.min(hi, Math.round(n)));
    let sample = cache.get(key);
    if (!sample) {
      sample = evaluate(key / 100);
      cache.set(key, sample);
    }
    const indices = objective === undefined ? objectiveIndices(sample) : [objective];
    for (const i of indices) {
      const value = score(sample, i),
        best = cache.get(chosen[i]);
      if (!Number.isFinite(value)) throw new RangeError("Pension objective must be finite");
      if (!best || value < score(best, i) - roundoff(value, score(best, i))) chosen[i] = key;
    }
    return sample;
  };
  at(Math.max(lo, Math.min(hi, 0)));
  const answer = () => {
    const choices = chosen.map((n, i) => ({ amount: n / 100, sample: at(n, i) }));
    return { ...choices[0], choices };
  };
  if (lo === hi) return answer();
  const mesh = new Set<number>([chosen[0], lo, hi]);
  for (let i = 1; i < GRID_INTERVALS; i++) mesh.add(Math.round(lo + ((hi - lo) * i) / GRID_INTERVALS));
  const initial = [...mesh].sort((a, b) => a - b);
  initial.forEach(n => {
    at(n);
  });
  const meshes = chosen.map(() => new Set(initial));
  const addBoundary = (n: number, owner?: number) => {
    for (const d of [-1, 0, 1]) {
      const x = Math.max(lo, Math.min(hi, Math.round(n) + d));
      if (owner === undefined)
        meshes.forEach(m => {
          m.add(x);
        });
      else meshes[owner].add(x);
      at(x, owner);
    }
  };
  for (let i = 1; i < initial.length; i++) {
    pensionBoundaries(initial[i - 1], initial[i], at, thresholds, addBoundary);
  }
  for (let objective = 0; objective < chosen.length; objective++) {
    const points = [...meshes[objective]].sort((a, b) => a - b);
    const valueAt = (n: number) => score(at(n, objective), objective);
    for (let i = 0; i < points.length; i++) {
      const value = valueAt(points[i]);
      const before = i ? valueAt(points[i - 1]) : Infinity;
      const after = i + 1 < points.length ? valueAt(points[i + 1]) : Infinity;
      // Skip interiors of plateaus. Their boundaries remain candidates and zero wins an exact tie.
      const tiedBefore = Math.abs(value - before) <= roundoff(value, before);
      const tiedAfter = Math.abs(value - after) <= roundoff(value, after);
      if ((!tiedBefore && value > before) || (!tiedAfter && value > after) || (tiedBefore && tiedAfter)) continue;
      let a = points[Math.max(0, i - 1)];
      let b = points[Math.min(points.length - 1, i + 1)];
      // Integer golden-section refinement of each basin; no convexity assumption over the whole election range.
      while (b - a > REFINE_CENTS * 2) {
        const x = Math.floor(a + (b - a) * 0.3819660112501051);
        const z = Math.ceil(a + (b - a) * 0.6180339887498949);
        if (valueAt(x) <= valueAt(z)) b = z;
        else a = x;
      }
      for (let n = a; n <= b; n++) at(n, objective);
    }
  }
  return answer();
}

/** Search the closed integer-cent box, stopping when no region could improve the result beyond tolerance. */
export function minimizeJointPensionElections<T>(
  federalBounds: number[],
  provincialBounds: number[],
  bound: (federal: ElectionBound, provincial: ElectionBound) => ElectionBound,
  evaluate: (federal: number, provincial: number) => ElectionSample<T>,
  tolerance = 0,
) {
  type Box = [fLow: number, fHigh: number, qLow: number, qHigh: number];
  type Region = { box: Box; cost: ElectionBound };
  const initial: Box = [0 - federalBounds[1], federalBounds[0], 0 - provincialBounds[1], provincialBounds[0]];
  let best = { federal: 0, provincial: 0, sample: evaluate(0, 0) };
  const canImprove = (lower: number) => lower < best.sample.value - (tolerance || roundoff(lower, best.sample.value));
  const seen = new Set<string>();
  const scoreAt = (f: number, q: number) => {
    const key = `${f},${q}`;
    if (seen.has(key)) return;
    const federal = f / 100;
    const provincial = q / 100;
    seen.add(key);
    const sample = evaluate(federal, provincial);
    if (sample.value < best.sample.value - roundoff(sample.value, best.sample.value))
      best = { federal, provincial, sample };
  };
  const region = (box: Box): Region => {
    const [f0, f1, q0, q1] = box;
    return {
      box,
      cost: bound(
        new ElectionBound(f0 / 200 + f1 / 200, f1 / 200 - f0 / 200).widen(roundoff(f0 / 100, f1 / 100)),
        new ElectionBound(q0 / 200 + q1 / 200, 0, q1 / 200 - q0 / 200).widen(roundoff(q0 / 100, q1 / 100)),
      ),
    };
  };
  if (tolerance === 0 && (initial[1] - initial[0] + 1) * (initial[3] - initial[2] + 1) <= 2601) {
    for (let f = initial[0]; f <= initial[1]; f++) for (let q = initial[2]; q <= initial[3]; q++) scoreAt(f, q);
    return best;
  }
  // Best-first traversal avoids spending time certifying a mediocre basin with the wrong incumbent.
  const pending: Region[] = [];
  const push = (item: Region) => {
    let index = pending.length;
    pending.push(item);
    while (index > 0) {
      const parent = (index - 1) >>> 1;
      if (pending[parent].cost.low <= item.cost.low) break;
      pending[index] = pending[parent];
      index = parent;
    }
    pending[index] = item;
  };
  const pop = () => {
    const first = pending[0];
    const last = pending.pop();
    if (last && pending.length) {
      let index = 0;
      while (index * 2 + 1 < pending.length) {
        let child = index * 2 + 1;
        if (child + 1 < pending.length && pending[child + 1].cost.low < pending[child].cost.low) child++;
        if (last.cost.low <= pending[child].cost.low) break;
        pending[index] = pending[child];
        index = child;
      }
      pending[index] = last;
    }
    return first;
  };
  push(region(initial));
  while (pending.length) {
    const { box, cost } = pop();
    const [f0, f1, q0, q1] = box;
    if (f0 === f1 && q0 === q1) {
      scoreAt(f0, q0);
      continue;
    }
    if (!canImprove(cost.low)) continue;
    scoreAt(cost.x > 0 ? f0 : f1, cost.y > 0 ? q0 : q1);
    if (!canImprove(cost.low)) continue;
    const midF = Math.floor((f0 + f1) / 2);
    const midQ = Math.floor((q0 + q1) / 2);
    scoreAt(midF, midQ);
    if (!canImprove(cost.low)) continue;
    const federal = f0 < f1 ? [region([f0, midF, q0, q1]), region([midF + 1, f1, q0, q1])] : [];
    const provincial = q0 < q1 ? [region([f0, f1, q0, midQ]), region([f0, f1, midQ + 1, q1])] : [];
    const quality = (regions: Region[]) => regions.reduce((sum, { cost }) => sum + cost.low - cost.error, 0);
    const advantage = quality(federal) - quality(provincial);
    const allowance = roundoff(cost.center, cost.radius);
    const children =
      !provincial.length ||
      (federal.length > 0 && (advantage > allowance || (Math.abs(advantage) <= allowance && f1 - f0 >= q1 - q0)))
        ? federal
        : provincial;
    for (const child of children) {
      const [fa, fb, qa, qb] = child.box;
      if (fa === fb && qa === qb) scoreAt(fa, qa);
      else if (canImprove(child.cost.low)) push(child);
    }
  }
  return best;
}
