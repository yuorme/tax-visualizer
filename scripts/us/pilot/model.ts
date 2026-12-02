import { california, defaults, federal, newYork, states, taxYear, units, wageStudy } from "./parameters.ts";

export type State = keyof typeof states;
export const columns = ["TX", "CA", "NY"] as const;
type Worker = { gross: number; premium?: number; afterTax?: boolean; traditional?: number };
type Overrides = { propertyBill?: number; salesPercent?: number; countyPercent?: number; cityPercent?: number };
export type Scenario = {
  home: State;
  workers: [Worker, Worker];
  spending?: number;
  homeValue?: number;
  miles?: number;
  efficiency?: number;
  homeOverrides?: Overrides & { state: State; year: number };
};

export function changeHome(household: Scenario, home: State): Scenario {
  return home === household.home ? household : { ...household, home, homeOverrides: undefined };
}

function nonnegative(value: number, max = Infinity) {
  if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError("Invalid pilot input");
  return value;
}

function input(entry: number | undefined, fallback: number, source: string, estimated: boolean, max = Infinity) {
  const value = nonnegative(entry === undefined ? fallback : entry, max);
  return entry === undefined
    ? { value, origin: "Default", source, estimated }
    : { value, origin: "User-entered", source: "Household entry", estimated: false };
}

export const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function wageBases(workers: Scenario["workers"]) {
  const payer = workers[1].gross > workers[0].gross ? 1 : 0;
  return workers.map((worker, i) => {
    const gross = nonnegative(worker.gross);
    const premium = input(
      worker.premium,
      i === payer ? Math.min(defaults.premium.family, gross) : 0,
      defaults.premium.source,
      true,
    );
    premium.value = Math.min(premium.value, gross);
    const ficaWages = gross - (worker.afterTax ? 0 : premium.value);
    const traditional = input(worker.traditional, 0, "Basic traditional 401(k), annual USD", false);
    traditional.value = Math.min(traditional.value, federal.deferralLimit, gross - premium.value);
    return {
      gross,
      grossOrigin: "User-entered",
      premium,
      traditional,
      afterTax: worker.afterTax ?? false,
      treatmentOrigin: worker.afterTax === undefined ? "Default" : "User-entered",
      ficaWages,
      incomeWages: ficaWages - traditional.value,
    };
  });
}

function schedule(base: number, rows: number[][]) {
  const [lower, tax, rate] = rows.findLast(([lower]) => base >= lower) ?? rows[0];
  return tax + (base - lower) * rate;
}

function federalTax(agi: number) {
  const taxable = Math.max(0, agi - federal.standard);
  const t = federal.table;
  let base = taxable;
  if (taxable < t.end) {
    const small = t.smallBands.find(([, upper]) => taxable < upper);
    const width = taxable < t.narrowEnd ? t.narrowWidth : t.width;
    base = small ? (small[0] + small[1]) / 2 : Math.floor(taxable / width) * width + width / 2;
  }
  const e = federal.eic;
  const eic = agi < e.lastCell ? e.penultimateCredit : agi < e.end ? e.lastCredit : 0;
  return { federalBeforeCredits: Math.round(schedule(base, federal.schedule)), federalEic: eic };
}

function californiaTax(agi: number) {
  const t = california.table;
  const taxable = Math.max(0, agi - california.standard);
  // FTB ranges have inclusive UPPER ends ($45,651–45,750 -> $45,700).
  const center = Math.ceil((taxable - t.width / 2) / t.width) * t.width;
  const base = taxable <= t.end ? Math.min(center, t.finalBandCenter) : taxable;
  const before = Math.round(schedule(base, california.schedule));
  const e = california.eic;
  const credit = e.credits[Math.floor((agi - e.first) / e.width)] ?? 0;
  return Math.max(0, before - california.personalCredits) - credit;
}

function newYorkTax(agi: number, eic: number) {
  const taxable = Math.max(0, agi - newYork.standard);
  const tax = schedule(taxable, newYork.schedule);
  const fraction = Math.min(1, Math.max(0, (agi - newYork.recaptureStart) / newYork.recaptureWidth));
  const recapture = (taxable * newYork.recaptureRate - tax) * (Math.round(fraction * 10000) / 10000);
  const before = Math.round(tax + recapture);
  const household = Math.min(before, newYork.householdCredits.find(([ceiling]) => agi <= ceiling)?.[1] ?? 0);
  return before - household - Math.max(0, Math.round(newYork.eicRate * eic) - household);
}

