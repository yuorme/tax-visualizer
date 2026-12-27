// Independent source arithmetic. No application data or engine imports.
// Reads the reviewed research blocks and the #203 published federal ledger.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";

const root = path.resolve(import.meta.dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const blocks = code =>
  [...read(`docs/verification/196-history/${code}.md`).matchAll(/```yaml\n([\s\S]*?)```/g)]
    .filter(m => m[1].includes("seniorSupplements:"))
    .map(m => parse(m[1]).seniorSupplements);
const notes = Object.fromEntries("BC AB SK MB ON QC NB NS NL NT NU".split(" ").map(code => [code, blocks(code)]));
const rates = new Map(
  [...read("docs/verification/203-history/FED.md").matchAll(/^\| (20\d\d)-(\d\d)-01 \|(.+)$/gm)].map(m => [
    `${m[1]}-${(Number(m[2]) - 1) / 3}`,
    m[3]
      .split("|")
      .filter(s => s.trim())
      .map(s => Number(s.trim().replaceAll(",", ""))),
  ]),
);
export const money = n => Math.round((n + Number.EPSILON) * 100) / 100;
const floor = n => Math.floor(n + 1e-10);
export function federalMonthly(year, quarter, income, category) {
  const [s, c, st, ct, oas] = rates.get(`${year}-${quarter}`);
  const loss = (offset, step) => floor(Math.max(0, income - offset) / step);
  const singleTop = Math.max(0, st - loss(2000, 48));
  const coupleTop = Math.max(0, ct - loss(4000, 96));
  const neitherTop = Math.max(0, st - loss(4000, 96));
  const singleBasic = Math.max(0, s - st - loss(0, 24));
  const coupleBasic = Math.max(0, c - ct - loss(0, 48));
  const neitherBasic = Math.max(0, s - st - loss(Math.ceil(oas / 4) * 48, 48));
  const allowanceBasic = Math.max(0, c - ct - loss(Math.ceil(oas / 3) * 48, 48));
  if (category === "single")
    return { gis: money(singleBasic + singleTop), allowance: 0, basic: singleBasic, basicAllowance: 0 };
  if (category === "spouse-oas")
    return { gis: money(coupleBasic + coupleTop), allowance: 0, basic: coupleBasic, basicAllowance: 0 };
  if (category === "spouse-neither")
    return { gis: money(neitherBasic + neitherTop), allowance: 0, basic: neitherBasic, basicAllowance: 0 };
  const allowance = allowanceBasic + coupleTop + Math.max(0, oas - 3 * loss(0, 48));
  const protection = Math.max(0, neitherBasic + neitherTop - allowanceBasic - coupleTop - allowance);
  return {
    gis: money(allowanceBasic + coupleTop + protection),
    allowance: money(allowance),
    basic: allowanceBasic,
    basicAllowance: allowanceBasic + Math.max(0, oas - 3 * loss(0, 48)),
  };
}
const sip = [
  [270, 235, 10, 1.422, 1.518, 4.262],
  [300, 265, 15, 1.58, 1.715, 4.688],
  [330, 295, 15, 1.74, 1.91, 5.5],
  [360, 325, 15, 1.9, 2.1, 6.55],
];
export function gainsPeriod(year, quarter) {
  if (year === 2020 || year === 2024) {
    const doubled = year === 2020 && (quarter === 1 || quarter === 2);
    const expanded = year === 2024 && quarter >= 2;
    const y = year === 2020 ? [7392, 7392, 7392, 7392] : [8592, 8592, 8640, 8736];
    const o = year === 2020 ? y : [9456, 9456, 9504, 9648];
    return {
      maximum: doubled ? 166 : expanded ? 87 : 83,
      reduction: doubled ? 2 : expanded ? 0.5 : 1,
      youngerOffsets: [0, 0, y[quarter], y[quarter]],
      olderOffsets: [0, 0, o[quarter], o[quarter]],
    };
  }
  const q = notes.ON[{ 2019: 0, 2021: 1, 2022: 2, 2023: 3 }[year]][0].params;
  return { ...q.quarterly[quarter], reduction: q.reduction };
}
export function monthlyCash(year, code, month, category, income, age = 70) {
  const quarter = Math.floor((month - 1) / 3);
  const federal = federalMonthly(year, quarter, income, category);
  if (federal.gis <= 0) return [0, 0];
  const maximumFederal = federalMonthly(year, quarter, 0, category);
  if (code === "MB") {
    const q = notes.MB[0][0].params;
    const names = {
      single: "single",
      "spouse-oas": "couple",
      "spouse-neither": "neither",
      "spouse-allowance": "allowance",
    };
    const oas = rates.get(`${year}-${quarter}`)[4];
    const adjusted = category === "spouse-neither" ? Math.max(0, income - Math.ceil(oas / 4) * 48 - 47.99) : income;
    const cash = q[names[category]].findLast(([from]) => from <= adjusted)?.[1] ?? 0;
    return [cash, category === "spouse-allowance" ? cash : 0];
  }
  if (code === "BC") {
    const high = year >= 2022 || (year === 2021 && month >= 4);
    let maximum = category === "single" || category === "spouse-neither" ? (high ? 99.3 : 49.3) : high ? 110.25 : 60.25;
    let loss = maximumFederal.gis - federal.gis;
    let spouse = 0;
    if (category === "spouse-allowance") {
      loss =
        federalMonthly(year, quarter, 0, "spouse-oas").gis - federalMonthly(year, quarter, income, "spouse-oas").gis;
      spouse = Math.max(0, (high ? 99.83 : 49.83) - loss);
      if (spouse > 0) spouse = Math.max(1, spouse);
      loss = Math.max(0, loss - 100);
      maximum = high ? 110.25 : 60.25;
    }
    const amount = Math.max(0, maximum - loss);
    return [amount > 0 ? Math.max(1, amount) : 0, spouse];
  }
  if (code === "SK") {
    const period = Math.min(3, Math.max(0, year - 2021) + (year >= 2021 && year <= 2023 && month >= 7 ? 1 : 0));
    const [single, couple, minimum, sr, cr, nr] = sip[period];
    const loss =
      category === "spouse-allowance"
        ? Math.ceil((maximumFederal.basicAllowance - federal.basicAllowance) / 3 - 1e-9)
        : maximumFederal.basic - federal.basic;
    const amount = Math.max(
      0,
      (category === "spouse-oas" ? couple : single) -
        loss * (category === "spouse-oas" ? cr : category === "spouse-neither" ? nr : sr),
    );
    return [amount > 0 ? Math.max(minimum, amount) : 0, 0];
  }
  if (code === "ON") {
    const q = gainsPeriod(year, quarter),
      cat = ["single", "spouse-oas", "spouse-neither", "spouse-allowance"].indexOf(category);
    const offset = (age >= 75 ? q.olderOffsets : q.youngerOffsets)[cat];
    return [Math.max(0, q.maximum - floor(Math.max(0, income - offset) / (cat === 0 ? 24 : 48)) * q.reduction), 0];
  }
  if (code === "NT" || code === "NU")
    return [
      code === "NT" ? 196 : year <= 2020 ? 200 : 300,
      category === "spouse-allowance" && federal.allowance > 0 ? (code === "NT" ? 196 : year <= 2020 ? 200 : 300) : 0,
    ];
  return [0, 0];
}
export const ruleParams = (year, code) =>
  notes[code][code === "NL" ? Math.max(0, year - 2021) : code === "AB" || code === "QC" ? year - 2019 : 0];
export function albertaCash(year, people, couple) {
  const q = ruleParams(year, "AB")[0].params;
  const incomes = people.map(p =>
    Math.max(
      0,
      (p.oth ?? 0) +
        (p.ord ?? 0) +
        (p.selfEmployment ?? 0) +
        (p.cppQpp ?? 0) +
        (p.retirementIncome ?? []).reduce((a, r) => a + r.amount, 0) -
        (p.rrsp ?? 0) -
        Math.min(3600, p.ord ?? 0),
    ),
  );
  const amounts = people.map(() => 0);
  for (let month = 1; month <= 12; month++) {
    const eligible = people.map(p => p.oas && (p.age > 65 || (p.age === 65 && month >= (p.birthMonth ?? 13))));
    const count = eligible.filter(Boolean).length;
    const period = q.periods.findLast(p => p.from <= month);
    eligible.forEach((yes, i) => {
      if (!yes) return;
      const income = couple ? incomes.reduce((a, b) => a + b, 0) : incomes[i];
      const annual =
        (couple ? period.couple : period.single) - income * (couple ? period.coupleRate : period.singleRate);
      const monthly = Math.round(Math.max(0, annual / 12 / (couple ? count : 1)) * 1e4) / 1e4;
      const cents = Math.ceil(monthly * 100 - 1e-8) / 100;
      amounts[i] += cents > 0 ? Math.max(10, cents) : 0;
    });
  }
  return amounts.map(money);
}
export function ordinary(q, income, couple = false, kids = 0) {
  return Math.max(
    0,
    q.ordinaryBase +
      (couple ? q.ordinarySpouse : 0) +
      Math.min(q.ordinaryExtra, q.ordinaryExtraRate * Math.max(0, income - q.ordinaryExtraFrom)) +
      kids * q.ordinaryChild -
      q.ordinaryRate * Math.max(0, income - q.ordinaryThreshold),
  );
}
export function credit(year, code, ages, income, couple = false, kids = 0, liabilities = []) {
  const rules = ruleParams(year, code),
    q = rules.at(-1).params;
  if (code === "QC")
    return money(
      Math.max(
        0,
        ages.filter(a => a >= 70).length * q.maximum -
          q.rate * Math.max(0, income - (couple ? q.coupleThreshold : q.singleThreshold)),
      ),
    );
  if (code === "MB")
    return ages.some(a => a >= 65)
      ? money(
          Math.max(
            0,
            q.adult * ages.length + q.senior * ages.filter(a => a >= 65).length + q.child * kids - 0.01 * income,
          ),
        )
      : 0;
  if (code === "NS")
    return money(
      liabilities.reduce((s, n, i) => s + (ages[i] >= 65 && n > 0 ? Math.min(10000, Math.max(50, n)) : 0), 0),
    );
  assert.equal(code, "NL");
  if (!ages.some(a => a >= 65)) return 0;
  let total = 0,
    baseline = 0;
  q.schedules.forEach((s, i) => {
    const senior = ages.some(a => a >= (i === 0 ? 66 : 65))
      ? Math.max(0, s.maximum - 0.1166 * Math.max(0, income - s.threshold))
      : 0;
    const normal = ordinary(s, income, couple, kids);
    total += (senior + normal) / 4 < 10 ? (i === 1 ? senior + normal : 0) : (senior + normal) / 2;
    baseline += year === 2022 || year === 2023 ? (i === 1 ? normal : 0) : normal / 2;
  });
  return money(total - baseline);
}

export function actualMonths(year, people, couple, incomes) {
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const oas = people.map(p => p.oas && (p.age > 65 || (p.age === 65 && month > p.birthMonth)));
    const allowance = people.map(
      p =>
        p.allowance &&
        couple &&
        (p.age > 60 || (p.age === 60 && month > p.birthMonth)) &&
        (p.age < 65 || (p.age === 65 && month <= p.birthMonth)),
    );
    return people.map((p, i) => {
      const category = !couple
        ? "single"
        : oas[1 - i]
          ? "spouse-oas"
          : allowance[1 - i]
            ? "spouse-allowance"
            : "spouse-neither";
      const r = federalMonthly(year, Math.floor((month - 1) / 3), incomes[month - 1], category);
      return {
        category: p.gis && oas[i] ? category : null,
        income: incomes[month - 1],
        gis: p.gis && oas[i] ? r.gis : 0,
        allowance:
          allowance[i] && oas[1 - i] && people[1 - i].gis
            ? federalMonthly(year, Math.floor((month - 1) / 3), incomes[month - 1], "spouse-allowance").allowance
            : 0,
        protection: 0,
      };
    });
  });
}
export function annualCash(year, code, people, couple, incomes) {
  if (code === "NU" && year === 2021) return people.map(() => 0);
  if (code === "AB") return albertaCash(year, people, couple);
  const rows = actualMonths(year, people, couple, incomes),
    amounts = people.map(() => 0);
  if (code === "NB") {
    const previous = actualMonths(
      year,
      people.map(p => ({ ...p, age: p.age - 1 })),
      couple,
      incomes,
    );
    const i = people.findIndex((_, i) => previous.some(row => row[i].gis + row[i].allowance > 0));
    if (i >= 0) amounts[i] = 400;
    return amounts;
  }
  if (code === "MB") {
    const q = notes.MB[0][0].params;
    if (!people.some(p => p.oas || p.gis || p.allowance)) {
      const income = people.reduce((s, p) => s + (p.oth ?? 0), 0);
      return people.map(p => {
        if (p.age < 55 || p.age >= 65 || income > (couple ? 16207.20 : 9722.40)) return 0;
        const quarters = [3, 6, 9, 12].filter(m => p.age > 55 || m >= p.birthMonth).length;
        return money(
          ((q[couple ? "juniorCouple" : "juniorSingle"].findLast(([from]) => from <= income)?.[1] ?? 0) * quarters) / 4,
        );
      });
    }
    for (let quarter = 0; quarter < 4; quarter++)
      rows[quarter * 3].forEach((row, i) => {
        if (!row.category || !row.gis) return;
        const names = {
          single: "single",
          "spouse-oas": "couple",
          "spouse-neither": "neither",
          "spouse-allowance": "allowance",
        };
        const oas = rates.get(`${year}-${quarter}`)[4];
        const income =
          row.category === "spouse-neither" ? Math.max(0, row.income - Math.ceil(oas / 4) * 48 - 47.99) : row.income;
        const payment = q[names[row.category]].findLast(([from]) => from <= income)?.[1] ?? 0;
        amounts[i] += payment;
        if (row.category === "spouse-allowance") amounts[1 - i] += payment;
      });
  } else
    rows.forEach((row, m) =>
      row.forEach((r, i) => {
        if (!r.category || !r.gis) return;
        const age = people[i].age - (people[i].age === 75 && m + 1 <= people[i].birthMonth ? 1 : 0);
        const [cash, partner] = monthlyCash(year, code, m + 1, r.category, r.income, age);
        amounts[i] += cash;
        if (partner && couple) amounts[1 - i] += partner;
      }),
    );
  return amounts.map(money);
}

