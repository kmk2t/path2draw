import { describe, expect, it } from "vitest";
import { drawLine, setup } from "../../testing/app-main-mount.ts";
import { axeViolations } from "../../testing/ui.ts";

describe("the app", () => {
  describe("axe-core finds no violation", () => {
    for (const theme of ["light", "dark"] as const) {
      it(`wide, ${theme}`, async () => {
        const { app, root, canvas } = setup({ theme }, 1000);
        drawLine(canvas);
        app.drawing.select(app.drawing.paths[0] as Path2D);
        expect(await axeViolations(root)).toEqual([]);
      });

      for (const labels of ["en", "ja"] as const) {
        for (const width of [1000, 390]) {
          it(`with the details of a shape, its style details and its path data open,${width}px, ${theme}, ${labels}`, async () => {
            const { app, root, canvas, toggle } = setup({ theme, lang: labels }, width, 700);
            drawLine(canvas);
            if (width < 640) toggle().click();
            app.drawing.select(app.drawing.paths[0] as Path2D);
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

    it("empty, with the hint", async () => {
      const { root } = setup({}, 390, 700);
      expect(await axeViolations(root)).toEqual([]);
    });
  });
});
