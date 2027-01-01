import { draw, imageShape } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { convertApp, imageData, tracer } from "../../testing/convert-mount.ts";
import { $, frames, openPage } from "../../testing/page.ts";
import { paintedCanvas } from "../../testing/pictures.ts";
import { bestRoundMs, machineNow } from "../../testing/speed.ts";
import { until } from "../../testing/wait.ts";
import { photoOfPaper } from "../trace/samples.ts";
import html from "./index.html?raw";

const inThePage = (name: string) => $<HTMLButtonElement>(`.p2d-app button[aria-label="${name}"]`);

describe("the page app-trace", () => {
  it("starts with a photo that is selected, and converts it in two presses", async () => {
    openPage(html);
    await import("./main.ts");
    await frames();
    const button = inThePage("Convert to shapes");
    expect(button.checkVisibility()).toBe(true);
    button.click();
    await until(() => document.querySelector(".p2d-convert") !== null);
    const convert = [...document.querySelectorAll<HTMLButtonElement>(".p2d-convert button")].at(-1);
    await until(() => convert?.getAttribute("aria-disabled") !== "true");
    expect($(".p2d-convert [role=status]").textContent).toMatch(/^Shapes: \d+$/);
    convert?.click();
    expect(inThePage("Duplicate").checkVisibility()).toBe(true);
  });
});

const sampleOf2000Px = () =>
  paintedCanvas(2000, 1500, (ctx) => ctx.drawImage(photoOfPaper(), 0, 0, 2000, 1500));

describe.runIf(server.browser === "chromium")("the speed", () => {
  it("shows the preview of an image of 2000 px within a second of the press", async () => {
    const board = draw(document.createElement("canvas"), { width: 800, height: 600 });
    const { image, d } = await imageShape(sampleOf2000Px(), board);
    board.destroy();
    if (!image || typeof d !== "string") throw new Error("there is no image");
    const { barButton, isReady, cancel, isOpen } = await convertApp(
      { trace: traceImage },
      { image: imageData("picture", { d, image }) },
    );
    const LIMIT_MS = 1000;
    const best = await bestRoundMs("preview of 2000 px", LIMIT_MS, async () => {
      const started = performance.now();
      barButton()?.click();
      await until(isReady);
      await frames();
      const ms = performance.now() - started;
      const machine = machineNow("shapes");
      cancel.click();
      expect(isOpen()).toBe(false);
      return { ms, machine };
    });
    expect(best).toBeLessThan(LIMIT_MS);
  });

  it("writes the most shapes there can be, 500, within 100 ms", async () => {
    const { trace } = tracer(() =>
      Array.from({ length: 500 }, (_, i) => {
        const [x, y] = [(i % 25) * 8, Math.floor(i / 25) * 5];
        const curves = Array.from(
          { length: 40 },
          (_, n) => `C${x} ${y + n / 10} ${x + 6} ${y} ${x + 6} ${y + 4}`,
        );
        return {
          d: `M${x} ${y}${curves.join("")}Z`,
          style: { fillStyle: "#123456" },
          groups: ["g"],
        };
      }),
    );
    const { open, convert, drawing } = await convertApp({ trace });
    const LIMIT_MS = 100;
    // The browser makes several rounds in a row twice as slow now and then, whatever the code is
    const ROUNDS = 10;
    const best = await bestRoundMs(
      "writing 500 shapes",
      LIMIT_MS,
      async () => {
        await open();
        const started = performance.now();
        convert.click();
        const ms = performance.now() - started;
        const machine = machineNow("shapes");
        expect(drawing.shapes).toHaveLength(500);
        drawing.undo();
        drawing.select(["picture"]);
        await frames();
        return { ms, machine };
      },
      ROUNDS,
    );
    expect(best).toBeLessThan(LIMIT_MS);
  });
});
