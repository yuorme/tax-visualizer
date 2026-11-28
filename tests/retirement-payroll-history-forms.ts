// Independent transcription of final annual Schedules 8 and Quebec employer guides, not YAML/engine output.
// Source/line map: docs/verification/239-history/{FED,QC}.md. Inputs select legally contributing months by hand.
export const historicalPayroll = {
  2019: { ympe: 57400, yampe: 57400, additional: 0.0015, second: 0 },
  2020: { ympe: 58700, yampe: 58700, additional: 0.003, second: 0 },
  2021: { ympe: 61600, yampe: 61600, additional: 0.005, second: 0 },
  2022: { ympe: 64900, yampe: 64900, additional: 0.0075, second: 0 },
  2023: { ympe: 66600, yampe: 66600, additional: 0.01, second: 0 },
  2024: { ympe: 68500, yampe: 73200, additional: 0.01, second: 0.04 },
};
export type HistoricalPayrollYear = keyof typeof historicalPayroll;

export function historicalPayrollWorksheet(year: HistoricalPayrollYear, qpp: boolean, pays: number[]) {
  const p = historicalPayroll[year];
  const fraction = qpp ? 1 : pays.length / 12;
  const pensionable = pays.reduce((a, b) => a + b, 0);
  const ceiling = p.ympe * fraction;
  const first = Math.max(0, Math.min(ceiling, pensionable) - 3500 * fraction);
  const second = Math.max(0, Math.min(p.yampe * fraction, pensionable) - ceiling);
  const baseRate = qpp ? 0.054 : 0.0495;
  const base = first * baseRate;
  const enhanced = first * p.additional + second * p.second;
  const withheldFirst = Math.min(
    (p.ympe - 3500) * fraction,
    pays.reduce((sum, pay) => sum + Math.max(0, pay - 3500 / 12), 0),
  );
  const withheldBase = withheldFirst * baseRate;
  const withheldEnhanced = withheldFirst * p.additional + second * p.second;
  return {
    base,
    enhanced,
    pensionable,
    withheldBase,
    withheldEnhanced,
    overpayment: Math.max(0, withheldBase + withheldEnhanced - base - enhanced),
  };
}
