import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { unlinkSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("scoped npm checks compact passing tests and keep the failing exit code", t => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  for (const script of ["check:auto -- origin/main HEAD", "check:us", "check:ca"]) {
    const event = {
      hook_event_name: "PostToolUse",
      tool_name: "exec_command",
      tool_input: { cmd: `fnm exec --using=26 npm run ${script}`, workdir: cwd },
      tool_response: { output: `${"✔ passing test (1ms)\n".repeat(100)}✖ currency mismatch`, exit_code: 1 },
    };
    const response = execFileSync("python3", ["-B", "scripts/trim-test-output.py", "--codex"], {
      cwd,
      input: JSON.stringify(event),
      encoding: "utf8",
    });
    const { stopReason } = JSON.parse(response);
    const log = stopReason.match(/^Full original output: (.+)$/m)?.[1];
    assert.ok(log, script);
    t.after(() => unlinkSync(log));
    assert.match(stopReason, /exit code: 1/);
    assert.match(stopReason, /✖ currency mismatch/);
    assert.doesNotMatch(stopReason, /✔ passing test/);
  }
});

test("project test-output hooks preserve diagnostics for Codex and Claude", () => {
  const result = spawnSync(
    "python3",
    ["-B", "-m", "unittest", "discover", "-s", "tests", "-p", "test_trim_test_output.py"],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      encoding: "utf8",
      env: { ...process.env, TEST_NODE: process.execPath },
      timeout: 30_000,
    },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
