import { draw } from "path2draw";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { frames } from "../../testing/page.ts";

const COLUMNS = 20;
const ROWS = 15;
const GAP = 40;
const EDGE_SMOOTHING = 64;

/** A grid of 300 squares of 20 units, 40 apart, on a drawing of 800 × 600 shown at one CSS pixel per unit. */
function gridDrawing() {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:800px;height:600px";
  document.body.append(canvas);
  const drawing = draw(canvas, { width: 800, height: 600, background: "#fff", maxPixelRatio: 1 });
  onTestFinished(() => drawing.destroy());
  const squares: { id: string; d: string; style: { fillStyle: string } }[] = [];
  for (let i = 0; i < COLUMNS; i++) {
    for (let j = 0; j < ROWS; j++) {
      const x = i * GAP + 10;
      const y = j * GAP + 10;
      squares.push({ id: `s-${i}-${j}`, d: `M${x} ${y}h20v20h-20Z`, style: { fillStyle: "#c00" } });
    }
  }
  drawing.update(squares);
  return { canvas, drawing };
}

/** How many shapes the canvas is asked to draw (fill and stroke calls) while `redraw` runs. */
function drawnBy(redraw: () => void): number {
  const fill = vi.spyOn(CanvasRenderingContext2D.prototype, "fill");
  const stroke = vi.spyOn(CanvasRenderingContext2D.prototype, "stroke");
  redraw();
  const count = fill.mock.calls.length + stroke.mock.calls.length;
  fill.mockRestore();
  stroke.mockRestore();
  return count;
}

describe("a redraw draws only the shapes in view", () => {
  it("draws all of them at zoom 1, and the ones that reach into the view when zoomed in", async () => {
    const { drawing } = gridDrawing();
    await frames();
    expect(drawnBy(() => drawing.redraw())).toBe(COLUMNS * ROWS);

    // zoom 4 at the top left: 200 × 150 units in view, the squares of 5 columns and 4 rows
    drawing.changeCanvas({ zoom: 4, at: { x: 0, y: 0 } });
    await frames();
    expect(drawnBy(() => drawing.redraw())).toBe(5 * 4);

    // 102.5 units (410 CSS pixels) to the right and down: x 102.5 to 302.5, y 102.5 to 252.5
    drawing.changeCanvas({ scrollBy: { x: 410, y: 410 } });
    await frames();
    expect(drawnBy(() => drawing.redraw())).toBe(6 * 5);
  });

  it("draws a shape outside the view when its line reaches into it, and one moved into it by transform", async () => {
    const { drawing } = gridDrawing();
    drawing.update([
      {
        id: "thick",
        d: "M20 250H60",
        style: { strokeStyle: "#00c", lineWidth: 260, lineCap: "butt", lineJoin: "bevel" },
      },
      {
        id: "moved",
        d: "M700 500h20v20h-20Z",
        transform: [1, 0, 0, 1, -690, -490],
        style: { fillStyle: "#0c0" },
      },
    ]);
    drawing.changeCanvas({ zoom: 4, at: { x: 0, y: 0 } });
    await frames();
    // the 20 squares in view, the line (its edge at y 120 is in the view) and the moved shape
    expect(drawnBy(() => drawing.redraw())).toBe(5 * 4 + 2);
    drawing.update([{ id: "thick", style: { lineWidth: 20 } }]);
    expect(drawnBy(() => drawing.redraw())).toBe(5 * 4 + 1);
  });

  it("looks the same as drawing every shape", async () => {
    const { canvas, drawing } = gridDrawing();
    drawing.update([
      {
        id: "curve",
        d: "M150 400C250 300 350 500 450 400",
        style: { strokeStyle: "#00c", lineWidth: 9, lineCap: "round" },
      },
    ]);
    drawing.changeCanvas({ zoom: 3, at: { x: 0, y: 0 } });
    drawing.changeCanvas({ scrollBy: { x: 300, y: 600 } });
    await frames();
    drawing.redraw();

    // toBlob draws every shape: the view (100, 200 units in, at 3 pixels each) is a part of it
    const whole = await createImageBitmap(await drawing.toBlob({ scale: 3 }), {
      colorSpaceConversion: "none",
    });
    const part = document.createElement("canvas");
    part.width = canvas.width;
    part.height = canvas.height;
    const ctx = part.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    ctx.drawImage(whole, 300, 600, part.width, part.height, 0, 0, part.width, part.height);

    const read = (c: HTMLCanvasElement) =>
      (c.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height).data;
    const seen = read(canvas);
    const expected = read(part);
    // The edges may be smoothed a little differently (WebKit and Firefox on macOS draw the large
    // canvas of toBlob otherwise: up to about 40 of 255 on a channel); a shape left out is a
    // difference of 200 or more (red #c00 or blue #00c on white)
    let different = 0;
    for (let p = 0; p < seen.length; p += 4) {
      for (let c = 0; c < 4; c++) {
        if (Math.abs((seen[p + c] ?? 0) - (expected[p + c] ?? 0)) > EDGE_SMOOTHING) {
          different++;
          break;
        }
      }
    }
    expect(different).toBe(0);
    expect(seen.some((value, i) => i % 4 === 0 && value < 255)).toBe(true);
  });
});
// 時間を測るための一時的な行
