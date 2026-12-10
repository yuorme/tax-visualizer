// Node-only, like the US year loader. A browser build inlines the parsed rate instead.
import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { DATA_DIR } from "../../data/load.ts";
import { type Fx, parseFx } from "./fx.ts";

export function loadFx(year: number, root = DATA_DIR): Fx {
  const file = path.join(root, String(year), "fx.yaml");
  try {
    return parseFx(parse(fs.readFileSync(file, "utf8"), { uniqueKeys: true }));
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
