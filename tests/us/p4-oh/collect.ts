// Collector normalization only. Tax/default arithmetic stays in the unchanged P3a derivation CLI.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { localInput } from "../../../scripts/us/derive/local-income.ts";
import { sourcesSchema } from "../../../src/us/data/schema.ts";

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
type GeographyRow = [string, string, string, number, number, string];
export type Geography = {
  originalUrls: Record<string, string>;
  originalSha256: Record<string, string>;
  groups: GeographyRow[];
  nearestSchool: [string, number, string, number][];
};
export const geography = JSON.parse(body("geography")) as Geography;
export const population = (JSON.parse(body("population")) as { rows: PopulationRow[] }).rows;

const vintage: Record<string, string> = {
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
          publisher: ["rita-2026", "germantown-rate", "north-hampton-rate", "stockport-rate"].includes(name)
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
                        : name === "school-boundaries"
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
const published = (value: number, unit: "fraction" | "percent", name: string) => ({
  status: "available" as const,
  value,
  unit,
  evidence: publishedEvidence(name),
});

const date = (raw: string) => `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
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
};
const municipalitySource = (code: string) => authoritySources[code] ?? "municipal-rates";

export function collect() {
  const municipalRows = rateRows("municipal-rates").map(row =>
    // The administering city's dated 2026 notice supersedes Finder's stale 1.95% entry.
    row[2] === "81214" ? ["20260101", row[1], row[2], row[3], ".01750"] : row,
  );
  // These profiles supply current rates where Finder has only an expired row or no row.
  for (const row of [
    ["20200101", "99991231", "29932", "GERMANTOWN", ".01500"],
    ["20250701", "99991231", "56588", "NORTH HAMPTON", ".01000"],
    ["20230701", "99991231", "74748", "STOCKPORT", ".01000"],
  ]) {
    assert(!municipalRows.some(existing => existing[2] === row[2]));
    municipalRows.push(row);
  }
  municipalRows.sort((a, b) => a[2].localeCompare(b[2]));
  const schoolRows = rateRows("school-rates");
  const jeddRows = rateRows("jedd-rates");
  // The 2026 publication currently has no mid-year changes. Fail on a changed source instead of dropping a period.
  assert(municipalRows.concat(schoolRows).every(row => row[0] <= "20260101" && row[1] >= "20261231"));
  const municipalities = new Map(municipalRows.map(row => [currentPlace[row[2]] ?? row[2], row]));
  const schools = new Map(schoolRows.map(row => [row[3], row]));
  assert.equal(municipalities.size, municipalRows.length);
  assert.equal(schools.size, schoolRows.length);
  const nameByPlace = new Map(population.filter(row => row[0] === "162").map(row => [row[2], row[3]]));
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
      const id = (place: string, school: string) => `oh-${county}-p${place}-s${school}`;
      const areas = groups.map(([, place, school]) => {
        // Finder omits a current 7105 row (its last tax ended in 2004); the final 2026 taxing list omits it too.
        assert(schools.has(school) || school === "9999" || school === "7105", `unknown school ${school}`);
        const municipal = municipalities.get(place);
        const district = schools.get(school);
        const keys = [
          ...(municipal && Number(municipal[4]) > 0 ? [`oh-muni-${municipal[2]}`] : []),
          ...(district && Number(district[5]) > 0 ? [`oh-school-${school}`] : []),
        ];
        for (const key of keys) levyKeys.add(key);
        return {
          id: id(place, school),
          blockIds: [`block-sum-${county}-${place}-${school}`],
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
          const areaIds = groups.filter(row => row[1] === place).map(row => id(place, row[2]));
          assert(areaIds.length > 0, `no block weights for county ${county}, place ${place}, population ${count}`);
          return { id: `oh-${county}-place-${place}`, source: source("population"), residents: count, areaIds };
        });
      return {
        id: `oh-county-${county}`,
        residents,
        places,
        blocksSource: source("geography"),
        // Summing blocks within an area preserves every integer weight used by P3a's allocation.
        blocks: groups.map(([, place, school, , count]) => ({
          id: `block-sum-${county}-${place}-${school}`,
          residents: count,
        })),
        areas,
      };
    });
  const municipalBase = {
    kind: "local-taxable-income" as const,
    definition:
      "ORC 718.01(R) qualifying wages: IRC 3121(a) wages without wage limits, excluding qualifying Section 125 premiums and including elective 401(k)/403(b)/457 employee deferrals. Full-year same residence/work municipality; no other-municipality tax credit. Benchmark: 75000 - 1672 = 73328; municipal rate applied once. Special JEDD/JEDZ parcels assumed absent; see p4-oh-benchmark.",
  };
  const municipal = municipalRows.map(row => ({
    key: `oh-muni-${row[2]}`,
    id: `oh-muni-${row[2]}`,
    component: "city" as const,
    source: source(municipalitySource(row[2])),
    onlyAboveBenchmark: false,
    statutoryBase: municipalBase,
    effective: yearPeriod,
    calculation: {
      kind: "worksheet" as const,
      taxForEffectivePeriod: Math.round(73_328 * Number(row[4]) * 100) / 100,
      derivation: `${row[3]} (${row[2]}): 75000 gross - 1672 Section 125 premium = 73328 qualifying wages, under ORC 718.01(R). 73328 × ${row[4]} = ${(73_328 * Number(row[4])).toFixed(5)}; nearest cent, full 365/365 days. Official rate period ${date(row[0])} through ${date(row[1])}, clipped to 2026. No credit for a different workplace locality. Common-case municipal rounding estimate. See p4-oh-benchmark and its pinned source chain.`,
    },
  }));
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
    levies: [...municipal, ...school].filter(levy => levyKeys.has(levy.key)),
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
      statutoryBase: municipalBase,
      effective: yearPeriod,
      publishedEffective: { from: date(row[0]), through: date(row[1]) },
      rate: published(Number(row[4]), "fraction", municipalitySource(row[2])),
      ...(authoritySources[row[2]] && row[2] !== "81214"
        ? { finderGap: "No active 2026 Finder row; use the administering authority's dated rate history." }
        : {}),
      ...(row[2] === "81214"
        ? {
            supersededFinder: {
              rate: published(0.0195, "fraction", "municipal-rates"),
              reason: "City notice specifies a decrease to 1.75% effective 2026-01-01; Finder has not updated its row.",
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
      allocation: "Not included in Basic: assume benchmark residence/workplace outside JEDD/JEDZ parcels.",
      estimated: true,
      reason:
        "No statewide compatible JEDD/JEDZ boundary allocation sourced; conservative omission may understate tax.",
      schedules: jeddRows.map(row => ({
        id: `oh-jedd-${row[2]}`,
        name: row[3],
        effective: {
          from: date(row[0] < "20260101" ? "20260101" : row[0]),
          through: date(row[1] > "20261231" ? "20261231" : row[1]),
        },
        publishedEffective: { from: date(row[0]), through: date(row[1]) },
        rate: published(Number(row[4]), "percent", "jedd-rates"),
      })),
    },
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
  return { input, schedules };
}

if (import.meta.main) {
  const { input, schedules } = collect();
  fs.mkdirSync(destination, { recursive: true });
  fs.writeFileSync(path.join(destination, "derive-input.json"), `${JSON.stringify(input, null, 2)}\n`);
  fs.writeFileSync(path.join(destination, "sources.yaml"), stringify(sources, { lineWidth: 110 }));
  fs.writeFileSync(
    path.join(destination, "schedules.yaml"),
    stringify(schedules, { lineWidth: 110, aliasDuplicateObjects: false }),
  );
  console.log(
    `Normalized ${input.counties.length} counties, ${geography.groups.length} areas, ${input.levies.length} levies.`,
  );
}
