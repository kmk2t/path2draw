import { describe, expect, it } from "vitest";
import { drawLine, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, openLayers, openSettings } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

describe("the app", () => {
  describe("axe-core finds no violation", () => {
    for (const theme of ["light", "dark"] as const) {
      it(`wide, ${theme}`, async () => {
        const { app, root, canvas } = setup({ theme }, 1000);
        drawLine(canvas);
        expect(await axeViolations(root)).toEqual([]);
        openLayers(root);
        app.drawing.select([app.drawing.shapes[0]!.id]);
        expect(await axeViolations(root)).toEqual([]);
      });

      for (const labels of ["en", "ja"] as const) {
        for (const width of [1000, 390]) {
          it(`with the details of a shape, its style details and its path data open,${width}px, ${theme}, ${labels}`, async () => {
            const { app, root, canvas } = setup({ theme, lang: labels }, width, 700);
            drawLine(canvas);
            openLayers(root);
            app.drawing.select([app.drawing.shapes[0]!.id]);
            if (width < 640) openSettings(root);
            for (const details of root.querySelectorAll(".p2d-inspector details")) {
              (details as HTMLDetailsElement).open = true;
            }
            expect(await axeViolations(root)).toEqual([]);
          });
        }
      }

      it(`narrow with the sheet open, ${theme}`, async () => {
        const { root, canvas, toggle } = setup({ theme }, 390, 700);
        drawLine(canvas);
        toggle().click();
        expect(await axeViolations(root)).toEqual([]);
      });

      for (const [name, width] of [
        ["wide", 1000],
        ["narrow", 390],
      ] as const) {
        for (const opener of [".p2d-zoom-level", ".p2d-export button", ".p2d-tool-more"]) {
          it(`${name} with what ${opener} opens, ${theme}`, async () => {
            const { root, canvas, part } = setup({ theme }, width, 700);
            drawLine(canvas);
            const button = part(opener) as HTMLElement;
            button.click();
            await eventually(() => expect(button.getAttribute("aria-expanded")).toBe("true"));
            expect(await axeViolations(root)).toEqual([]);
          });
        }
      }

      it(`with parts turned off and disabled, ${theme}`, async () => {
        const { app, root, canvas } = setup(
          { theme, tools: ["pen", "eraser"], colors: false, undo: false, export: ["png"] },
          390,
          700,
        );
        drawLine(canvas);
        app.disabled = true;
        expect(await axeViolations(root)).toEqual([]);
      });
    }

    it("empty, with the hint of the page", async () => {
      const { root } = setup({ labels: { drawHere: "Draw here" } }, 390, 700);
      expect(await axeViolations(root)).toEqual([]);
    });
  });
});
