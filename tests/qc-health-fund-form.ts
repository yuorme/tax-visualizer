// Independent audit: no engine or YAML imports. Constants transcribed from 2019–2025 Schedules F and the
// 2026 Finances Québec parameter table (rate/thresholds only). The 2026 caps/rules continue 2025 provisionally.
// See docs/verification/91-qc-health-fund.md. Values copied from YAML would test arithmetic, not data.
export interface FormIncome {
  ord?: number;
  oth?: number;
  cg?: number;
  ed?: number;
  nd?: number;
  fd?: number;
  ded?: number;
  rrsp?: number;
  fhsa?: number;
  selfEmployment?: number;
  cppQpp?: number;
  retirementIncome?: { amount: number }[];
  pensionElection?: { provincial?: number };
}
export interface FormAdjustments {
  forestAveraging?: number;
  employmentCorrection?: number;
  // Amounts already included in total income / oth, by Schedule F line number.
  exclusions?: Partial<Record<20 | 22 | 26 | 28 | 29 | 30 | 31 | 33, number>>;
  deductions?: Partial<Record<41 | 42 | 43 | 43.1 | 44 | 45 | 46 | 54 | 56 | 58 | 60 | 62, number>>;
}

export function scheduleF(year: number, x: FormIncome, a: FormAdjustments = {}) {
  const parameters: Record<number, [number, number]> = {
    2019: [14915, 51855],
    2020: [15170, 52745],
    2021: [15360, 53410],
    2022: [15765, 54820],
    2023: [16780, 58350],
    2024: [17630, 61315],
    2025: [18130, 63060],
    2026: [18500, 64355],
  };
  if (!parameters[year]) throw new Error(`no Schedule F audit for ${year}`);
  const [threshold, upper] = parameters[year];
  const lines: Record<number, number> = {};
  // TP-1 line 199 uses taxable gains and grossed-up dividends. Do not start with net income (275).
  lines[10] =
    (x.ord ?? 0) +
    (x.oth ?? 0) +
    Math.max(0, x.cg ?? 0) / 2 +
    (x.ed ?? 0) * 1.38 +
    (x.nd ?? 0) * 1.15 +
    (x.fd ?? 0) +
    (x.selfEmployment ?? 0) +
    (x.cppQpp ?? 0) +
    (x.retirementIncome ?? []).reduce((sum, r) => sum + r.amount, 0) +
    Math.max(0, x.pensionElection?.provincial ?? 0) +
    (a.forestAveraging ?? 0);
  const done = (contribution: number) => ({ lines, contribution });
  if (lines[10] <= threshold) return done(0);
  lines[12] = x.ord ?? 0;
  lines[14] = a.employmentCorrection ?? 0;
  lines[16] = lines[12] + lines[14];
  lines[18] = lines[10] - lines[16];
  if (lines[18] <= threshold) return done(0);
  for (const n of [20, 22, 26, 28, 29, 30, 31, 33] as const) lines[n] = a.exclusions?.[n] ?? 0;
  lines[23] = (x.ed ?? 0) * 1.38 + (x.nd ?? 0) * 1.15;
  lines[24] = (x.ed ?? 0) + (x.nd ?? 0);
  lines[25] = lines[23] - lines[24];
  lines[34] = [20, 22, 25, 26, 28, 29, 30, 31, 33].reduce((s, n) => s + lines[n], 0);
  lines[36] = lines[18] - lines[34];
  if (lines[36] <= threshold) return done(0);
  for (const n of [41, 42, 43, 43.1, 44, 45, 46, 54, 56, 58, 60, 62] as const) lines[n] = a.deductions?.[n] ?? 0;
  // 2019 Work Chart 248: ordinary employee enhancement reaches TP-1 248 and Schedule F 43.
  // Mixed/business specimens supply the independently classified full deduction explicitly.
  if (year === 2019 && a.deductions?.[43] === undefined)
    lines[43] = Math.max(0, Math.min(x.ord ?? 0, 57400) - 3500) * 0.0015;
  lines[46] += Math.max(0, -(x.pensionElection?.provincial ?? 0));
  lines[68] = [41, 42, 43, 43.1, 44, 45, 46, 54, 56, 58, 60, 62].reduce((s, n) => s + lines[n], 0);
  lines[70] = lines[36] - lines[68];
  if (lines[70] <= threshold) return done(0);
  // Choose ONE column, then follow lines 76–82 vertically; do not sum two bracket charges.
  const right = lines[70] > upper;
  lines[76] = lines[70];
  lines[77] = right ? upper : threshold;
  lines[78] = Math.max(0, lines[76] - lines[77]);
  lines[80] = lines[78] / 100;
  lines[81] = right ? 150 : 0;
  lines[82] = Math.min(lines[80] + lines[81], right ? 1000 : 150);
  return done(lines[82]);
}
