import { fillTextLines } from "../canvas/draw.ts";
import { isTextFamily, lineHeightOf, TEXT_FAMILIES } from "../core/text.ts";
import type { TextToolOptions } from "../publicInterface.ts";
import { keepCaretsInSight } from "./caret-in-view.ts";
import { DEFAULT_SELECTION_COLOR } from "./frame.ts";
import { textSize } from "./text-box.ts";
import { openTextField, type TextField, textFieldLabel } from "./text-field.ts";
import { textSizings } from "./text-sizing.ts";
import {
  checkOptionalBoolean,
  checkOptionalColor,
  checkOptionalPositive,
  defineTool,
  type Tool,
} from "./tool.ts";
import { pressedText, type TracedText, tracedText } from "./traced-text.ts";
import type { PointerSample } from "./track.ts";

export type { TextToolOptions };

const SAMPLE = "Aa";
const SAMPLE_ALPHA = 0.6;

export function textTool(options: TextToolOptions = {}): Tool {
  checkOptionalPositive("textTool", "size", options.size);
  checkOptionalColor("textTool", "fillStyle", options.fillStyle);
  checkOptionalBoolean("textTool", "sizeByDrag", options.sizeByDrag);
  if (options.family !== undefined && !isTextFamily(options.family)) {
    throw new TypeError(`textTool: family must be one of ${TEXT_FAMILIES.join(", ")}`);
  }
  const label = textFieldLabel("textTool", options.label);
  const { size = 20, family = "sans-serif", sizeByDrag = false } = options;
  keepCaretsInSight();
  let field: TextField | null = null;
  let preview: (TracedText & { readonly fill: string }) | null = null;
  return defineTool(
    (press, env) => {
      if (field) {
        field.end();
        return null;
      }
      if (!env.canvas || !env.toClient) return null;
      const fill = options.fillStyle ?? env.color?.() ?? "#000";
      const sizing = sizeByDrag ? textSizings.get(env.canvas) : undefined;
      const usualSize = sizing?.size ?? size;
      const lineTo = (to: PointerSample): TracedText | null =>
        sizeByDrag ? tracedText(press, to, usualSize, env.unitsPerPixel?.() ?? 1) : null;
      const show = (line: TracedText | null): void => {
        if (!line && !preview) return;
        preview = line && { ...line, fill };
        env.redraw?.();
      };
      return {
        move(samples) {
          const last = samples.at(-1);
          if (last) show(lineTo(last));
        },
        end(sample) {
          show(null);
          const place = lineTo(sample) ?? pressedText(press, usualSize);
          field = openTextField(env, {
            text: { value: "", size: place.size, family },
            fill,
            at: [1, 0, 0, 1, place.x, place.top],
            label,
            sizing,
            ended: () => {
              field = null;
            },
          });
        },
        cancel() {
          show(null);
        },
      };
    },
    {
      overlay(ctx, _scene, env) {
        field?.place();
        if (!preview) return;
        const text = { value: SAMPLE, size: preview.size, family };
        const width = Math.max(preview.width, textSize(text).width);
        ctx.save();
        ctx.translate(preview.x, preview.top);
        ctx.strokeStyle = DEFAULT_SELECTION_COLOR;
        ctx.lineWidth = env.unitsPerPixel?.() ?? 1;
        ctx.strokeRect(0, 0, width, lineHeightOf(preview.size));
        ctx.globalAlpha = SAMPLE_ALPHA;
        ctx.fillStyle = preview.fill;
        fillTextLines(ctx, text);
        ctx.restore();
      },
      finish() {
        return field?.end() ?? false;
      },
    },
  );
}
