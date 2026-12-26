import { relative } from "node:path";

export const usage = { source: "unused" };

// Include module evaluation in the cost of each isolated production fixture consumer.
if (process.env.GITHUB_ACTIONS && process.env.NODE_TEST_CONTEXT) {
  process.once("exit", () => {
    const file = relative(process.cwd(), process.argv[1]);
    const peak = process.resourceUsage().maxRSS;
    console.log("US fixture", file, process.uptime().toFixed(2), "s", peak, "KiB", usage.source);
  });
}