export function generate(year) {
  const monthly = [],
    annual = [],
    credits = [];
  const categories = ["single", "spouse-oas", "spouse-neither", "spouse-allowance"];
  for (const code of ["BC", "SK", "MB", "ON", "NT", ...(year === 2021 ? [] : ["NU"])])
    for (const month of code === "MB" ? [1, 4, 7, 10] : [1, 3, 4, 6, 7, 9, 10, 12])
      for (const category of categories) {
        const edge = category === "single" ? 24 : 48;
        const incomes = new Set([0, edge - 0.01, edge, edge + 0.01, 12000, 50000]);
        if (code === "ON") {
          const q = gainsPeriod(year, Math.floor((month - 1) / 3));
          const cat = categories.indexOf(category),
            offset = q.youngerOffsets[cat];
          for (const e of [offset + edge, offset + (edge * q.maximum) / q.reduction])
            for (const d of [-0.01, 0, 0.01]) incomes.add(e + d);
        }
        if (code === "MB") {
          const q = notes.MB[0][0].params;
          const table =
            q[
              {
                single: "single",
                "spouse-oas": "couple",
                "spouse-neither": "neither",
                "spouse-allowance": "allowance",
              }[category]
            ];
          const offset =
            category === "spouse-neither"
              ? Math.ceil(rates.get(`${year}-${Math.floor((month - 1) / 3)}`)[4] / 4) * 48 + 47.99
              : 0;
          for (const [from] of table)
            for (const d of [-0.01, 0, 0.01]) if (from + offset + d >= 0) incomes.add(money(from + offset + d));
        }
        if (code === "BC" || code === "SK") {
          // Exhaustively locate the positive floor and first zero in $24/$48 income bands.
          let last,
            minimum = Infinity;
          for (let income = 0; income < 60000; income += edge) {
            const value = monthlyCash(year, code, month, category, income)[0];
            if (value > 0) {
              last = income;
              minimum = Math.min(minimum, value);
            }
          }
          for (const e of [last, last + edge])
            for (const d of [-0.01, 0, 0.01]) if (e !== undefined && e + d >= 0) incomes.add(e + d);
          assert.ok(minimum > 0 && minimum < Infinity);
        }
        for (const income of incomes)
          for (const age of code === "ON" ? [70, 75, 76] : [70]) {
            const federal = federalMonthly(year, Math.floor((month - 1) / 3), income, category);
            const expected = monthlyCash(year, code, month, category, income, age === 75 && month <= 6 ? 74 : age).map(
              money,
            );
            monthly.push({
              id: `${year}-${code}-${month}-${category}-${income}-${age}`,
              code,
              month,
              category,
              income,
              age,
              federal: { gis: federal.gis, allowance: federal.allowance },
              expected,
            });
          }
      }
  for (const code of "BC SK MB ON AB NB NT NU".split(" ")) {
    if (code === "NU" && year === 2021) continue;
    for (const category of categories)
      for (const income of [0, 1000, 12000, 50000]) {
        const people = [{ age: 70, birthMonth: 6, oas: true, gis: true, oth: income }];
        if (category !== "single")
          people.push(
            category === "spouse-oas"
              ? { age: 70, birthMonth: 6, oas: true, gis: true }
              : category === "spouse-allowance"
                ? { age: 62, birthMonth: 6, allowance: true }
                : { age: 62, birthMonth: 6 },
          );
        const expected = annualCash(year, code, people, people.length === 2, Array(12).fill(income));
        annual.push({ id: `${year}-${code}-${category}-${income}`, code, people, expected });
      }
  }
  for (const code of ["BC", "SK", "ON"])
    for (const birthMonth of [3, 4, 6, 7, 12]) {
      const people = [{ age: 65, birthMonth, oas: true, gis: true, oth: 0 }];
      annual.push({
        id: `${year}-${code}-birthday-${birthMonth}`,
        code,
        people,
        expected: annualCash(year, code, people, false, Array(12).fill(0)),
      });
    }
  for (const couple of [false, true])
    for (const period of notes.AB[year - 2019][0].params.periods)
      for (const cutoff of [
        (couple ? period.couple : period.single) / (couple ? period.coupleRate : period.singleRate),
      ])
        for (const delta of [-1, 0, 1]) {
          const people = [{ age: 70, birthMonth: 6, oas: true, oth: cutoff + delta }];
          if (couple) people.push({ age: 70, birthMonth: 6, oas: true });
          annual.push({
            id: `${year}-AB-cutoff-${period.from}-${couple}-${delta}`,
            code: "AB",
            people,
            expected: albertaCash(year, people, couple),
          });
        }
  for (const couple of [false, true])
    for (const age of [54, 55, 64, 65])
      for (const income of couple ? [14479.2, 14479.21, 16255.2, 16255.21] : [8930.4, 8930.41, 9746.4, 9746.41]) {
        const people = [{ age, birthMonth: 6, oth: income }];
        if (couple) people.push({ age, birthMonth: 6 });
        annual.push({
          id: `${year}-MB-junior-${couple}-${age}-${income}`,
          code: "MB",
          people,
          expected: annualCash(year, "MB", people, couple, Array(12).fill(income)),
        });
      }
  for (const code of ["QC", "MB", "NL", "NS"])
    for (const couple of [false, true])
      for (const age of code === "QC" ? [69, 70] : [64, 65, 66]) {
        const ages = couple ? [age, age] : [age];
        const q = ruleParams(year, code).at(-1).params;
        const boundaries =
          code === "QC"
            ? [
                q.singleThreshold,
                q.coupleThreshold,
                q.singleThreshold + q.maximum / q.rate,
                q.coupleThreshold + (2 * q.maximum) / q.rate,
              ]
            : code === "MB"
              ? [30800, 61600]
              : code === "NL"
                ? [
                    29402,
                    35000,
                    ...q.schedules.flatMap(s => [
                      s.threshold + s.maximum / 0.1166,
                      (s.ordinaryBase +
                        s.ordinaryExtra +
                        (couple ? s.ordinarySpouse : 0) +
                        s.maximum +
                        0.1166 * s.threshold +
                        0.09 * 40000 -
                        40) /
                        (0.1166 + 0.09),
                    ]),
                  ]
                : [0, 49.99, 50, 10000, 10000.01];
        for (const edge of boundaries)
          for (const delta of [-0.01, 0, 0.01]) {
            const income = Math.max(0, edge + delta),
              liabilities = code === "NS" ? ages.map(() => income) : [];
            credits.push({
              id: `${year}-${code}-${ages.join("-")}-${income}`,
              code,
              ages,
              income,
              couple,
              liabilities,
              expected: credit(year, code, ages, income, couple, 0, liabilities),
            });
          }
      }
  for (const code of ["QC", "MB", "NL"]) {
    const ages = code === "QC" ? [70, 65] : [66, 64];
    for (const income of [0, 25000, 35000, 50000])
      credits.push({
        id: `${year}-${code}-one-senior-${income}`,
        code,
        ages,
        income,
        couple: true,
        liabilities: [],
        expected: credit(year, code, ages, income, true),
      });
  }
  const unique = rows => [...new Map(rows.map(r => [r.id, r])).values()];
  return {
    source: "Independent reviewed-note arithmetic in docs/verification/220-history/calculate.mjs",
    year,
    monthlyColumns: [
      "province",
      "month",
      "federal category",
      "income",
      "age",
      "GIS",
      "Allowance",
      "recipient",
      "partner",
    ],
    monthly: monthly.map(c => [
      c.code,
      c.month,
      c.category,
      c.income,
      c.age,
      c.federal.gis,
      c.federal.allowance,
      ...c.expected,
    ]),
    annual: unique(annual),
    credits: unique(credits),
  };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (let year = 2019; year <= 2024; year++) {
    const file = path.join(root, `tests/golden/features/senior-supplements-history/${year}.json`);
    const expected = generate(year);
    if (process.argv.includes("--write")) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(expected), { flag: "wx" });
    } else assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), expected);
    console.log(
      `${year}: ${expected.monthly.length} monthly, ${expected.annual.length} annual, ${expected.credits.length} credit cases verified`,
    );
  }
}
