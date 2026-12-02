// 2026 only. Sources, worksheet lines and reproductions are in docs/verification/2026/us/p1.md.
// USD, annual wages; tax schedules contain [lower bound, tax at bound, marginal rate].
export const taxYear = 2026;

export const federal = {
  standard: 32200,
  schedule: [
    [0, 0, 0.1],
    [24800, 2480, 0.12],
    [100800, 11600, 0.22],
  ],
  // Draft Pub 1040, MFJ. Below $100k, tax is evaluated at the published band midpoint.
  table: {
    estimated: true,
    end: 100000,
    smallBands: [
      [0, 5],
      [5, 15],
      [15, 25],
      [25, 50],
    ],
    narrowEnd: 3000,
    narrowWidth: 25,
    width: 50,
  },
  // The spike covers the last two childless EIC cells and the ineligible range.
  eic: { estimated: true, lower: 26750, lastCell: 26800, end: 26820, penultimateCredit: 3, lastCredit: 1 },
  medicalFloor: 0.075,
  saverLimit: 80500,
  deferralLimit: 24500,
  ssCap: 184500,
  ssRate: 0.062,
  medicare: 0.0145,
  additionalMedicare: 0.009,
  jointMedicareThreshold: 250000,
  fuel: 0.184,
};

export const california = {
  standard: 11800,
  personalCredits: 316,
  sdi: 0.013,
  schedule: [
    [0, 0, 0.01],
    [22912, 229.12, 0.02],
    [54314, 857.16, 0.04],
    [85722, 2113.48, 0.06],
    [118996, 4109.92, 0.08],
  ],
  table: { width: 100, end: 100000, finalBandCenter: 99975 },
  // 2025 FTB 3514, childless column starting at $26,751. Carry both cells and eligibility forward.
  eic: {
    estimated: true,
    first: 26751,
    width: 50,
    credits: [
      57, 56, 56, 55, 55, 54, 54, 54, 53, 53, 52, 52, 51, 51, 50, 50, 49, 49, 48, 48, 48, 47, 47, 46, 46, 45, 45, 44,
      44, 43, 43, 43, 42, 42, 41, 41, 40, 40, 39, 39, 38, 38, 37, 37, 37, 36, 36, 35, 35, 34, 34, 33, 33, 33, 32, 32,
      31, 31, 30, 30, 29, 29, 28, 28, 27, 27, 26, 26, 26, 25, 25, 24, 24, 23, 23, 22, 22, 21, 21, 20, 20, 20, 19, 19,
      18, 18, 17, 17, 16, 16, 15, 15, 15, 14, 14, 13, 13, 12, 12, 11, 11, 10, 10, 9, 9, 9, 8, 8, 7, 7, 6, 6, 5, 5, 4, 4,
      4, 3, 3, 2, 2, 1, 1,
    ],
  },
};

export const newYork = {
  // IT-2105-I estimated payment schedule; replace the below-$65k route with the final resident table.
  estimated: true,
  standard: 16050,
  schedule: [
    [0, 0, 0.039],
    [17150, 669, 0.044],
    [23600, 953, 0.0515],
    [27900, 1174, 0.054],
  ],
  recaptureStart: 107650,
  recaptureWidth: 50000,
  recaptureRate: 0.054,
  // 2025 IT-201-I line 40, household credit Table 2, column 2, carried forward for this slice.
  householdCredits: [
    [28000, 45],
    [32000, 25],
  ],
  eicRate: 0.3,
  leaveRate: 0.00432,
  leaveCap: 411.91,
  disabilityRate: 0.005,
  weeklyDisabilityCap: 0.6,
  weeks: 52,
};

// Synthetic scope: two nondependent, childless W-2 owners aged 37 and 35; no other income or eligible expenses.
export const wageStudy = { minAgi: 26751, maxAgi: 150000 };

export const defaults = {
  premium: { estimated: true, source: "KFF 2026 EHBS, annual USD, family employee share", family: 7471 },
  efficiency: { estimated: true, source: "NRCan 2023, Canadian 2026 Driving proxy, L/100 km", value: 9 },
  housing: { estimated: true, source: "ACS 2025 1-year, B25077 USD and B25090/B25082" },
  distance: { estimated: true, source: "FHWA 2024 VM-2 × VM-4 / DL-201, miles per licensed adult" },
  spending: {
    estimated: true,
    source: "IRS 2025 Schedule A, family size 2 USD / 2025 heading rate",
    incomeFloors: [
      0, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000, 120000, 140000, 160000, 180000, 200000, 225000,
      250000, 275000, 300000,
    ],
  },
  sales: { estimated: true, source: "Tax Foundation Jan 1 2026, combined percent of spending" },
  nyLocal: {
    estimated: true,
    source: "NY 2026 IT-2105-I, IT-201 school credits, Census V2025; percent of gross pay",
    cityPercent: (100 * (8584629 * 2201 + 212603 * 563)) / (20002427 * 75000),
  },
};

export const states = {
  TX: {
    medianValue: 318100,
    ownerRate: 36455740200 / 2927719252700,
    miles: 13835,
    salesPercent: 8.2,
    countyPercent: 0,
    cityPercent: 0,
    gas: { value: 0.2, estimated: false, source: "Texas 2026 motor fuels tax, USD/US gal" },
    cellRate: 0.0625,
    maxLocalSalesPercent: 2,
    salesCells: [
      452, 624, 708, 778, 839, 893, 942, 987, 1029, 1084, 1155, 1219, 1277, 1331, 1387, 1447, 1502, 1555, 1854,
    ],
  },
  CA: {
    medianValue: 770700,
    ownerRate: 54829879700 / 7787652183800,
    miles: 10139,
    salesPercent: 8.99,
    countyPercent: 0,
    cityPercent: 0,
    gas: {
      value: (0.612 * 181 + 0.634 * 184) / 365 + 0.02,
      estimated: true,
      source: "CDTFA L-1025 and UST fee, 2026 day-weighted USD/US gal",
    },
    cellRate: 0.0725,
    maxLocalSalesPercent: 5.25,
    salesCells: [
      476, 650, 734, 805, 866, 921, 970, 1015, 1056, 1110, 1180, 1243, 1301, 1355, 1410, 1469, 1522, 1574, 1867,
    ],
  },
  NY: {
    medianValue: 470900,
    ownerRate: 33388878200 / 2737130199700,
    miles: 8824,
    salesPercent: 8.54,
    countyPercent: 0,
    cityPercent: defaults.nyLocal.cityPercent,
    gas: { value: 0.241774, estimated: false, source: "EIA Jan/July 2026, NY PT-101 and spill fees, USD/US gal" },
    cellRate: 0.04,
    maxLocalSalesPercent: 4.875,
    // Largest applicable NY optional local cell at 1%, family size two (2025 Schedule A, Table B).
    localSalesCells: [82, 112, 125, 136, 146, 154, 162, 170, 177, 186, 196, 206, 215, 223, 232, 238, 250, 258, 295],
    salesCells: [274, 379, 431, 473, 511, 544, 575, 602, 628, 661, 705, 744, 780, 813, 848, 885, 919, 952, 1136],
  },
};

export const units = { kmPerMile: 1.609344, litresPerUsGallon: 3.785411784 };