export function payroll(workers: ReturnType<typeof wageBases>, state: State) {
  let socialSecurity = 0,
    medicareWages = 0,
    disability = 0,
    paidLeave = 0;
  for (const { gross, ficaWages } of workers) {
    socialSecurity += Math.min(federal.ssCap, ficaWages) * federal.ssRate;
    medicareWages += ficaWages;
    if (state === "CA") disability += ficaWages * california.sdi;
    if (state === "NY") {
      disability += Math.min(gross * newYork.disabilityRate, newYork.weeklyDisabilityCap * newYork.weeks);
      paidLeave += Math.min(gross * newYork.leaveRate, newYork.leaveCap);
    }
  }
  return {
    socialSecurity: cents(socialSecurity),
    medicare: cents(medicareWages * federal.medicare),
    additionalMedicare: cents(Math.max(0, medicareWages - federal.jointMedicareThreshold) * federal.additionalMedicare),
    disability: cents(disability),
    paidLeave: cents(paidLeave),
  };
}

export function compare(h: Scenario) {
  const home = states[h.home],
    workers = wageBases(h.workers);
  const gross = workers.reduce((s, w) => s + w.gross, 0);
  const agi = Math.round(workers.reduce((s, w) => s + w.incomeWages, 0));
  const band = defaults.spending.incomeFloors.findLastIndex(floor => agi >= floor);
  const spending = input(h.spending, home.salesCells[band] / home.cellRate, defaults.spending.source, true);
  const homeValue = input(h.homeValue, home.medianValue, defaults.housing.source, true);
  const miles = input(h.miles, workers.length * home.miles, defaults.distance.source, true);
  const efficiency = input(h.efficiency, defaults.efficiency.value, defaults.efficiency.source, true);
  const gallons = (miles.value * units.kmPerMile * efficiency.value) / 100 / units.litresPerUsGallon;
  const premiumPaid = workers.reduce((s, w) => s + w.premium.value, 0);
  const bars = columns.map(state => {
    const d = states[state];
    const local =
      state === h.home && h.homeOverrides?.state === state && h.homeOverrides.year === taxYear
        ? h.homeOverrides
        : undefined;
    const property = input(local?.propertyBill, homeValue.value * d.ownerRate, defaults.housing.source, true);
    const sales = input(local?.salesPercent, d.salesPercent, defaults.sales.source, true, 100);
    const county = input(
      local?.countyPercent,
      d.countyPercent,
      `${taxYear} resident county wage levies, % gross`,
      false,
      100,
    );
    const city = input(
      local?.cityPercent,
      d.cityPercent,
      state === "NY" ? defaults.nyLocal.source : `${taxYear} resident city wage levies, % gross`,
      state === "NY",
      100,
    );
    const charges = {
      ...payroll(workers, state),
      county: cents((gross * county.value) / 100),
      city: cents((gross * city.value) / 100),
      sales: cents((spending.value * sales.value) / 100),
      property: cents(property.value),
      federalGas: cents(gallons * federal.fuel),
      stateGas: cents(gallons * d.gas.value),
    };
    const gaps: string[] = [];
    const inRange = agi >= wageStudy.minAgi && agi <= wageStudy.maxAgi;
    if (!inRange) gaps.push("Income outside pilot worksheets");
    const income = inRange ? federalTax(agi) : null;
    const stateIncome =
      state === "TX" ? 0 : !income ? null : state === "CA" ? californiaTax(agi) : newYorkTax(agi, income.federalEic);
    if (workers.some(w => w.traditional.value > 0) && agi <= federal.saverLimit) gaps.push("Saver’s credit");
    // The supported cases elect standard everywhere. Flag edits for which itemizing could win.
    // Schedule A worksheet line 6 uses a local table for NY and scales the state cell for CA and TX.
    const stateSalesTax = d.salesCells[band];
    const localTaxPerPercent = "localSalesCells" in d ? d.localSalesCells[band] : stateSalesTax / (100 * d.cellRate);
    const optionalSalesBound = stateSalesTax + localTaxPerPercent * d.maxLocalSalesPercent;
    const saltBound =
      charges.property +
      Math.max(
        charges.sales,
        optionalSalesBound,
        (stateIncome ?? 0) + charges.county + charges.city + charges.disability + charges.paidLeave,
      );
    const medical = Math.max(
      0,
      workers.reduce((s, w) => s + (w.afterTax ? w.premium.value : 0), 0) - agi * federal.medicalFloor,
    );
    if (
      saltBound + medical > federal.standard ||
      (state === "CA" && charges.property + medical > california.standard) ||
      (state === "NY" && charges.property + medical > newYork.standard)
    )
      gaps.push("Itemized election");
    const federalIncome = income ? income.federalBeforeCredits - income.federalEic : null;
    const subtotal = cents(
      Object.values(charges).reduce((s, n) => s + n, 0) + (stateIncome ?? 0) + (federalIncome ?? 0),
    );
    return {
      state,
      rates: { sales, county, city, property, stateGas: { ...d.gas, origin: "Default" } },
      charges,
      income,
      federalIncome,
      stateIncome,
      subtotal,
      total: gaps.length ? null : subtotal,
      gaps,
    };
  });
  return { workers, gross, agi, premiumPaid, quantities: { spending, homeValue, miles, efficiency }, gallons, bars };
}
