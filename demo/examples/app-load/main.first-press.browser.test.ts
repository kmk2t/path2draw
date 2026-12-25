import { penTool } from "path2draw";
import { expect, it } from "vitest";
import { drawLine, fire, frames, key, setup } from "../../testing/app-main-mount.ts";
import { requestsOf } from "../../testing/convert-on-press.ts";
import { until } from "../../testing/wait.ts";

const REST = /\/dist\/rest-[^/]*\.js/;
const PAPER = { width: 800, height: 600 };

// The rest of the app loads once for a page, so every app of this file is mounted before it has
it("what is pressed before the rest of the app is there happens when it is", async () => {
  const tools = setup(PAPER);
  tools.app.tool = "rect";
  drawLine(tools.canvas);
  drawLine(tools.canvas);
  expect(tools.app.drawing.shapes).toHaveLength(0);

  const stillPressed = setup(PAPER);
  stillPressed.app.tool = "ellipse";
  fire(stillPressed.canvas, "pointerdown", [0.2, 0.2]);
  fire(stillPressed.canvas, "pointermove", [0.4, 0.4]);

  const left = setup(PAPER);
  left.app.tool = "rect";
  drawLine(left.canvas);
  left.app.tool = "pen";

  const keys = setup(PAPER);
  drawLine(keys.canvas);
  keys.app.drawing.select(keys.app.drawing.shapes.map(({ id }) => id));
  key(keys.root, { key: "Delete" });

  const named = setup({
    ...PAPER,
    tools: [
      "pen",
      {
        id: "mine",
        label: "duplicate",
        icon: "",
        paints: true,
        selects: false,
        make: () => penTool(),
      },
    ],
  });

  const gone = setup(PAPER);
  gone.toggle().click();
  gone.app.destroy();

  const changedMind = setup(PAPER);
  changedMind.toggle().click();
  fire(changedMind.canvas, "pointerdown", [0.5, 0.5]);
  fire(changedMind.canvas, "pointerup", [0.5, 0.5]);

  const opened = setup(PAPER);
  opened.toggle().click();
  opened.toggle().click();
  expect(opened.toggle().getAttribute("aria-busy")).toBe("true");
  expect(opened.side().hidden).toBe(true);

  await until(() => !opened.side().hidden);
  await frames();
  expect(requestsOf(REST)).toBe(1);
  expect(opened.toggle().hasAttribute("aria-busy")).toBe(false);
  expect(opened.toggle().getAttribute("aria-expanded")).toBe("true");
  expect(changedMind.side().hidden).toBe(true);
  expect(gone.container.childElementCount).toBe(0);
  // An app that nobody pressed gets its rest when the page is idle
  await until(() => named.part('[data-tool="mine"]')?.title === "Duplicate");
  expect(keys.app.drawing.shapes).toHaveLength(0);
  expect(left.app.drawing.shapes).toHaveLength(0);

  expect(tools.app.drawing.shapes).toHaveLength(2);
  tools.app.drawing.undo();
  expect(tools.app.drawing.shapes).toHaveLength(1);

  expect(stillPressed.app.drawing.active).toBe(true);
  fire(stillPressed.canvas, "pointermove", [0.6, 0.6]);
  fire(stillPressed.canvas, "pointerup", [0.6, 0.6]);
  expect(stillPressed.app.drawing.shapes).toHaveLength(1);
});
