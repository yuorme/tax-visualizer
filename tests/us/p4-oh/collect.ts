import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ohioLocalSchedulesSchema } from "../../../src/us/data/schema.ts";
export const root = path.resolve(import.meta.dirname, "../../..");
export const destination = path.join(root, "data/us/2026/local/oh");
const sourceDirectory = path.join(root, "docs/verification/2026/sources");
export const extract = (name: string) => fs.readFileSync(path.join(sourceDirectory, `p420-${name}.txt`), "utf8");
export const body = (name: string) =>
  extract(name)
    .split(`${"=".repeat(80)}\n\n`)[1]
    .trim();
const source = (name: string) => `p420-${name}`;
const yearPeriod = { from: "2026-01-01", through: "2026-12-31" };
type PopulationRow = [string, string, string, string, number];
type GeographyRow = [string, string, string, number, number, string, string[]];
export type Geography = {
  originalUrls: Record<string, string>;
  originalSha256: Record<string, string>;
  groups: GeographyRow[];
  nearestSchool: [string, number, string, number][];
  jeddFeatures: { jedd_id: number; name: string; active: string }[];
  jeddBlockCounts: Record<string, [number, number, number]>;
};
export const geography = JSON.parse(body("geography")) as Geography;
export const population = (JSON.parse(body("population")) as { rows: PopulationRow[] }).rows;
const date = (raw: string) => `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
const normalizeName = (name: string) =>
  name
    .toUpperCase()
    .replace(/\s+(CITY|VILLAGE)( MUNICIPAL)? ((INCOME )?TAX( DIV(ISIO(N)?)?)?|DIVISION OF TAXATION)$/, "")
    .replace(/\s+(MUNICIPAL )?INCOME TAX( DIV(ISIO(N)?)?)?$/, "")
    .replace(/^ST\./, "SAINT")
    .replace(/^DE GRAFF$/, "DEGRAFF")
    .replace(/\s+/g, " ")
    .trim();
const fraction = (percent: number) => Number(`${percent}e-2`);
type Credit = { name: string; taxPercent: number; factor: number; limit: number; source: string; estimated: boolean };
export function creditRows(): Credit[] {
  const cells = JSON.parse(body("rita-credits")) as string[];
  const rows: Credit[] = [];
  const numeric = (s: string) => parseFloat(s.replace(/<[^>]+>/g, ""));
  for (let i = 5; i < cells.length; i += 5) {
    const name = cells[i].match(/title="([^"]+)"/)?.[1];
    if (name)
      rows.push({
        name,
        taxPercent: numeric(cells[i + 2]),
        factor: fraction(numeric(cells[i + 3])),
        limit: fraction(numeric(cells[i + 4])),
        source: "rita-credits",
        estimated: false,
      });
  }
  for (const line of body("cca-credits")
    .split("Municipality | Must file | Tax Rate | Tax Credit | Credit Limit")[1]
    .split("\n")) {
    const cell = line.split(" | ");
    if (cell.length !== 5 || !/^[\d*]/.test(cell[3]) || cell[0].includes("**")) continue;
    rows.push({
      name: cell[0],
      taxPercent: parseFloat(cell[2]),
      factor: cell[3] === "*" ? 1 : fraction(parseFloat(cell[3])),
      limit: fraction(parseFloat(cell[4])),
      source: "cca-credits",
      estimated: false,
    });
  }
  const roster = JSON.parse(body("columbus-roster")) as { rows: [string, string, number, number, number][] };
  rows.push(
    ...roster.rows.map(([name, , taxPercent, factor, limit]) => ({
      name,
      taxPercent,
      factor: fraction(factor),
      limit: fraction(limit),
      source: "columbus-roster",
      estimated: true,
    })),
  );
  return rows;
}
export const rateRows = (name: string) =>
  body(name)
    .split(/\r?\n/)
    .map(row => row.split(","))
    .filter(row => /^\d{8}$/.test(row[0]) && row[0] <= "20261231" && row[1] >= "20260101");

// Finder retains historical place codes for these two municipalities. The name join is an estimate.
const currentPlace: Record<string, string> = { "81942": "81935", "83111": "83090" };
const authoritySources: Record<string, string> = {
  "29932": "germantown-rate",
  "56588": "north-hampton-rate",
  "74748": "stockport-rate",
  "81718": "washington-rate",
  "76582": "indian-hill-2026",
  "86492": "woodville-rate",
};
const municipalitySource = (code: string) => authoritySources[code] ?? "municipal-rates";

export function collect() {
  const municipalRows = rateRows("municipal-rates").map(row =>
    row[2] === "76582" ? ["20260101", row[1], row[2], row[3], ".00500"] : row,
  );
  // Stockport is absent from the current Finder roster. Use the RITA member profile.
  municipalRows.push(["20230701", "99991231", "74748", "STOCKPORT", ".01000"]);
  municipalRows.sort((a, b) => a[2].localeCompare(b[2]));
  const schoolRows = rateRows("school-rates");
  const jeddRows = rateRows("jedd-rates");
  assert(schoolRows.every(row => row[0] <= "20260101" && row[1] >= "20261231"));
  const municipalities = new Map(municipalRows.map(row => [currentPlace[row[2]] ?? row[2], row]));
  const schools = new Map(schoolRows.map(row => [row[3], row]));
  assert.equal(municipalities.size, municipalRows.length);
  assert.equal(schools.size, schoolRows.length);
  const nameByPlace = new Map(population.filter(row => row[0] === "162").map(row => [row[2], row[3]]));
  const credits = creditRows();
  const creditFor = (row: string[]) => {
    const name =
      ({ "81718": "Washington Court House", "81942": "Waverly", "83111": "West Carrollton" } as Record<string, string>)[
        row[2]
      ] ?? row[3];
    return credits.find(
      c =>
        normalizeName(c.name) === normalizeName(name) ||
        c.name.toUpperCase().replace(/ INCOME TAX$/, "") === name.toUpperCase(),
    );
  };
  const jeddById = new Map(jeddRows.map(row => [row[2], row]));
  const published = (...names: string[]) => ({
    sources: names.map(source),
    vintage: "2026",
    basis: "published",
    estimated: false,
  });
  const derived = (derivation: string, ...names: string[]) => ({
    ...published(...names),
    basis: "derived",
    estimated: true,
    derivation,
  });
  const effective = (r: string[]) => ({ from: date(r[0]), through: date(r[1]) });
  const schoolTable: Record<string, unknown> = {};
  for (const [id, r] of schools) {
    const rate = Number(r[5]);
    schoolTable[id] = {
      name: r[4],
      rate,
      effective: effective(r),
      base: !rate ? "no-tax" : r[4].includes("EARNED INC") ? "earned-income" : "traditional",
      evidence: published("school-rates", "school-list", "school-bases"),
    };
  }
  schoolTable["7105"] = {
    name: "Southeastern LSD (Ross)",
    rate: 0,
    effective: yearPeriod,
    base: "no-tax",
    evidence: derived(
      "Finder ends this levy in 2004 and the 2026 taxing list omits it. Assume zero throughout 2026.",
      "school-rates",
      "school-list",
    ),
  };
  schoolTable["9999"] = {
    name: "Not a School District",
    rate: 0,
    effective: yearPeriod,
    base: "no-tax",
    evidence: derived(
      "Map LEA 99997 outside district boundaries to zero throughout 2026.",
      "school-boundaries",
      "geography",
    ),
  };
  const municipalTable: Record<string, unknown> = {};
  for (const [place, name] of nameByPlace) {
    const r = municipalities.get(place);
    if (!r) {
      const matches = credits.filter(
        c => normalizeName(c.name) === normalizeName(name.replace(/ (city|village)$/i, "")),
      );
      assert(!matches.some(c => c.taxPercent > 0), name);
      municipalTable[place] = {
        name,
        rate: 0,
        effective: yearPeriod,
        base: "no-tax",
        credit: null,
        evidence:
          place === "04720"
            ? published("beavercreek-zero")
            : derived(
                "Assume zero for 2026 after checking place code and name across Finder, RITA, CCA and Columbus. No positive match, local confirmation unresolved.",
                "population",
                "municipal-rates",
                "rita-credits",
                "cca-credits",
                "columbus-roster",
              ),
      };
      continue;
    }
    const code = r[2],
      rate = Number(r[4]),
      hill = code === "76582";
    const candidate = creditFor(r);
    // #420: Some Columbus entries appear to mix percentage-of-tax and percentage-of-wages
    // columns (Granville, for example). Do not supply a usable factor from ambiguous pairs.
    const ambiguous =
      candidate?.estimated &&
      ((candidate.factor > 0 && candidate.factor < 0.1) ||
        (candidate.factor === 0) !== (candidate.limit === 0) ||
        candidate.limit > rate);
    const c = ambiguous ? undefined : candidate;
    const noCredit = hill ? "indian-hill-base" : code === "86492" ? "woodville-rate" : undefined;
    const credit = noCredit
      ? { factor: 0, cap: 0, evidence: published(noCredit, "jedd-credit-law") }
      : !rate || !c
        ? null
        : {
            factor: c.factor,
            cap: c.limit,
            evidence: c.estimated
              ? derived(
                  "Carry Columbus roster credit and cap forward to 2026 pending local confirmation.",
                  c.source,
                  "jedd-credit-law",
                )
              : published(c.source, "jedd-credit-law"),
          };
    municipalTable[code] = {
      name: r[3],
      rate,
      effective: effective(r),
      base: !rate ? "no-tax" : hill ? "ohio-agi" : "qualifying-wages",
      credit,
      evidence: published(
        municipalitySource(code),
        ...(authoritySources[code] && code !== "74748" ? ["municipal-rates"] : []),
        hill ? "indian-hill-base" : "municipal-bases",
        ...(ambiguous ? ["columbus-roster"] : []),
        ...(code === "16700" ? ["columbus-roster"] : []),
      ),
    };
  }
  const polygons = new Set(geography.jeddFeatures.map(r => String(r.jedd_id)));
  const workplaces = Object.fromEntries(
    jeddRows.map(r => [
      r[2],
      {
        name: r[3],
        rate: fraction(Number(r[4])),
        effective: effective(r),
        base: "qualifying-wages",
        hasBoundary: polygons.has(r[2]),
        evidence: published("jedd-rates", "jedd-law", "municipal-bases", "jedd-boundaries"),
      },
    ]),
  );
  const areas: Record<string, unknown> = {};
  for (const [, county, , , total] of population.filter(r => r[0] === "050")) {
    const parts = new Map(
      population.filter(r => r[0] === "157" && r[1] === county && r[2] !== "99990").map(r => [r[2], r[4]]),
    );
    parts.set("99999", total - [...parts.values()].reduce((a, b) => a + b, 0));
    const groups = geography.groups.filter(
      r => r[0] === county && !(county === "155" && r[1] === "88000" && r[2] !== "7807"),
    );
    for (const place of new Set(groups.map(r => r[1]))) {
      const rows = groups.filter(r => r[1] === place);
      const n = parts.get(place);
      assert(n !== undefined);
      const sum = rows.reduce((s, r) => s + r[4], 0);
      assert(sum || !n || rows.length === 1);
      const shares = rows
        .map(([, , school, , weight, , ids]) => {
          assert(ids.length <= 1);
          const workplace = ids[0] ?? null;
          const id = `oh-${county}-p${place}-s${school}${workplace ? `-j${workplace}` : ""}`;
          return {
            id,
            school,
            workplace,
            count: sum ? Math.floor((n * weight) / sum) : n,
            remainder: sum ? (n * weight) % sum : 0,
          };
        })
        .sort((a, b) => b.remainder - a.remainder || a.id.localeCompare(b.id));
      const extra = n - shares.reduce((s, r) => s + r.count, 0);
      shares.forEach(({ id, school, workplace, count }, i) => {
        assert(!areas[id]);
        areas[id] = {
          residents: count + Number(i < extra),
          school,
          municipal: place === "99999" ? null : (municipalities.get(place)?.[2] ?? place),
          workplace,
        };
      });
    }
  }
  return ohioLocalSchedulesSchema.parse({
    year: 2026,
    jurisdiction: "US-OH",
    schools: schoolTable,
    municipalities: municipalTable,
    workplaces,
    unmatchedBoundaries: [...polygons].filter(id => !jeddById.has(id)).sort(),
    retirement: {
      qualifyingWages: "exclude-pensions",
      evidence: published("municipal-bases"),
      indianHill: {
        fullDeduction: ["STRS", "OPERS", "OP&F", "SERS", "RSCC"],
        otherRequiresOhioRetirementCreditEligibility: true,
        otherMaximumUsd: 4000,
        evidence: derived(
          "Carry 2025 Indian Hill lines 4a and 4b forward to 2026. Deduct only amounts included in Ohio AGI.",
          "indian-hill-instructions",
        ),
      },
    },
    population: {
      total: population.find(r => r[0] === "040")?.[4],
      areas,
      evidence: derived(
        "Proxy 2026 with Vintage 2025 county-place totals. Split by 2020 block populations using largest remainders, same work and home point, nearest school for boundary misses, Girard for the one Youngstown residual and two legacy place joins by name. See p4-oh.md.",
        "population",
        "geography",
        "school-boundaries",
        "jedd-boundaries",
        "municipal-rates",
        "census-layout",
        "census-block-layout",
      ),
    },
  });
}

// Keep one row per ID so individual levy changes remain reviewable.
function table(rows: Record<string, unknown>) {
  return `{\n${Object.entries(rows)
    .map(([id, row]) => `    ${JSON.stringify(id)}: ${JSON.stringify(row)}`)
    .join(",\n")}\n  }`;
}
if (import.meta.main) {
  const {
    population: { areas, ...population },
    schools,
    municipalities,
    workplaces,
    ...other
  } = collect();
  const text = [
    JSON.stringify(other, null, 2).slice(0, -2),
    `  "population": {${JSON.stringify(population).slice(1, -1)}, "areas": ${table(areas)}}`,
    `  "schools": ${table(schools)}`,
    `  "municipalities": ${table(municipalities)}`,
    `  "workplaces": ${table(workplaces)}`,
  ].join(",\n");
  fs.writeFileSync(path.join(destination, "schedules.json"), `${text}\n}\n`);
}
