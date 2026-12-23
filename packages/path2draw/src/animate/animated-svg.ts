import { formatNumber } from "../core/commands.ts";
import { exportBox } from "../core/drawn-bounds.ts";
import { renderToSVG, type SVGMotions } from "../core/render-svg.ts";
import type { PathShape, Scene, Shape } from "../core/types.ts";
import { isInfinite } from "../core/validate.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import type { Drawing } from "../publicInterface.ts";
import { checkDrawing } from "./check-drawing.ts";
import { boundsOfMotion, type Moving, movingOf } from "./motion.ts";

const n = (value: number): string => formatNumber(value, 6);

function keyframesOf({ motion, middle: [x, y] }: Moving): string {
  const fromTo = (from: string, to: string) => `from{${from}}to{${to}}`;
  const aroundTheMiddle = (change: string) =>
    `transform:translate(${n(x)}px,${n(y)}px) ${change} translate(${n(-x)}px,${n(-y)}px)`;
  switch (motion.type) {
    case "move":
      return fromTo(
        "transform:translate(0px,0px)",
        `transform:translate(${n(motion.x)}px,${n(motion.y)}px)`,
      );
    case "rotate":
      return fromTo(
        aroundTheMiddle("rotate(0turn)"),
        aroundTheMiddle(`rotate(${n(motion.turns)}turn)`),
      );
    case "scale":
      return fromTo(aroundTheMiddle("scale(1)"), aroundTheMiddle(`scale(${n(motion.scale)})`));
    case "fade":
      return motion.to === "in"
        ? fromTo("opacity:0", "opacity:1")
        : fromTo("opacity:1", "opacity:0");
    case "blink":
      return "0%,100%{opacity:1}50%{opacity:0}";
  }
}

const REPEATS = { once: "", loop: " infinite", alternate: " infinite alternate" };

type SVGMotion = NonNullable<ReturnType<SVGMotions["of"]>>;

function boxAsShape({ id, z }: Shape, { x, y, width, height }: SVGMotion["box"]): PathShape {
  const d = `M${x} ${y}h${width}v${height}h${-width}Z`;
  return { type: "path", id, z, d, style: { fillStyle: "#000" } };
}

function motionsOf(scene: Scene): SVGMotions | undefined {
  const motions = new Map<string, SVGMotion>();
  const needed: Record<string, Shape> = { ...scene.shapes };
  let keyframes = "";
  for (const shape of Object.values(scene.shapes)) {
    const moving = movingOf(shape);
    const box = moving && boundsOfMotion(shape, moving);
    if (!box) continue;
    const { type, duration, delay = 0, repeat = "once" } = moving.motion;
    const name = `p2d-motion-${shape.id}`;
    keyframes += `@keyframes ${name}{${keyframesOf(moving)}}`;
    motions.set(shape.id, {
      animation: `${name} ${n(duration)}s ease-in-out ${n(delay)}s${REPEATS[repeat]} both`,
      aroundTheFilter: type === "fade" || type === "blink",
      box,
    });
    needed[shape.id] = boxAsShape(shape, box);
  }
  if (!motions.size) return undefined;
  return {
    css: `@media (prefers-reduced-motion:no-preference){${keyframes}}`,
    box: exportBox(isInfinite(scene) ? { ...scene, shapes: needed } : scene),
    of: ({ id }) => motions.get(id),
  };
}

export function animatedSVGOf(
  drawing: Drawing,
  options: { readonly precision?: number } = {},
): string {
  const scene = toolEnvOf(drawing)?.store.getScene();
  const motions = scene && motionsOf(scene);
  return motions ? renderToSVG(scene, options, motions) : drawing.toSVG(options);
}

export function toAnimatedSVG(drawing: Drawing): string {
  checkDrawing("toAnimatedSVG", drawing);
  return animatedSVGOf(drawing);
}
