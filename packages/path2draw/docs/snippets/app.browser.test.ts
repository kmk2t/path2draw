import { describe, expect, it, vi } from "vitest";
import { APP, appCanvas, drawAcross, shapesIn } from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";

describe("README of the repository", () => {
  it("app: the whole app is in #app, and a line is kept under storageKey", async () => {
    page(APP);
    await import("./app.ts");
    expect(document.querySelector("#app .p2d-app")).not.toBeNull();
    expect(localStorage.getItem("my-drawing")).toBeNull();

    await drawAcross(appCanvas());
    await vi.waitFor(() => expect(shapesIn(localStorage.getItem("my-drawing"))).toBe(1));
  });
});
