import { expect, it } from "vitest";
// @ts-expect-error the script has no types
import { requestLog } from "./request-log.mjs";

it("lists what did not finish, how long it waits, and what failed", () => {
  let time = 0;
  const log = requestLog(() => time);
  log.start("a", "/index.html");
  log.end("a");
  log.start("b", "/main.ts");
  log.start("c", "/page.css");
  log.note("c", "status 200");
  log.start("d", "/gone.png");
  log.end("d", "closed before the end");
  time = 30_000;
  expect(log.report("the browser").split("\n")).toEqual([
    "the browser: 4 requests, 2 not finished, 1 failed",
    "    not finished: /main.ts (no response, for 30.0 s)",
    "    not finished: /page.css (status 200, for 30.0 s)",
    "    failed: /gone.png (closed before the end)",
  ]);
  log.clear();
  expect(log.report("the browser")).toBe("the browser: 0 requests, 0 not finished, 0 failed");
});
