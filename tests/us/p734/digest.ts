import { createHash } from "node:crypto";

/** SHA-256 of an estimate's full JSON output: any changed amount, line, gap or evidence changes the digest. */
export function outputDigest(output: unknown): string {
  return createHash("sha256").update(JSON.stringify(output)).digest("hex");
}
