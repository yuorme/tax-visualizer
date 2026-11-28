import type { Federal } from "../data/schema.ts";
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
  return people.map((x, i) => ({
    ...x,
    pensionElection: {
      federal: (i === 0 ? -federal : federal) / 100,
      provincial: (i === 0 ? -provincial : provincial) / 100,
      federalCredit: i === from ? -incoming : recipientCredit,
    },
  }));
}

export function describePensionElection(amount: number, eligible: number[]): ChosenPensionElection {
  const from = amount === 0 ? null : amount > 0 ? 0 : 1;
  const base = from === null ? 0 : eligible[from];
  return { amount: Math.abs(amount), from, eligible: base, share: base ? Math.abs(amount) / base : 0 };
}

export interface ElectionSample<T> {
  value: number;
  coordinates: number[];
  coordinateThresholds?: number[][];
  criticalCoordinates?: number[]; // joint-mesh edges to inspect even when every sampled cost ties
  result: T;
}

/** Numerical settings are search precision, not tax parameters. Elections are searched in integer cents. */
const GRID_INTERVALS = 100;
const REFINE_CENTS = 10;
const roundoff = (a: number, b: number) => Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b)) * 32;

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
    const gains = p.seniorSupplements?.find(rule => rule.program === "on-gains");
    if (gains?.program === "on-gains")
      for (const quarter of gains.params.quarterly)
        for (const offset of [...quarter.youngerOffsets, ...quarter.olderOffsets])
          series(offset, gains.params.coupleStep);
  }
  const childcare = p.childcareCredit;
  if (childcare?.program === "ontario-care") {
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

type BoundarySample = Pick<ElectionSample<unknown>, "coordinates" | "coordinateThresholds" | "criticalCoordinates">;

function pensionBoundaries(
  left: number,
  right: number,
  at: (n: number) => BoundarySample,
  thresholds: number[],
  accept: (n: number) => void,
  criticalOnly = false,
) {
  const initial = at(left);
  const a = initial.coordinates,
    b = at(right).coordinates;
  const indices = criticalOnly && initial.criticalCoordinates ? initial.criticalCoordinates : a.map((_, i) => i);
  for (const j of indices) {
    if (Math.abs(b[j] - a[j]) < 1e-9) continue;
    const low = Math.min(a[j], b[j]),
      high = Math.max(a[j], b[j]);
    for (const threshold of initial.coordinateThresholds?.[j] ?? thresholds) {
      if (threshold < low) continue;
      if (threshold > high) break;
      let x = left,
        z = right;
      const predicted = Math.max(
        left,
        Math.min(right, Math.round(left + ((threshold - a[j]) * (right - left)) / (b[j] - a[j]))),
      );
      const prediction = at(predicted).coordinates[j];
      if (Math.abs(prediction - threshold) < 1e-8) {
        accept(predicted);
        continue;
      }
      if ((b[j] > a[j] && prediction < threshold) || (b[j] < a[j] && prediction > threshold)) x = predicted;
      else z = predicted;
      while (z - x > 1) {
        const m = Math.round((x + z) / 2),
          v = at(m).coordinates[j];
        if ((b[j] > a[j] && v < threshold) || (b[j] < a[j] && v > threshold)) x = m;
        else z = m;
      }
      accept(x);
      accept(z);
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
  let chosen = Math.max(lo, Math.min(hi, 0));
  const at = (n: number) => {
    const key = Math.max(lo, Math.min(hi, Math.round(n)));
    let sample = cache.get(key);
    if (!sample) {
      sample = evaluate(key / 100);
      if (!Number.isFinite(sample.value)) throw new RangeError("Pension objective must be finite");
      cache.set(key, sample);
      const best = cache.get(chosen);
      if (best && sample.value < best.value - roundoff(sample.value, best.value)) chosen = key;
    }
    return sample;
  };
  at(chosen);
  if (lo === hi) return { amount: chosen / 100, sample: at(chosen) };
  const mesh = new Set<number>([chosen, lo, hi]);
  for (let i = 1; i < GRID_INTERVALS; i++) mesh.add(Math.round(lo + ((hi - lo) * i) / GRID_INTERVALS));
  const initial = [...mesh].sort((a, b) => a - b);
  initial.forEach(at);
  const addBoundary = (n: number) => {
    for (const d of [-1, 0, 1]) {
      const x = Math.max(lo, Math.min(hi, Math.round(n) + d));
      mesh.add(x);
      at(x);
    }
  };
  for (let i = 1; i < initial.length; i++) {
    pensionBoundaries(initial[i - 1], initial[i], at, thresholds, addBoundary);
  }
  const points = [...mesh].sort((a, b) => a - b);
  for (let i = 0; i < points.length; i++) {
    const value = at(points[i]).value;
    const before = i ? at(points[i - 1]).value : Infinity;
    const after = i + 1 < points.length ? at(points[i + 1]).value : Infinity;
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
      if (at(x).value <= at(z).value) b = z;
      else a = x;
    }
    for (let n = a; n <= b; n++) at(n);
  }
  return { amount: chosen / 100, sample: at(chosen) };
}

/** Independent Quebec elections: inspect the joint surface before refining each sampled basin. */
export function minimizeJointPensionElections<T>(
  federalBounds: number[],
  provincialBounds: number[],
  thresholds: number[],
  evaluate: (federal: number, provincial: number) => ElectionSample<T>,
) {
  if (federalBounds.every(n => n === 0)) {
    const best = minimizePensionElection(provincialBounds, thresholds, n => evaluate(0, n));
    return { federal: 0, provincial: best.amount, sample: best.sample };
  }
  if (provincialBounds.every(n => n === 0)) {
    const best = minimizePensionElection(federalBounds, thresholds, n => evaluate(n, 0));
    return { federal: best.amount, provincial: 0, sample: best.sample };
  }
  const axis = (bounds: number[]) => {
    const values = new Set([0, -bounds[1], bounds[0]]);
    const intervals = GRID_INTERVALS / 2;
    for (let i = 1; i < intervals; i++) values.add(Math.round(-bounds[1] + ((bounds[0] + bounds[1]) * i) / intervals));
    return [...values].sort((a, b) => a - b);
  };
  const fs = axis(federalBounds);
  const qs = axis(provincialBounds);
  let federal = 0;
  let provincial = 0;
  let sample = evaluate(0, 0);
  const inspect = (f: number, q: number) => {
    const next = evaluate(f / 100, q / 100);
    if (next.value < sample.value - roundoff(next.value, sample.value)) {
      federal = f / 100;
      provincial = q / 100;
      sample = next;
    }
    return {
      value: next.value,
      coordinates: next.coordinates,
      coordinateThresholds: next.coordinateThresholds,
      criticalCoordinates: next.criticalCoordinates,
    };
  };
  // Retain coordinates rather than the full Cartesian product of household ledgers.
  const mesh = fs.map(f => qs.map(q => inspect(f, q)));
  const values = mesh.map(row => row.map(s => s.value));
  const meshBest = sample.value;
  const edge = (federalAxis: boolean, i: number, j: number) => {
    const left = federalAxis ? fs[i - 1] : qs[j - 1],
      right = federalAxis ? fs[i] : qs[j];
    const points = new Map<number, BoundarySample>([
      [left, federalAxis ? mesh[i - 1][j] : mesh[i][j - 1]],
      [right, mesh[i][j]],
    ]);
    const at = (n: number) => {
      const key = Math.max(left, Math.min(right, Math.round(n)));
      let point = points.get(key);
      if (!point) {
        point = federalAxis ? inspect(key, qs[j]) : inspect(fs[i], key);
        points.set(key, point);
      }
      return point;
    };
    pensionBoundaries(
      left,
      right,
      at,
      thresholds,
      n => {
        for (const d of [-1, 0, 1]) at(n + d);
      },
      true,
    );
  };
  for (let i = 0; i < fs.length; i++)
    for (let j = 0; j < qs.length; j++) {
      if (i) edge(true, i, j);
      if (j) edge(false, i, j);
    }
  const boundaryChoice =
    sample.value < meshBest - roundoff(sample.value, meshBest) ? { federal, provincial } : undefined;
  const refine = (startF: number, startQ: number, fRange?: [number, number], qRange?: [number, number]) => {
    let f = startF,
      q = startQ;
    const states = new Set<string>();
    while (!states.has(`${f},${q}`)) {
      states.add(`${f},${q}`);
      const nextF = minimizePensionElection(federalBounds, thresholds, n => evaluate(n, q), fRange).amount;
      const nextQ = minimizePensionElection(provincialBounds, thresholds, n => evaluate(nextF, n), qRange).amount;
      inspect(cents(nextF), cents(nextQ));
      if (nextF === f && nextQ === q) break;
      f = nextF;
      q = nextQ;
    }
  };
  const localMinimum = (i: number, j: number) => {
    const value = values[i]?.[j];
    if (value === undefined) return false;
    const neighbours = [values[i - 1]?.[j], values[i + 1]?.[j], values[i][j - 1], values[i][j + 1]].filter(
      v => v !== undefined,
    );
    return (
      !neighbours.some(v => value > v + roundoff(v, value)) &&
      !neighbours.every(v => Math.abs(value - v) <= roundoff(value, v))
    );
  };
  const visited = new Set<string>();
  for (let i = 0; i < fs.length; i++)
    for (let j = 0; j < qs.length; j++) {
      const value = values[i][j];
      if (visited.has(`${i},${j}`) || !localMinimum(i, j)) continue;
      // Refine one connected flat basin once, retaining the union of its neighbouring cells.
      let fLow = i,
        fHigh = i,
        qLow = j,
        qHigh = j;
      const pending = [[i, j]];
      while (pending.length) {
        const cell = pending.pop();
        if (!cell) break;
        const [fi, qi] = cell;
        const key = `${fi},${qi}`;
        if (visited.has(key) || !localMinimum(fi, qi)) continue;
        const other = values[fi][qi];
        if (Math.abs(value - other) > roundoff(value, other)) continue;
        visited.add(key);
        fLow = Math.min(fLow, fi);
        fHigh = Math.max(fHigh, fi);
        qLow = Math.min(qLow, qi);
        qHigh = Math.max(qHigh, qi);
        pending.push([fi - 1, qi], [fi + 1, qi], [fi, qi - 1], [fi, qi + 1]);
      }
      const fRange: [number, number] = [fs[Math.max(0, fLow - 1)], fs[Math.min(fs.length - 1, fHigh + 1)]];
      const qRange: [number, number] = [qs[Math.max(0, qLow - 1)], qs[Math.min(qs.length - 1, qHigh + 1)]];
      refine(fs[i] / 100, qs[j] / 100, fRange, qRange);
    }
  if (boundaryChoice) refine(boundaryChoice.federal, boundaryChoice.provincial);
  return { federal, provincial, sample };
}
