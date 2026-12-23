import { draw, imageShape } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { convertApp, imageData, tracer } from "../../testing/convert-mount.ts";
import { $, frames, openPage } from "../../testing/page.ts";
import { paintedCanvas } from "../../testing/pictures.ts";
import { bestOfRounds, describeMachine, machineNow } from "../../testing/speed.ts";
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
    let best = Number.POSITIVE_INFINITY;
    let machine = machineNow("shapes");
    for (let i = 0; i < 3; i++) {
      const started = performance.now();
      barButton()?.click();
      await until(isReady);
      await frames();
      const ms = performance.now() - started;
      machine = machineNow("shapes");
      best = Math.min(best, ms / machine.slowness);
      cancel.click();
      expect(isOpen()).toBe(false);
    }
    console.info(`preview of 2000 px: ${best.toFixed(0)}ms on ${describeMachine(machine)}`);
    expect(best).toBeLessThan(1000);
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
    const rounds: number[] = [];
    for (let i = 0; i < 3; i++) {
      await open();
      const started = performance.now();
      convert.click();
      rounds.push(performance.now() - started);
      expect(drawing.shapes).toHaveLength(500);
      drawing.undo();
      drawing.select(["picture"]);
      await frames();
    }
    const { median, report } = bestOfRounds("shapes", 1, {}, () => rounds);
    console.info(`writing 500 shapes: ${report}`);
    expect(median).toBeLessThan(100);
  });
});
