// The issue #259 audit couple and its zero-pension control. The Quebec profile shows both
// elections and uses a foreign dividend so the base objective also exercises the joint search.
const common = {
  v: 3,
  year: 2026,
  home: "ON",
  dest: "QC",
  adults: 2,
  spouse: true,
  kids: 0,
  spend: 0,
  km: 0,
  tenure: "rent",
  rent: 0,
  useCredits: true,
  useBpa: true,
  whRate: 0.15,
  tab: "income",
  retirement: [
    { birthYear: 1958, birthMonth: 1 },
    { birthYear: 1958, birthMonth: 1 },
  ],
  people: [
    { ord: 0, oth: 80000, retirementIncome: [{ type: "rppLifetime", amount: 2000 }] },
    { ord: 0, oth: 0 },
  ],
};

export const BASE_TRIALS = 5;
export const profiles = [
  { name: "income", state: common, selector: "#income", values: [100, 101, 102, 103, 104] },
  {
    name: "driving",
    state: { ...common, tab: "driving" },
    selector: "#km",
    values: [1000, 2000, 3000, 4000, 5000],
  },
  {
    name: "Quebec pension couple",
    state: { ...common, home: "QC", dest: "ON", people: [{ ...common.people[0], fd: 1000 }, common.people[1]] },
    selector: "#income",
    values: [100, 101, 102, 103, 104],
  },
];
