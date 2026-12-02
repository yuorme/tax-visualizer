// Collector normalization only. Tax/default arithmetic stays in the unchanged P3a derivation CLI.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { localInput } from "../../../scripts/us/derive/local-income.ts";
import { programSetSchema, sourcesSchema } from "../../../src/us/data/schema.ts";

export const root = path.resolve(import.meta.dirname, "../../..");
export const destination = path.join(root, "data/us/2026/local/oh");
const sourceDirectory = path.join(root, "docs/verification/2026/sources");
export const extract = (name: string) => fs.readFileSync(path.join(sourceDirectory, `p4-oh-${name}.txt`), "utf8");
export const body = (name: string) =>
  extract(name)
    .split(`${"=".repeat(80)}\n\n`)[1]
    .trim();
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const source = (name: string) => `p4-oh-${name}`;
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

const vintage: Record<string, string> = {
  "beavercreek-zero": "2026-12-02",
  "cca-credits": "2026 table",
  "columbus-roster": "current roster retrieved 2026-12-02; older effective dates carried forward",
  "indian-hill-2026": "2026 enacted rate; January 2026 bulletin page 3",
  "indian-hill-base": "current resident tax instructions; retrieved 2026-12-02",
  "indian-hill-instructions": "2025 form published2026; Ohio-AGI basis carried forward",
  "jedd-boundaries": "active polygons retrieved 2026-12-02",
  "jedd-credit-law": "2000 law in force for 2026",
  "rita-credits": "2026",
  "school-senior-credit": "1989 law in force for 2026",
  "woodville-rate": "2026 ordinance 1-2026, effective July 1",
  benchmark: "2026 benchmark; 2025 frozen exemption and rounding instruction",
  "budget-freeze": "2025 HB96 enacted for 2026",
  "census-block-layout": "2020",
  "census-layout": "2025",
  "clayton-2026": "2026",
  "exemptions-2025": "2025",
  "exemptions-law": "2025 law effective for 2026",
  "finder-help": "2026-12-02",
  geography: "2020 blocks; 2025 places; Ohio school GIS retrieved 2026-12-02",
  "germantown-rate": "2026",
  "jedd-law": "2021 law in force for 2026",
  "jedd-rates": "2026",
  "municipal-bases": "2025 law in force for 2026",
  "municipal-rates": "2026",
  "municipal-withholding": "2016 law in force for 2026",
  population: "2025",
  "north-hampton-rate": "2026",
  premiums: "2026",
  "rita-2026": "2026",
  "school-bases": "2026",
  "school-boundaries": "2026-12-02",
  "school-list": "2026 revision 3/26",
  "school-rates": "2026",
  "stockport-rate": "2026",
  "washington-rate": "2026",
  "waverly-rate": "2018 in force for 2026",
};

