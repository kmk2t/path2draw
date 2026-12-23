import { draw, moveTool } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { $, button, fire, frames, openPage, uncaptured } from "../../testing/page.ts";
import { describeMachine, machineNow } from "../../testing/speed.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";
import { inkOfPaperDrawing, logo, photoOfPaper } from "./samples.ts";

type Picture = HTMLCanvasElement;

function blank({ width, height }: Pick<Picture, "width" | "height">, color = "#fff") {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return ctx;
}

const isDarkAt = (ctx: CanvasRenderingContext2D) => {
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  return Uint8Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4]! < 128 ? 1 : 0));
};

/** The share of the pixels that are ink in one and not in the other, further than 2 pixels from an edge. */
function differentShare(truth: Uint8Array, traced: Uint8Array, width: number): number {
  const EDGE = 2;
  let different = 0;
  truth.forEach((own, i) => {
    if (traced[i] === own) return;
    for (let y = -EDGE; y <= EDGE; y++) {
      for (let x = -EDGE; x <= EDGE; x++) {
        const near = truth[i + y * width + x];
        if (near !== undefined && near !== own) return;
      }
    }
    different++;
  });
  return different / truth.length;
}

describe("the shapes over the sample", () => {
  // One short line of the photo, missing or made up, is about 2 in 10,000
  const DIFFERENT_SHARE_LIMIT = 0.0001;

  it.each([
    ["photo", photoOfPaper, inkOfPaperDrawing],
    ["logo", logo, logo],
  ])("%s: cover its ink and nothing else", async (_, sample, ink) => {
    const picture = sample();
    const truth = blank(picture);
    truth.drawImage(ink(), 0, 0);
    const traced = blank(picture);
    traced.fillStyle = "#000";
    for (const shape of await traceImage(picture)) traced.fill(new Path2D(shape.d as string));
    const share = differentShare(isDarkAt(truth), isDarkAt(traced), picture.width);
    expect(share).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });
});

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
    // The frame of the square of the logo: 900 × 600 pixels are fitted in 800 × 600
    const onSquare = [(90 * 800) / 900, (300 * 800) / 900 + 33] as const;
    fire(board, "pointerdown", ...onSquare);
    fire(board, "pointerup", ...onSquare);
    await frames();
    expect(pixels()).toBe(selected);
  });
});

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  const ROUNDS = 3;

  async function bestMs(name: string, limit: number, round: () => Promise<number>) {
    let best = Infinity;
    for (let i = 0; i < ROUNDS && best >= limit; i++) {
      const machine = machineNow("shapes");
      const ms = await round();
      best = Math.min(best, ms / machine.slowness);
      console.info(`${name}: ${ms.toFixed(1)}ms on ${describeMachine(machine)}`);
    }
    return best;
  }

  it("traces a photo of 2000 pixels within a second", async () => {
    const LIMIT_MS = 1000;
    const photo = photoOfPaper();
    expect(Math.max(photo.width, photo.height)).toBe(2000);
    const ms = await bestMs("traceImage", LIMIT_MS, async () => {
      const started = performance.now();
      await traceImage(photo);
      return performance.now() - started;
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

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
    const isInk = isDarkAt(letters);
    const pressed = isInk.indexOf(1, 700 * size.width);
    const [x, y] = [(pressed % size.width) + 2, Math.floor(pressed / size.width)];
    const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done));
    fire(board, "pointerdown", x, y, {}, size);
    let moved = 0;
    const ms = await bestMs("one frame of the drag", LIMIT_MS, async () => {
      const times: number[] = [];
      let last = await nextFrame();
      for (let i = 0; i < 30; i++) {
        moved += 5;
        fire(board, "pointermove", x + moved, y, {}, size);
        const now = await nextFrame();
        times.push(now - last);
        last = now;
      }
      return times.sort((a, b) => a - b)[15]!;
    });
    fire(board, "pointerup", x + moved, y, {}, size);
    expect(drawing.selection.bounds!.x - middleOf.x).toBeGreaterThan(100);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
