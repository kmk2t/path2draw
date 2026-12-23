// Temporary: tells the numbers of WebKit on Linux. It fails on purpose, so that CI keeps the pictures.
import type { PathStyle } from "path2draw";
import { expect, it } from "vitest";
import { drawScene } from "../../testing/color-and-width-fixtures.ts";
import { effects } from "../../testing/effects-fixtures.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { newCanvas, svgRaster, writePng } from "../../testing/pixels.ts";
import { diffRaw, type Raster } from "../../testing/render/diff.ts";

type EffectName = keyof typeof effects;

async function pictures(name: EffectName, scale: number, style: PathStyle, dx: number, dy: number) {
  const calls = stubEncoder();
  await drawScene(effects[name]).drawing.toBlob({ scale });
  const { drawing } = drawScene(effects[name]);
  const [a, b, c, d, e, f] = drawing.shapes[0]?.transform ?? [1, 0, 0, 1, 0, 0];
  drawing.update([{ id: "a", style, transform: [a, b, c, d, e + dx, f + dy] }]);
  const svg = await svgRaster(drawing.toSVG(), 120 * scale, 120 * scale);
  return { svg, drawn: calls.at(-1)?.raster as Raster };
}

async function save(file: string, raster: Raster) {
  const { canvas, ctx } = newCanvas(raster.width, raster.height);
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height),
    0,
    0,
  );
  await writePng(`__diff__/measure.${file}.png`, canvas);
}

it("measures", async () => {
  const lines: string[] = [];
  for (const scale of [1, 2]) {
    for (const name of Object.keys(effects) as EffectName[]) {
      const percent = async (style: PathStyle = {}, dx = 0, dy = 0) => {
        const { svg, drawn } = await pictures(name, scale, style, dx, dy);
        return (diffRaw(svg, drawn).ratio * 100).toFixed(2);
      };
      const row = [`right=${await percent()}`];
      row.push(`no-shadow=${await percent({ shadowColor: undefined })}`);
      row.push(`shadow+4=${await percent({ shadowOffsetX: 14 })}`);
      row.push(`half-shadow-blur=${await percent({ shadowBlur: 5 })}`);
      row.push(`no-blur=${await percent({ blur: undefined })}`);
      for (const by of [-1, -0.5, -0.25, 0.25, 0.5, 1]) {
        row.push(`x${by}=${await percent({}, by, 0)} y${by}=${await percent({}, 0, by)}`);
      }
      lines.push(`MEASURE scale${scale} ${name}: ${row.join(" ")}`);
    }
  }
  const { svg, drawn } = await pictures("one-shadow-of-a-fill-and-its-line", 2, {}, 0, 0);
  await save("svg", svg);
  await save("drawn", drawn);
  console.log(lines.join("\n"));
  expect.fail("measured");
}, 60_000);