export const sources = sourcesSchema.parse(
  Object.fromEntries(
    Object.entries(vintage).map(([name, v]) => {
      const text = extract(name);
      return [
        source(name),
        {
          label: text.match(/^Title: (.*)$/m)?.[1],
          publisher: name.startsWith("indian-hill")
            ? "City of the Village of Indian Hill"
            : name === "woodville-rate"
              ? "Village of Woodville Tax Commissioner"
              : name === "beavercreek-zero"
                ? "City of Beavercreek"
                : name === "columbus-roster"
                  ? "City of Columbus Division of Income Tax"
                  : name === "cca-credits"
                    ? "Cleveland Central Collection Agency"
                    : name === "school-senior-credit"
                      ? "Ohio Legislative Service Commission"
                      : [
                            "rita-2026",
                            "rita-credits",
                            "germantown-rate",
                            "north-hampton-rate",
                            "stockport-rate",
                          ].includes(name)
                        ? "Regional Income Tax Agency"
                        : name === "washington-rate"
                          ? "City of Washington Court House Income Tax Department"
                          : name === "waverly-rate"
                            ? "Village of Waverly Income Tax Division"
                            : name === "clayton-2026"
                              ? "City of Clayton and CCA Division of Taxation"
                              : name === "benchmark"
                                ? "Repository collector worksheet from Ohio official publications and KFF"
                                : name === "premiums"
                                  ? "KFF"
                                  : name === "geography"
                                    ? "U.S. Census Bureau and Ohio DAS OGRIP; collector spatial normalization"
                                    : name === "school-boundaries" || name === "jedd-boundaries"
                                      ? "Ohio DAS OGRIP GIS Support Center"
                                      : name.startsWith("census") || name === "population"
                                        ? "U.S. Census Bureau"
                                        : name === "budget-freeze" ||
                                            name.includes("law") ||
                                            name.endsWith("bases") ||
                                            name === "municipal-withholding"
                                          ? "Ohio Legislative Service Commission"
                                          : "Ohio Department of Taxation",
          url: text.match(/^URL: (.*)$/m)?.[1],
          vintage: v,
          retrievedOn: text.match(/^Fetched: (.*)$/m)?.[1],
          publicationStatus: "final",
        },
      ];
    }),
  ),
);

export const publishedEvidence = (name: string) => ({
  sources: [source(name)],
  vintage: sources[source(name)].vintage,
  basis: "published" as const,
  estimated: false,
});
const published = (value: number, unit: "fraction" | "percent" | "USD" | "years", name: string) => ({
  status: "available" as const,
  value,
  unit,
  evidence: publishedEvidence(name),
});

