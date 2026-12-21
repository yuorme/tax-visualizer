import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { loadYear } from "../../../src/us/data/load.ts";
import { ohioLocalSchedulesSchema } from "../../../src/us/data/schema.ts";
import { body, collect, destination, population } from "./collect.ts";

const data = ohioLocalSchedulesSchema.parse(
  JSON.parse(fs.readFileSync(path.join(destination, "schedules.json"), "utf8")),
);
const areas = Object.entries(data.population.areas);
const cities = Object.values(data.municipalities);

test("Ohio staging reproduces and resolves evidence without activating localIncome", () => {
  assert.deepEqual(data, collect());
  const year = loadYear(2026);
  assert.equal(year.jurisdictions.find(j => j.jurisdiction === "US-OH")?.localIncome.status, "missing");
  const evidence = [
    data.population,
    data.retirement,
    data.retirement.indianHill,
    ...Object.values(data.schools),
    ...cities,
    ...cities.flatMap(c => (c.credit ? [c.credit] : [])),
    ...Object.values(data.workplaces),
  ];
  for (const { evidence: e } of evidence) {
    for (const id of e.sources) assert.ok(year.sources[id], id);
    if (e.estimated) assert.ok(e.derivation);
  }
});
test("all Ohio counties and incorporated parts reconcile including untaxed areas", () => {
  assert.equal(areas.length, 2476);
  assert.equal(data.population.total, 11900510);
  assert.ok(data.population.evidence.estimated);
  const totals = new Map<string, number>();
  for (const [id, a] of areas) {
    const part = id.slice(0, 13);
    for (const k of [id.slice(0, 6), part]) totals.set(k, (totals.get(k) ?? 0) + a.residents);
    assert.equal(id, `${part}-s${a.school}${a.workplace ? `-j${a.workplace}` : ""}`);
    if (a.workplace && a.municipal && data.municipalities[a.municipal].rate)
      assert.ok(data.municipalities[a.municipal].credit, id);
  }
  for (const [level, county, place, , n] of population) {
    if (level === "050") assert.equal(totals.get(`oh-${county}`), n, county);
    if (level === "157" && place !== "99990") assert.equal(totals.get(`oh-${county}-p${place}`) ?? 0, n, place);
  }
  for (const [base, count, residents] of [
    ["traditional", 146, 1428095],
    ["earned-income", 68, 955082],
    ["no-tax", undefined, 9517333],
  ] as const) {
    if (count) assert.equal(Object.values(data.schools).filter(s => s.base === base).length, count);
    assert.equal(
      areas.reduce((n, [, a]) => n + (data.schools[a.school].base === base ? a.residents : 0), 0),
      residents,
    );
  }
});
test("all taxing school rows agree with the separate March 2026 state PDF, including New Miami", () => {
  let base = "",
    id = "";
  const checked = new Set<string>();
  for (const line of body("school-list").split("\n")) {
    if (line.startsWith("Earned Income Only Tax Base")) base = "earned-income";
    if (line.startsWith("Traditional Tax Base")) base = "traditional";
    if (!base) continue;
    if (/^\d{4}( |$)/.test(line)) id = line.slice(0, 4);
    const rate = line.match(/ (\.\d{4}) /);
    if (rate) {
      assert.equal(data.schools[id].rate, Number(rate[1]), id);
      assert.equal(data.schools[id].base, base, id);
      checked.add(id);
    }
  }
  assert.equal(checked.size, 214);
});
test("Woodville midyear, Indian Hill pension exception and municipal zero audit", () => {
  assert.equal(cities.length, 924);
  assert.equal(cities.filter(c => c.rate > 0).length, 671);
  assert.equal(cities.filter(c => !c.rate && c.evidence.estimated).length, 245);
  assert.equal(cities.filter(c => c.rate && !c.credit).length, 34);
  assert.equal(cities.filter(c => c.credit?.evidence.estimated).length, 192);
  const wood = data.municipalities["86492"],
    hill = data.municipalities["76582"];
  assert.equal(wood.effective.from, "2026-07-01");
  assert.equal(wood.credit?.factor, 0);
  assert.equal(((73328 * wood.rate * 184) / 365).toFixed(2), "369.65");
  assert.equal(hill.base, "ohio-agi");
  assert.equal(hill.rate, 0.005);
  assert.equal(data.retirement.indianHill.otherMaximumUsd, 4000);
  assert.ok(data.retirement.indianHill.evidence.estimated);
  assert.equal(data.municipalities["81718"].rate, 0.0175);
  assert.equal(data.municipalities["16700"].rate, 0);
});
test("workplace joins retain missing boundaries and resident percentage limits", () => {
  const jobs = Object.values(data.workplaces);
  assert.equal(jobs.length, 153);
  assert.equal(jobs.filter(j => j.hasBoundary).length, 138);
  assert.deepEqual(data.unmatchedBoundaries, ["9022", "9069", "9123"]);
  for (const id of ["9158", "9159", "9160"]) {
    const job = data.workplaces[id];
    assert.equal(job.effective.from, "2026-05-01");
    assert.equal(job.hasBoundary, false);
    assert.equal(((73328 * job.rate * 245) / 365).toFixed(2), "984.40");
  }
  const area = data.population.areas["oh-173-p62148-s8708-j9054"];
  assert.equal(area.residents, 2944);
  assert.equal(data.workplaces["9054"].rate, 0.015);
  for (const [id, factor, cap] of [
    ["62148", 0.5, 0.0075],
    ["57260", 1, 0.015],
    ["50862", 0, 0],
    ["18000", 1, 0.025],
  ] as const) {
    assert.equal(data.municipalities[id].credit?.factor, factor, id);
    assert.equal(data.municipalities[id].credit?.cap, cap, id);
  }
});
test("Ohio staging rejects missing levies, population drift and unexplained estimates", () => {
  const broken = structuredClone(data);
  const a = Object.values(broken.population.areas)[0];
  a.residents++;
  assert.throws(() => ohioLocalSchedulesSchema.parse(broken), /population mismatch/);
  a.residents--;
  const school = a.school;
  a.school = "0000";
  assert.throws(() => ohioLocalSchedulesSchema.parse(broken), /Unknown or unallocated/);
  a.school = school;
  delete broken.population.evidence.derivation;
  assert.throws(() => ohioLocalSchedulesSchema.parse(broken), /explain the derivation/);
});
