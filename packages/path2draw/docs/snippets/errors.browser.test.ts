import { describe, expect, it, vi } from "vitest";
import { page } from "../../testing/docs-page.ts";

describe("README examples", () => {
  it("errors: invalid path data throws ValidationError and writes nothing", async () => {
    page();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await import("./errors.ts");
    expect(log.mock.calls[0]?.[0]).toBe("d");
    expect(typeof log.mock.calls[0]?.[1]).toBe("string");
    expect(log.mock.calls[1]).toEqual([0]);
  });
});
