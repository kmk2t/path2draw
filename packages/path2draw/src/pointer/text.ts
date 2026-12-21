import { lineHeightOf } from "../core/text.ts";
import type { TextToolOptions } from "../publicInterface.ts";
import { openTextField, type TextField, textFieldLabel } from "./text-field.ts";
import { checkOptionalColor, checkOptionalPositive, defineTool, type Tool } from "./tool.ts";

export type { TextToolOptions };

const FAMILIES = ["sans-serif", "serif", "monospace"] as const;

export function textTool(options: TextToolOptions = {}): Tool {
  checkOptionalPositive("textTool", "size", options.size);
  checkOptionalColor("textTool", "fillStyle", options.fillStyle);
  if (options.family !== undefined && !FAMILIES.includes(options.family)) {
    throw new TypeError(`textTool: family must be "sans-serif", "serif" or "monospace"`);
  }
  const label = textFieldLabel("textTool", options.label);
  const { size = 20, family = "sans-serif" } = options;
  let field: TextField | null = null;
  return defineTool(
    (press, env) => {
      if (field) {
        field.end();
        return null;
      }
      if (!env.canvas || !env.toClient) return null;
      const fill = options.fillStyle ?? env.color?.() ?? "#000";
      const top = press.y - lineHeightOf(size) / 2;
      return {
        end() {
          field = openTextField(env, {
            text: { value: "", size, family },
            fill,
            at: [1, 0, 0, 1, press.x, top],
            label,
            ended: () => {
              field = null;
            },
          });
        },
      };
    },
    {
      overlay() {
        field?.place();
      },
      finish() {
        return field?.end() ?? false;
      },
    },
  );
}