const date = (raw: string) => `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
const period = (row: string[]) => ({
  from: date(row[0] < "20260101" ? "20260101" : row[0]),
  through: date(row[1] > "20261231" ? "20261231" : row[1]),
});
const days = (row: string[]) => (Date.parse(period(row).through) - Date.parse(period(row).from)) / 86_400_000 + 1;
const cents = (n: number) => Math.round(n * 100) / 100;
const normalizeName = (name: string) =>
  name
    .toUpperCase()
    .replace(/\s+(CITY|VILLAGE)( MUNICIPAL)? ((INCOME )?TAX( DIV(ISIO(N)?)?)?|DIVISION OF TAXATION)$/, "")
    .replace(/\s+(MUNICIPAL )?INCOME TAX( DIV(ISIO(N)?)?)?$/, "")
    .replace(/^ST\./, "SAINT")
    .replace(/^DE GRAFF$/, "DEGRAFF")
    .replace(/\s+/g, " ")
    .trim();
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
        factor: numeric(cells[i + 3]) / 100,
        limit: numeric(cells[i + 4]) / 100,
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
      factor: cell[3] === "*" ? 1 : parseFloat(cell[3]) / 100,
      limit: parseFloat(cell[4]) / 100,
      source: "cca-credits",
      estimated: false,
    });
  }
  const roster = JSON.parse(body("columbus-roster")) as { rows: [string, string, number, number, number][] };
  rows.push(
    ...roster.rows.map(([name, , taxPercent, factor, limit]) => ({
      name,
      taxPercent,
      factor: factor / 100,
      limit: limit / 100,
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

// Finder retains historical place codes for these three municipalities. The name join is an estimate.
const currentPlace: Record<string, string> = { "81214": "81718", "81942": "81935", "83111": "83090" };
const authoritySources: Record<string, string> = {
  "29932": "germantown-rate",
  "56588": "north-hampton-rate",
  "74748": "stockport-rate",
  "81214": "washington-rate",
  "76582": "indian-hill-2026",
  "86492": "woodville-rate",
};
const municipalitySource = (code: string) => authoritySources[code] ?? "municipal-rates";

export function collect() {
  const municipalRows = rateRows("municipal-rates").map(row =>
    // The administering city's dated 2026 notice supersedes Finder's stale 1.95% entry.
    row[2] === "81214"
      ? ["20260101", row[1], row[2], row[3], ".01750"]
      : row[2] === "76582"
        ? ["20260101", row[1], row[2], row[3], ".00500"]
        : row,
  );
  // These profiles supply current rates where Finder has only an expired row or no row.
  for (const row of [
    ["20200101", "99991231", "29932", "GERMANTOWN", ".01500"],
    ["20250701", "99991231", "56588", "NORTH HAMPTON", ".01000"],
    ["20230701", "99991231", "74748", "STOCKPORT", ".01000"],
    ["20260701", "99991231", "86492", "WOODVILLE", ".01000"],
  ]) {
    assert(!municipalRows.some(existing => existing[2] === row[2]));
    municipalRows.push(row);
  }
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
      ({ "81214": "Washington Court House", "81942": "Waverly", "83111": "West Carrollton" } as Record<string, string>)[
        row[2]
      ] ?? row[3];
    return credits.find(
      c =>
        normalizeName(c.name) === normalizeName(name) ||
        c.name.toUpperCase().replace(/ INCOME TAX$/, "") === name.toUpperCase(),
    );
  };
  const jeddById = new Map(jeddRows.map(row => [row[2], row]));
  const creditVariants = new Map<string, { municipal: string[]; jedd: string[]; credit: Credit }>();
  const levyKeys = new Set<string>();
  const counties = population
    .filter(row => row[0] === "050")
    .map(([, county, , , residents]) => {
      const groups = geography.groups.filter(row => {
        if (row[0] !== county) return false;
        // One 2025 Youngstown resident in Trumbull, but all 2020 block weights are zero.
        // Assign the one resident to untaxed Girard CSD 7807; discard only the other zero-weight areas.
        if (county === "155" && row[1] === "88000" && row[2] !== "7807") {
          assert.equal(row[4], 0);
          return false;
        }
        return true;
      });
      const id = (row: GeographyRow) =>
        `oh-${county}-p${row[1]}-s${row[2]}${row[6].length ? `-j${row[6].join("-")}` : ""}`;
      const areas = groups.map(row => {
        const [, place, school, , , , jeddIds] = row;
        // Finder omits a current 7105 row (its last tax ended in 2004); the final 2026 taxing list omits it too.
        assert(schools.has(school) || school === "9999" || school === "7105", `unknown school ${school}`);
        const municipal = municipalities.get(place);
        const district = schools.get(school);
        const jedd = jeddIds.map(id => jeddById.get(id)).filter((row): row is string[] => !!row);
        assert(jedd.length <= 1, "overlapping active JEDD polygons require an explicit worksheet");
        let municipalKey = municipal && Number(municipal[4]) > 0 ? `oh-muni-${municipal[2]}` : undefined;
        if (municipalKey && jedd.length) {
          const credit = creditFor(municipal as string[]);
          assert(credit, `missing overlap credit ${municipal?.[3]}`);
          municipalKey += `-credit-j${jedd[0][2]}`;
          creditVariants.set(municipalKey, { municipal: municipal as string[], jedd: jedd[0], credit });
        }
        const keys = [
          ...(municipalKey ? [municipalKey] : []),
          ...(district && Number(district[5]) > 0 ? [`oh-school-${school}`] : []),
          ...jedd.map(row => `oh-jedd-${row[2]}`),
        ];
        for (const key of keys) levyKeys.add(key);
        return {
          id: id(row),
          blockIds: [`block-sum-${id(row)}`],
          levyKeys: keys,
          ...(keys.length === 0 ? { noLevySource: source("benchmark") } : {}),
        };
      });
      const places = population
        .filter(
          row =>
            row[0] === "157" &&
            row[1] === county &&
            row[2] !== "99990" &&
            (row[4] > 0 || groups.some(group => group[1] === row[2])),
        )
        .map(([, , place, , count]) => {
          const areaIds = groups.filter(row => row[1] === place).map(id);
          assert(areaIds.length > 0, `no block weights for county ${county}, place ${place}, population ${count}`);
          return { id: `oh-${county}-place-${place}`, source: source("population"), residents: count, areaIds };
        });
      return {
        id: `oh-county-${county}`,
        residents,
        places,
        blocksSource: source("geography"),
        // Summing blocks within an area preserves every integer weight used by P3a's allocation.
        blocks: groups.map(row => ({
          id: `block-sum-${id(row)}`,
          residents: row[4],
        })),
        areas,
      };
    });
  const municipalBase = {
    kind: "local-taxable-income" as const,
    definition:
      "ORC 718.01(R) qualifying wages: IRC 3121(a) wages without wage limits, excluding qualifying Section 125 premiums and including elective 401(k)/403(b)/457 employee deferrals. Same residence/work location. Benchmark: 75000 - 1672 = 73328; municipal rate applied once. JEDD/JEDZ overlap uses municipal resident credit under ORC 718.16, separately worked below.",
  };
  const indianHillBase = {
    kind: "state-adjusted-gross-income" as const,
    definition:
      "Indian Hill resident individual tax on Ohio adjusted gross income, with local retirement/military adjustments and business-income deduction addback; no commuter credit (village FAQ). Benchmark wages only: Ohio AGI = 75000 - 1672 = 73328, without personal exemption. Traditional retirement deferrals reduce Ohio AGI; municipal qualifying-wage addback does not apply. 2026 rate 0.5% enacted December15,2025; January2026 bulletin page3. No tax at income5000 or less; irrelevant at benchmark.",
  };
  const municipal = municipalRows.map(row => ({
    key: `oh-muni-${row[2]}`,
    id: `oh-muni-${row[2]}`,
    component: "city" as const,
    source: source(municipalitySource(row[2])),
    onlyAboveBenchmark: false,
    statutoryBase: row[2] === "76582" ? indianHillBase : municipalBase,
    effective: period(row),
    calculation: {
      kind: "worksheet" as const,
      taxForEffectivePeriod: cents((73_328 * Number(row[4]) * days(row)) / 365),
      derivation: `${row[3]} (${row[2]}): 75000 gross - 1672 Section 125 premium = 73328 ${row[2] === "76582" ? "Ohio AGI under Indian Hill resident tax; no wage-deferral addback; village FAQ and 2026 bulletin" : "qualifying wages under ORC718.01(R)"}. 73328 × ${row[4]} × ${days(row)}/365 days; nearest cent. Official rate period ${date(row[0])} through ${date(row[1])}, clipped to 2026. Uniform wages throughout year, including Woodville's184days. No credit for a different workplace locality in this ordinary variant. Common-case municipal rounding estimate. See p4-oh-benchmark and pinned source chain.`,
    },
  }));
  const special = jeddRows.map(row => ({
    key: `oh-jedd-${row[2]}`,
    id: `oh-jedd-${row[2]}`,
    component: "city" as const,
    source: source("jedd-rates"),
    onlyAboveBenchmark: false,
    statutoryBase: {
      kind: "local-taxable-income" as const,
      definition:
        "JEDD/JEDZ workplace qualifying wages under ORC715.72 and Chapter718. Assume same residence/work point inside the Ohio active polygon. 75000 - 1672 Section125 premium = 73328. Resident municipal credit is recorded on that municipality's worksheet, never deducted twice here. Current polygons and population are spatial proxies, not 2026 job counts.",
    },
    effective: period(row),
    calculation: {
      kind: "worksheet" as const,
      taxForEffectivePeriod: cents((((73_328 * Number(row[4])) / 100) * days(row)) / 365),
      derivation: `${row[3]} (${row[2]}): 73328 qualifying wages × published ${row[4]}% × ${days(row)}/365 days = ${cents((((73_328 * Number(row[4])) / 100) * days(row)) / 365)}. Uniform annual wages, cents rounding estimate. Ohio statewide active polygons matched by jedd_id; matched population uses Census internal points under same residence/work assumption. See p4-oh-benchmark, p4-oh-jedd-law and p4-oh-jedd-boundaries.`,
    },
  }));
  const overlapMunicipal = [...creditVariants].map(([key, { municipal: row, jedd, credit }]) => {
    const ordinary = municipal.find(levy => levy.id === `oh-muni-${row[2]}`);
    assert(ordinary);
    // All matched overlap levies cover the full year; don't silently apply a full-year credit to a partial levy.
    assert.equal(days(row), 365);
    assert.equal(days(jedd), 365);
    const jeddTax = cents((73_328 * Number(jedd[4])) / 100);
    const allowed = cents(
      Math.min(ordinary.calculation.taxForEffectivePeriod, jeddTax * credit.factor, 73_328 * credit.limit),
    );
    return {
      ...ordinary,
      key,
      source: source(credit.source),
      calculation: {
        kind: "worksheet" as const,
        taxForEffectivePeriod: cents(ordinary.calculation.taxForEffectivePeriod - allowed),
        derivation: `${row[3]} / ${jedd[3]} overlap: municipal gross tax ${ordinary.calculation.taxForEffectivePeriod}; JEDD workplace tax ${jeddTax}. ORC718.16 resident credit = min(municipal tax, JEDD tax × factor${credit.factor}, 73328 × credit limit${credit.limit}) = ${allowed}; net municipal tax ${cents(ordinary.calculation.taxForEffectivePeriod - allowed)}. JEDD remains charged separately once. Credit source ${source(credit.source)}; ${credit.estimated ? "undated current roster carried to2026, estimated" : "published2026 parameters"}. Same residence/work point; no additional municipal workplace levy. See p4-oh-benchmark source chain and schedules; polygon overlap is estimated, not parcel certification.`,
      },
    };
  });
  const school = schoolRows.map(row => {
    const earned = row[4].includes("EARNED INC");
    if (Number(row[5]) > 0) assert(earned || /TRADI[TI]*ONAL/.test(row[4]), `unclassified tax base: ${row[4]}`);
    const base = earned ? 73_328 : 71_178;
    return {
      key: `oh-school-${row[3]}`,
      id: `oh-school-${row[3]}`,
      component: "county" as const,
      source: source("school-rates"),
      onlyAboveBenchmark: false,
      statutoryBase: {
        kind: "local-taxable-income" as const,
        definition: earned
          ? "ORC 5748.01(E)(2) earned-income base: employee compensation and net self-employment earnings included in Ohio MAGI, without personal exemptions. Benchmark wages only: 75000 - 1672 qualifying Section 125 premium = 73328. Traditional retirement deferrals reduce the wage amount included in MAGI. Resident district only, irrespective of employer district."
          : "ORC 5748.01(E)(1) traditional base: Ohio modified adjusted gross income less ORC 5747.025 personal/dependent exemptions, without Ohio's state income-tax zero bracket. Benchmark: 75000 - 1672 qualifying Section 125 premium - 2150 personal exemption = 71178. HB96 freezes exemption indexing for 2026. Resident district only; no city-tax credit; no senior credit for assumed adult under65.",
      },
      effective: yearPeriod,
      calculation: {
        kind: "worksheet" as const,
        taxForEffectivePeriod: Math.round(base * Number(row[5])),
        derivation: `${row[4]} (${row[3]}): ${earned ? "75000 - 1672 = 73328; earned income without exemptions" : "75000 - 1672 - 2150 = 71178; traditional MAGI less one exemption"}. ${base} × ${row[5]} = ${(base * Number(row[5])).toFixed(5)}, rounded half-up to whole dollars per SD100 general instructions (2025 instruction carried forward as an estimate pending final2026 booklet). Under65, no senior credit. Full-year ${date(row[0])} through ${date(row[1])} schedule clipped to 2026. See p4-oh-benchmark and its pinned statutory, KFF, exemption-freeze and rounding sources.`,
      },
    };
  });
  const input = localInput.parse({
    year: 2026,
    jurisdiction: "US-OH",
    sources,
    pins: Object.keys(vintage).map(name => ({
      source: source(name),
      path: `../../../../../docs/verification/2026/sources/p4-oh-${name}.txt`,
      sha256: sha(extract(name)),
    })),
    benchmark: { grossAnnualWages: 75_000, source: source("benchmark") },
    populationSource: source("population"),
    statePopulation: population.find(row => row[0] === "040")?.[4],
    counties,
    levies: [...municipal, ...overlapMunicipal, ...school, ...special].filter(levy => levyKeys.has(levy.key)),
  });
  const schedules = {
    year: 2026,
    jurisdiction: "US-OH",
    municipal: municipalRows.map(row => ({
      id: `oh-muni-${row[2]}`,
      name: row[3],
      finderMunicipalCode: row[2],
      censusPlaceFips: currentPlace[row[2]] ?? row[2],
      censusName: nameByPlace.get(currentPlace[row[2]] ?? row[2]) ?? "No incorporated place in Vintage 2025",
      ...(currentPlace[row[2]]
        ? {
            censusJoin: {
              estimated: true,
              sources: [source("population"), source("municipal-rates")],
              derivation:
                "Join Finder's historical municipality name/code to the current Census place name/code; Washington = Washington Court House, Waverly City = Waverly village, West Carrollton City = West Carrollton city. Preserve the published tax code for the levy ID.",
            },
          }
        : {}),
      statutoryBase: row[2] === "76582" ? indianHillBase : municipalBase,
      effective: period(row),
      publishedEffective: { from: date(row[0]), through: date(row[1]) },
      rate: published(Number(row[4]), "fraction", municipalitySource(row[2])),
      ...(authoritySources[row[2]] && !["81214", "76582"].includes(row[2])
        ? { finderGap: "No active 2026 Finder row; use the administering authority's dated rate history." }
        : {}),
      ...(["81214", "76582"].includes(row[2])
        ? {
            supersededFinder: {
              rate: published(row[2] === "81214" ? 0.0195 : 0.0045, "fraction", "municipal-rates"),
              reason:
                row[2] === "81214"
                  ? "City notice specifies a decrease to 1.75% effective 2026-01-01; Finder has not updated its row."
                  : "January2026 village bulletin confirms enacted0.5% from January1,2026; Finder retains0.45%.",
            },
          }
        : {}),
    })),
    school: schoolRows.map(row => ({
      id: `oh-school-${row[3]}`,
      name: row[4],
      schoolTaxId: row[3],
      educationIrn: row[2],
      taxBase: Number(row[5]) === 0 ? "no-tax" : row[4].includes("EARNED INC") ? "earned-income" : "traditional",
      effective: yearPeriod,
      publishedEffective: { from: date(row[0]), through: date(row[1]) },
      rate: published(Number(row[5]), "fraction", "school-rates"),
    })),
    specialDistricts: {
      allocation:
        "Ohio statewide active polygons, jedd_id join to Finder; Census internal points split place/school areas. Same residence/work assumption, rates and effective periods with resident municipal credits under ORC718.16.",
      estimated: true,
      reason:
        "Population and current active polygons proxy2026 residence/work geography. Rate IDs without polygons omitted conservatively; unmatched polygon IDs have no active sourced rate, likewise omitted. Not verified zero; see unresolved lists.",
      sources: [source("jedd-boundaries"), source("geography"), source("jedd-rates"), source("jedd-credit-law")],
      matchedRateIds: jeddRows
        .filter(row => geography.jeddFeatures.some(f => String(f.jedd_id) === row[2]))
        .map(row => row[2]),
      unresolvedRateIds: jeddRows
        .filter(row => !geography.jeddFeatures.some(f => String(f.jedd_id) === row[2]))
        .map(row => ({
          id: row[2],
          name: row[3],
          estimated: true,
          reason: "No active statewide polygon for rate ID; omitted from population allocation, not a verified zero.",
        })),
      unresolvedPolygons: geography.jeddFeatures
        .filter(f => !jeddById.has(String(f.jedd_id)))
        .map(f => ({
          ...f,
          estimated: true,
          reason: "No active2026 Finder rate for polygon ID; preserve geographic membership but omit unsourced levy.",
        })),
      schedules: jeddRows.map(row => ({
        id: `oh-jedd-${row[2]}`,
        name: row[3],
        effective: period(row),
        publishedEffective: { from: date(row[0]), through: date(row[1]) },
        rate: published(Number(row[4]), "percent", "jedd-rates"),
        benchmarkTax: {
          status: "available",
          value: cents((((73_328 * Number(row[4])) / 100) * days(row)) / 365),
          unit: "USD/year",
          evidence: {
            ...publishedEvidence("jedd-rates"),
            basis: "derived",
            estimated: true,
            derivation: `73328 qualifying wages × ${row[4]}% × ${days(row)}/365 inclusive days; uniform wages and nearest-cent rounding. Retain worksheet even when missing polygon prevents allocation.`,
          },
        },
      })),
    },
    unlistedMunicipalities: population
      .filter(
        row =>
          row[0] === "162" && !municipalRows.some(m => (currentPlace[m[2]] ?? m[2]) === row[2] && Number(m[4]) > 0),
      )
      .map(row => {
        const explicit = municipalRows.find(m => (currentPlace[m[2]] ?? m[2]) === row[2]);
        const matches = credits.filter(
          c => normalizeName(c.name) === normalizeName(row[3].replace(/ (city|village)$/i, "")),
        );
        assert(
          !matches.some(c => c.taxPercent > 0) || row[2] === "16700",
          `unresolved positive roster match ${row[3]}`,
        );
        const officialZero = row[2] === "04720" || !!explicit;
        return {
          censusPlaceFips: row[2],
          name: row[3],
          checks: {
            finder: explicit ? "Published active zero row" : "No active2026 positive row",
            rita2026: matches.some(c => c.source === "rita-credits")
              ? "match; investigated"
              : "No positive match by distinct municipality name",
            cca2026: matches.some(c => c.source === "cca-credits")
              ? "match; investigated"
              : "No positive match by distinct municipality name",
            columbus: matches.some(c => c.source === "columbus-roster")
              ? "Stale1% College Corner row superseded by Finder repeal effective2025-09-13"
              : "No positive match by distinct municipality name",
          },
          rate: {
            status: "available",
            value: 0,
            unit: "fraction",
            evidence: {
              sources: [
                source("municipal-rates"),
                source("rita-credits"),
                source("cca-credits"),
                source("columbus-roster"),
                ...(row[2] === "04720" ? [source("beavercreek-zero")] : []),
              ],
              vintage: "2026",
              basis: officialZero ? "published" : "derived",
              estimated: !officialZero,
              ...(!officialZero
                ? {
                    derivation:
                      "Individual name/code checked across active Finder, RITA2026, CCA2026 and Columbus rosters; no positive levy found. Conservative zero remains unresolved because absence is not a statutory repeal/no-tax statement.",
                  }
                : {}),
            },
          },
        };
      }),
    unlistedSchoolDistricts: [
      {
        schoolTaxId: "7105",
        name: "Southeastern LSD (Ross)",
        rate: {
          status: "available",
          value: 0,
          unit: "fraction",
          evidence: {
            sources: [source("school-rates"), source("school-list")],
            vintage: "2026; historical rate ended 2004",
            basis: "derived",
            estimated: true,
            derivation:
              "No active Finder row for 7105; its final historical rate ends 2004-12-31. It is absent from the final 2026 taxing-school list. Infer zero for the benchmark; retain this explicit gap rather than extrapolate the expired 0.75% rate.",
          },
        },
      },
    ],
  };
  const filingStatuses = ["single", "married-filing-jointly", "head-of-household", "married-filing-separately"];
  const creditPrograms = programSetSchema("state-credit").parse({
    status: "available",
    programs: [
      {
        id: "oh-local-school-senior",
        program: "oh-local-school-senior-v1",
        stage: "state-credit",
        effective: yearPeriod,
        evidence: publishedEvidence("school-senior-credit"),
        filingStatuses,
        params: {
          scope: "local-school-income",
          "not-yet-modelled": true,
          refundable: false,
          eligibility:
            "Taxpayer or joint-return spouse attains age65 during the taxable year; one credit per return per taxing district, not per spouse. Cap at school district tax due. ORC5748.06; income tax senior credit is separate and outside this supplement.",
          "minimum-age": published(65, "years", "school-senior-credit"),
          "credit-per-return": published(50, "USD", "school-senior-credit"),
        },
      },
      ...municipalRows
        .filter(row => Number(row[4]) > 0)
        .flatMap(row => {
          const credit = creditFor(row);
          const override = row[2] === "86492" ? "woodville-rate" : row[2] === "76582" ? "indian-hill-base" : undefined;
          if (!credit && !override) return [];
          const name = override ?? credit?.source ?? "columbus-roster";
          const evidence =
            credit?.estimated && !override
              ? {
                  ...publishedEvidence(name),
                  basis: "carry-forward",
                  estimated: true,
                  derivation:
                    "Current official Columbus roster with older rate dates carried to2026; not a certified2026 credit schedule. Unresolved municipality-specific effective dates retained as an estimate.",
                }
              : publishedEvidence(name);
          return [
            {
              id: `oh-local-credit-${row[2]}`,
              program: "oh-local-workplace-credit-v1",
              stage: "state-credit",
              effective: period(row),
              filingStatuses,
              evidence,
              params: {
                scope: "local-municipal-income",
                municipality: row[3],
                "not-yet-modelled": true,
                refundable: false,
                "credit-factor": { ...published(override ? 0 : (credit?.factor ?? 0), "fraction", name), evidence },
                "credit-limit-fraction-of-income": {
                  ...published(override ? 0 : (credit?.limit ?? 0), "fraction", name),
                  evidence,
                },
                formula:
                  "Credit = minimum(resident municipal tax, other workplace municipality/JEDD tax × factor, qualifying wages × credit limit). ORC718.16 extends resident commuter credit to JEDD/JEDZ work. Basic overlap worksheets apply this estimate; launch engine does not dynamically model commuting credits. First table of CCA is2026; asterisk means limit-based credit. RITA2026 row retained as published; individual agency start dates are not enacted credit changes. Same-municipality ordinary work tax counted once.",
              },
            },
          ];
        }),
    ],
  });
  return { input, schedules, creditPrograms };
}

if (import.meta.main) {
  const { input, schedules, creditPrograms } = collect();
  fs.mkdirSync(destination, { recursive: true });
  fs.writeFileSync(path.join(destination, "derive-input.json"), `${JSON.stringify(input, null, 2)}\n`);
  fs.writeFileSync(path.join(destination, "sources.yaml"), stringify(sources, { lineWidth: 110 }));
  fs.writeFileSync(
    path.join(destination, "schedules.yaml"),
    stringify(schedules, { lineWidth: 110, aliasDuplicateObjects: false }),
  );
  fs.writeFileSync(
    path.join(destination, "credits.yaml"),
    stringify(
      {
        year: 2026,
        jurisdiction: "US-OH",
        scope: "Ohio local credits only; archival state-credit envelope, not a regional state-tax credit assignment",
        credits: creditPrograms,
      },
      { lineWidth: 110, aliasDuplicateObjects: false },
    ),
  );
  console.log(
    `Normalized ${input.counties.length} counties, ${geography.groups.length} areas, ${input.levies.length} levies.`,
  );
}
