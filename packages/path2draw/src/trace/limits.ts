import type { PathStyle } from "../publicInterface.ts";
import { LONGEST_PATH } from "./curves.ts";

export interface Traced {
  readonly layer: number;
  readonly size: number;
  readonly d: string;
  readonly style: PathStyle;
}

/** What a tracer gives. Shapes with the same `group` belong together */
export interface TracedShape extends Pick<Traced, "d" | "style"> {
  readonly group?: number;
}

function joined(shapes: readonly Traced[]): Traced {
  const first = shapes[0] as Traced;
  const widths = shapes.map(({ style }) => style.lineWidth ?? 0).sort((a, b) => a - b);
  const lineWidth = widths[widths.length >> 1];
  return {
    ...first,
    d: shapes.map((shape) => shape.d).join(""),
    style: lineWidth ? { ...first.style, lineWidth } : first.style,
  };
}

function inFewPaths(shapes: readonly Traced[]): Traced[] {
  const parts: Traced[][] = [];
  let length = Infinity;
  for (const shape of shapes) {
    length += shape.d.length;
    if (length > LONGEST_PATH) {
      parts.push([]);
      length = shape.d.length;
    }
    parts.at(-1)?.push(shape);
  }
  return parts.map(joined);
}

export function withinLimit(traced: readonly Traced[], most: number): readonly Traced[] {
  const smallestFirst = [...traced].sort((a, b) => a.size - b.size);
  const layers = [...new Set(traced.map((shape) => shape.layer))].map((layer) =>
    traced.filter((shape) => shape.layer === layer),
  );
  let out = traced;
  for (let small = 0; out.length > most && small < traced.length; ) {
    small += out.length - most;
    const shared = new Set(smallestFirst.slice(0, small));
    out = layers.flatMap((shapes) => [
      ...shapes.filter((shape) => !shared.has(shape)),
      ...inFewPaths(shapes.filter((shape) => shared.has(shape))),
    ]);
  }
  if (out.length <= most) return out;
  const larger = new Set(smallestFirst.slice(traced.length >> 1));
  return withinLimit(
    traced.filter((shape) => larger.has(shape)),
    most,
  );
}
