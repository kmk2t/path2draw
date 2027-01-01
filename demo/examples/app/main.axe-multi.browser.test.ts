import { describe, expect, it } from "vitest";
import { setup } from "../../testing/app-main-mount.ts";
import { axeViolations, openLayers } from "../../testing/ui.ts";

describe("the app with several shapes selected", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const lang of ["en", "ja"] as const) {
      it(`axe-core finds no violation, ${theme}, ${lang}`, async () => {
        const { app, root } = setup({ theme, lang }, 1000, 700);
        openLayers(root);
        app.drawing.update([
          { id: "a", d: "M10 10L100 100", style: { strokeStyle: "#e03131", lineWidth: 5 } },
          {
            id: "b",
            d: "M200 200L300 200L300 300L200 300Z",
            style: { strokeStyle: "#1c7ed6", fillStyle: "#ffd43b", lineWidth: 2, globalAlpha: 0.5 },
          },
          { id: "c", d: "M400 100L500 200", style: { strokeStyle: "#2f9e44", lineWidth: 5 } },
        ]);
        app.drawing.select(["a", "b"]);
        const current = root.querySelectorAll('.p2d-layer-row[aria-current="true"]');
        expect(current.length).toBeGreaterThanOrEqual(2);
        const inspector = root.querySelector<HTMLElement>(".p2d-inspector") as HTMLElement;
        expect(inspector.checkVisibility()).toBe(true);
        expect(
          inspector.querySelector<HTMLOutputElement>(":scope > .p2d-inspector-row > output")?.value,
        ).toBe(lang === "en" ? "Mixed" : "いろいろ");
        expect(await axeViolations(root)).toEqual([]);
      });
    }
  }
});
// 時間を測るための一時的な行
