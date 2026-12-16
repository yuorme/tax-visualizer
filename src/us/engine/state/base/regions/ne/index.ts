import type { StateBaseRegistry } from "../../types.ts";
import { pennsylvania } from "./pennsylvania.ts";
import { filedRetirement } from "./retirement.ts";
import { connecticut, maine, massachusetts, massachusettsCareBase, newJersey, rhodeIsland, vermont } from "./rules.ts";

/** NY belongs to the pilot; NH uses the calculator's single shared verified-zero registration. */
export const rules: StateBaseRegistry = {
  "me-resident-base-v2": filedRetirement(maine, "mePension"),
  "ma-resident-base-v2": filedRetirement(massachusettsCareBase, "maPension"),
  "vt-resident-base-v2": filedRetirement(vermont, "vtPension"),
  "ct-resident-base-v2": filedRetirement(connecticut, "ctPension"),
  "ri-resident-base-v2": filedRetirement(rhodeIsland, "riPension"),
  "ct-agi-exemption": connecticut,
  "me-agi-deduction-exemption": maine,
  "ma-wage-base": massachusetts,
  "ma-care-wage-base-v1": massachusettsCareBase,
  "ri-federal-agi-base": rhodeIsland,
  "vt-federal-agi-base": vermont,
  "vt-medical-deduction": "component",
  "nj-gross-income-wage-base": newJersey,
  "nj-resident-base-v2": newJersey,
  "pa-gross-compensation": pennsylvania,
  "pa-resident-base-v2": pennsylvania,
};
