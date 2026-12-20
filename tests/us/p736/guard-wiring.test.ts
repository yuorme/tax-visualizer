import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { transformSync } from "esbuild";
import { statesDir } from "../../../scripts/us/acceptance/scope.ts";

const tests = readdirSync(statesDir).flatMap(state =>
  readdirSync(join(statesDir, state))
    .filter(name => name.endsWith(".test.ts"))
    .map(name => ({ state, file: join(statesDir, state, name) })),
);

// Parse TypeScript before checking syntax so comments, whitespace and line breaks
// cannot stand in for registration. Runtime coverage also catches aliased operands.
function checkWiring(state: string, source: string) {
  const transformed = transformSync(source, { loader: "ts", legalComments: "none", target: "esnext" });
  // DE and NY embed independent Python worksheet generators.
  const code = transformed.code.replace(/const replay = `\nimport json, sys[^`]*`;/g, "");
  assert.match(code, /import \{[^}]*\bstateAssertions\b[^}]*\} from ".*\/acceptance\/guard\.ts"/, state);
  assert.ok(code.includes(`const assert = stateAssertions("${state}")`), state);
  assert.doesNotMatch(code, /\blaunchCases\b/, state);
  assert.doesNotMatch(code, /["'](?:node:)?assert(?:\/strict)?["']|(?:\bMath\s*\.\s*abs\b|\babs\s*\()/, state);
  const operand = String.raw`(?:\.(?:amount|netYearlyTax|delta|handDelta)|\b(?:cell|amount|line)\([^()\n]*\)|\b(?:sheet|pe|row)\[[^\]\n]+\]|(?<!typeof )\b(?:actual|payment|withholding|delta)\b)`;
  const operator = String.raw`(?:[!=]==?|(?<!=)[<>]=?)(?!=|\s*void 0)`;
  assert.doesNotMatch(code, new RegExp(`${operand}\\s*${operator}`), state);
  assert.doesNotMatch(code, new RegExp(`${operator}\\s*(?:[\\w?.]+)?${operand}`), state);
  if (["NC", "SC", "RI", "ME"].includes(state)) {
    assert.match(code, /\brequiredColumn\(/, state);
    assert.match(code, /\b(?:column|withholding)\.check\(/, state);
    assert.match(code, /\b(?:column|withholding)\.verify\(\)/, state);
  }
}

test("every state test routes its comparisons through the shared harness", () => {
  for (const { state, file } of tests) checkWiring(state, readFileSync(file, "utf8"));
});

test("direct checks, looser helpers and missing coverage cannot replace a required state comparison", () => {
  for (const [state, bypass] of [
    ["NC", "assert.ok(Math.abs(stateTax.amount + 0.005 - Number(sheet['state-income'])) < 0.01)"],
    ["NC", "assert.ok(stateTax?.amount === Number(sheet['state-income']))"],
    ["ME", "close(cell(pe, 'state_withheld_income_tax') + 0.0001, amount('state-payment'), id, 0.001)"],
  ]) {
    const file = join(statesDir, state, "state.test.ts");
    assert.ok(existsSync(file));
    const source = readFileSync(file, "utf8");
    const changed = source.replace(/(?:column|withholding)\.check\([^;]+;/, `${bypass};`);
    assert.notEqual(source, changed);
    assert.throws(() => checkWiring(state, changed));
    assert.throws(() => checkWiring(state, `${source}\nassert.ok(stateTax?.amount === 0);`));
  }
});
