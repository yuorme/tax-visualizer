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
  values?: number[]; // simultaneous household/counterfactual objectives sharing one election surface
  objectiveCount?: number;
  objectiveValue?: (i: number) => number; // compute only the objective that needs an extra boundary sample
  coordinateValue?: (i: number) => number;
  coordinateObjectives?: number[];
  coordinates: number[];
  coordinateThresholds?: number[][];
  criticalCoordinates?: number[]; // joint-mesh edges to inspect even when every sampled cost ties
  result: T;
}

/** Numerical settings are search precision, not tax parameters. Elections are searched in integer cents. */
const GRID_INTERVALS = 100;
const JOINT_GRID_INTERVALS = 50;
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

type BoundarySample = Pick<
  ElectionSample<unknown>,
  "coordinates" | "coordinateThresholds" | "criticalCoordinates" | "coordinateValue" | "coordinateObjectives"
>;

function pensionBoundaries(
  left: number,
  right: number,
  at: (n: number, objective?: number) => BoundarySample,
  thresholds: number[],
  accept: (n: number, objective?: number) => void,
  criticalOnly = false,
) {
  const initial = at(left);
  const final = at(right);
  const indices =
    criticalOnly && initial.criticalCoordinates ? initial.criticalCoordinates : initial.coordinates.map((_, i) => i);
  for (const j of indices) {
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

/** Exhaust the Cartesian grid of legal Quebec elections before searching cent-scale boundaries and basins. */
export function minimizeJointPensionElections<T>(
  federalBounds: number[],
  provincialBounds: number[],
  thresholds: number[],
  evaluate: (federal: number, provincial: number) => ElectionSample<T>,
) {
  if (federalBounds.every(n => n === 0)) {
    const best = minimizePensionElection(provincialBounds, thresholds, n => evaluate(0, n));
    const choices = best.choices.map(c => ({ federal: 0, provincial: c.amount, sample: c.sample }));
    return { ...choices[0], choices };
  }
  if (provincialBounds.every(n => n === 0)) {
    const best = minimizePensionElection(federalBounds, thresholds, n => evaluate(n, 0));
    const choices = best.choices.map(c => ({ federal: c.amount, provincial: 0, sample: c.sample }));
    return { ...choices[0], choices };
  }
  const axis = (bounds: number[]) => {
    const values = new Set([0, -bounds[1], bounds[0]]);
    for (let i = 1; i < JOINT_GRID_INTERVALS; i++)
      values.add(Math.round(-bounds[1] + ((bounds[0] + bounds[1]) * i) / JOINT_GRID_INTERVALS));
    return [...values].sort((a, b) => a - b);
  };
  const fs = axis(federalBounds);
  const qs = axis(provincialBounds);
  const initial = evaluate(0, 0);
  const choices = objectiveIndices(initial).map(() => ({ federal: 0, provincial: 0, sample: initial }));
  const consider = (next: ElectionSample<T>, f: number, q: number, objective?: number) => {
    const indices = objective === undefined ? objectiveIndices(next) : [objective];
    for (const i of indices) {
      const value = score(next, i),
        best = score(choices[i].sample, i);
      if (value < best - roundoff(value, best)) choices[i] = { federal: f / 100, provincial: q / 100, sample: next };
    }
  };
  const inspect = (f: number, q: number, objective?: number) => {
    const next = evaluate(f / 100, q / 100);
    consider(next, f, q, objective);
    return next;
  };
  const fSpan = federalBounds[0] + federalBounds[1];
  const qSpan = provincialBounds[0] + provincialBounds[1];
  if ((fSpan + 1) * (qSpan + 1) <= (JOINT_GRID_INTERVALS + 1) ** 2) {
    for (let f = -federalBounds[1]; f <= federalBounds[0]; f++)
      for (let q = -provincialBounds[1]; q <= provincialBounds[0]; q++) inspect(f, q);
    return { ...choices[0], choices };
  }
  // Retain coordinates rather than the full Cartesian product of household ledgers.
  const mesh = fs.map(f => qs.map(q => inspect(f, q)));
  const edge = (federalAxis: boolean, i: number, j: number) => {
    const left = federalAxis ? fs[i - 1] : qs[j - 1],
      right = federalAxis ? fs[i] : qs[j];
    const points = new Map<number, ElectionSample<T>>([
      [left, federalAxis ? mesh[i - 1][j] : mesh[i][j - 1]],
      [right, mesh[i][j]],
    ]);
    const at = (n: number, objective?: number) => {
      const key = Math.max(left, Math.min(right, Math.round(n)));
      let point = points.get(key);
      if (!point) {
        point = federalAxis ? inspect(key, qs[j], objective) : inspect(fs[i], key, objective);
        points.set(key, point);
      } else consider(point, federalAxis ? key : fs[i], federalAxis ? qs[j] : key, objective);
      return point;
    };
    pensionBoundaries(
      left,
      right,
      at,
      thresholds,
      (n, owner) => {
        for (const d of [-1, 0, 1]) at(n + d, owner);
      },
      true,
    );
  };
  for (let i = 0; i < fs.length; i++)
    for (let j = 0; j < qs.length; j++) {
      if (i) edge(true, i, j);
      if (j) edge(false, i, j);
    }
  const refine = (objective: number, startQ: number, fRange: [number, number], qRange: [number, number]) => {
    const owned = initial.coordinates
      .map((_, i) => i)
      .filter(i => !initial.coordinateObjectives || initial.coordinateObjectives[i] === objective);
    const allThresholds = initial.coordinateThresholds;
    const coordinateThresholds = allThresholds && owned.map(i => allThresholds[i]);
    const objectiveSample = (federal: number, provincial: number) => {
      const sample = evaluate(federal, provincial);
      return {
        value: score(sample, objective),
        coordinates: owned.map(i => coordinate(sample, i)),
        coordinateThresholds,
        result: sample.result,
      };
    };
    const f = minimizePensionElection(federalBounds, thresholds, n => objectiveSample(n, startQ), fRange).amount;
    const q = minimizePensionElection(provincialBounds, thresholds, n => objectiveSample(f, n), qRange).amount;
    inspect(cents(f), cents(q), objective);
  };
  for (let objective = 0; objective < choices.length; objective++) {
    const values = mesh.map(row => row.map(s => score(s, objective)));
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
        refine(objective, qs[j] / 100, fRange, qRange);
      }
    // Polish with full 2-D stencils down to cents. Near an oblique boundary both elections may need to move.
    let fStep = Math.ceil(fSpan / JOINT_GRID_INTERVALS);
    let qStep = Math.ceil(qSpan / JOINT_GRID_INTERVALS);
    while (fStep > 1 || qStep > 1) {
      fStep = Math.max(1, Math.ceil(fStep / 4));
      qStep = Math.max(1, Math.ceil(qStep / 4));
      const { federal, provincial } = choices[objective];
      const f0 = cents(federal);
      const q0 = cents(provincial);
      for (const df of [-3, -2, -1, 0, 1, 2, 3]) {
        const f = Math.max(-federalBounds[1], Math.min(federalBounds[0], f0 + df * fStep));
        for (const dq of [-3, -2, -1, 0, 1, 2, 3]) {
          if (df === 0 && dq === 0) continue;
          const q = Math.max(-provincialBounds[1], Math.min(provincialBounds[0], q0 + dq * qStep));
          inspect(f, q, objective);
        }
      }
    }
  }
  return { ...choices[0], choices };
}
