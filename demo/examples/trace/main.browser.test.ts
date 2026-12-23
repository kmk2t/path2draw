import { draw, moveTool } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { $, button, fire, frames, openPage, uncaptured } from "../../testing/page.ts";
import { bestRoundMs, machineNow } from "../../testing/speed.ts";
import { blank, inkOrPaper, looksOf, pixelsOf } from "../../testing/traced.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

describe("the page trace", () => {
  it("selects the traced picture as one, also when one of its shapes is pressed", async () => {
    openPage(html);
    await import("./main.ts");
    const board = uncaptured($<HTMLCanvasElement>("#board"));
    const status = $("#status");
    await eventually(() => expect(status.textContent).toMatch(/^22 shapes/));

    button("logo").click();
    await eventually(() => expect(status.textContent).toMatch(/^4 shapes/));
    await frames();
    const pixels = () => board.toDataURL();
    const selected = pixels();
    fire(board, "pointerdown", 790, 10);
    fire(board, "pointerup", 790, 10);
    await frames();
    expect(pixels()).not.toBe(selected);
    const onBoard = (x: number, y: number) => {
      const scale = 800 / 900;
      return [x * scale, y * scale + (600 - 600 * scale) / 2] as const;
    };
    const onSquare = onBoard(90, 300);
    fire(board, "pointerdown", ...onSquare);
    fire(board, "pointerup", ...onSquare);
    await frames();
    expect(pixels()).toBe(selected);

    const method = $<HTMLSelectElement>("#method");
    button("photo").click();
    await eventually(() => expect(status.textContent).toMatch(/^22 shapes/));
    method.value = "lineart";
    method.dispatchEvent(new Event("change"));
    await eventually(() => expect(status.textContent).toMatch(/^\d+ shapes .* as \d groups$/));
  });

  it("traces each sample with the method that suits it", async () => {
    openPage(html);
    await import("./main.ts?second-visit");
    const status = $("#status");
    const method = $<HTMLSelectElement>("#method");
    button("fruit").click();
    expect(method.value).toBe("photo");
    await eventually(() => expect(status.textContent).toMatch(/^\d+ shapes/));
    button("crayons").click();
    expect(method.value).toBe("cutout");
    await eventually(() => expect(status.textContent).toMatch(/^2 images/));
    button("thin-pens").click();
    expect(method.value).toBe("lineart");
    await eventually(() => expect(status.textContent).toMatch(/^\d+ shapes .* as 2 groups$/));
  });
});

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  it("drags a group of as many shapes as there can be at 30 frames a second", async () => {
    const LIMIT_MS = 1000 / 30;
    const letters = blank({ width: 2000, height: 1500 });
    letters.fillStyle = "#222";
    letters.font = "70px serif";
    for (let y = 95; y < 1500; y += 95)
      letters.fillText("The quick brown fox jumps over ".repeat(3), 10, y);
    document.body.innerHTML = '<canvas style="width: 800px; height: 600px"></canvas>';
    const board = uncaptured($<HTMLCanvasElement>("canvas"));
    const drawing = draw(board, {
      width: 2000,
      height: 1500,
      background: "#fff",
      tool: moveTool(),
    });
    const ids = drawing.update(await traceImage(letters.canvas));
    expect(ids).toHaveLength(500);
    drawing.select(ids);
    await frames();

    const size = { width: 2000, height: 1500 };
    const middleOf = drawing.selection.bounds!;
    const isInk = looksOf(pixelsOf(letters), inkOrPaper);
    const pressed = isInk.indexOf(1, 700 * size.width);
    const [x, y] = [(pressed % size.width) + 2, Math.floor(pressed / size.width)];
    const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done));
    fire(board, "pointerdown", x, y, {}, size);
    let moved = 0;
    const ms = await bestRoundMs("one frame of the drag", LIMIT_MS, async () => {
      const machine = machineNow("shapes");
      const times: number[] = [];
      let last = await nextFrame();
      for (let i = 0; i < 30; i++) {
        moved += 5;
        fire(board, "pointermove", x + moved, y, {}, size);
        const now = await nextFrame();
        times.push(now - last);
        last = now;
      }
      return { ms: times.sort((a, b) => a - b)[15]!, machine };
    });
    fire(board, "pointerup", x + moved, y, {}, size);
    expect(drawing.selection.bounds!.x - middleOf.x).toBeGreaterThan(100);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
