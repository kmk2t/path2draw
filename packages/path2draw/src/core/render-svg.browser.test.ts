import { describe, expect, it } from "vitest";
import { BAD_RATIO_LIMIT, compare, loadRaster, svgRaster } from "../../testing/pixels.ts";
import { fixtures } from "../../testing/render/fixtures.ts";
import { renderToSVG } from "./render-svg.ts";

const goldenUrls = import.meta.glob<string>("../../testing/fixtures/golden/*.png", {
  query: "?url",
  import: "default",
  eager: true,
});

describe("renderToSVG, drawn by the browser as an <img>, matches the golden (testing/fixtures/golden)", () => {
  for (const [name, scene] of Object.entries(fixtures)) {
    it(name, async () => {
      const url = goldenUrls[`../../testing/fixtures/golden/${name}.png`];
      expect(url, `golden not found: ${name}`).toBeTypeOf("string");
      const { ratio, message } = await compare(
        `render-svg.golden.${name}`,
        await loadRaster(url as string),
        await svgRaster(renderToSVG(scene), scene.width, scene.height),
      );
      expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
    });
  }
});
