import { formatNumber } from "../core/commands.ts";
import { exportBox } from "../core/drawn-bounds.ts";
import { pathsOf } from "../core/groups.ts";
import { renderToSVG, type SVGMotions } from "../core/render-svg.ts";
import { resolveStyle } from "../core/style.ts";
import type { PathShape, Scene, Shape } from "../core/types.ts";
import { isInfinite } from "../core/validate.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import type { Drawing } from "../publicInterface.ts";
import { checkDrawing } from "./check-drawing.ts";
import {
  boundsOfMotion,
  isPainted,
  type Motions,
  type Moving,
  motionsOf,
  movingAround,
} from "./motion.ts";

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

const isFade = ({ motion: { type } }: Moving): boolean => type === "fade" || type === "blink";

function groupsMovedShapeByShape(scene: Scene, groups: Motions["groups"]) {
  const withEffects = new Set<string>();
  for (const shape of Object.values(scene.shapes)) {
    const { shadow, blur } = resolveStyle(shape.style);
    if (!isPainted(shape) || !(shadow || blur)) continue;
    for (const path of pathsOf(shape)) withEffects.add(path);
  }
  const turns = (path: string): boolean => {
    const moving = groups.get(path);
    return !!moving && !isFade(moving);
  };
  return (path: string): boolean => {
    const outermost = turns(path) && pathsOf({ groups: path.split("/") }).find(turns);
    return !!outermost && withEffects.has(outermost);
  };
}

function svgMotionsOf(scene: Scene): SVGMotions | undefined {
  const motions = motionsOf(scene);
  const { groups } = motions;
  let keyframes = "";
  const animationOf = (moving: Moving, name: string): string => {
    const { duration, delay = 0, repeat = "once" } = moving.motion;
    keyframes += `@keyframes ${name}{${keyframesOf(moving)}}`;
    return `${name} ${n(duration)}s ease-in-out ${n(delay)}s${REPEATS[repeat]} both`;
  };
  const isMovedShapeByShape = groupsMovedShapeByShape(scene, groups);
  const ofGroups = new Map<string, string>();
  for (const [path, moving] of groups) {
    ofGroups.set(path, animationOf(moving, `p2d-group-motion-${ofGroups.size + 1}`));
  }
  const ofShapes = new Map<string, SVGMotion>();
  const needed: Record<string, Shape> = { ...scene.shapes };
  for (const shape of Object.values(scene.shapes)) {
    if (!isPainted(shape)) continue;
    const own = motions.shapes.get(shape.id);
    const innermost = own ? [own] : [];
    const around = movingAround(shape, motions);
    const paths = pathsOf(shape).filter((path) => groups.has(path) && isMovedShapeByShape(path));
    const inside = paths.map((path) => groups.get(path) as Moving);
    const wholeWay = boundsOfMotion(shape, ...around, ...innermost);
    const box = boundsOfMotion(shape, ...inside, ...innermost);
    if (!box || !wholeWay || !(own || around.length)) continue;
    needed[shape.id] = boxAsShape(shape, wholeWay);
    if (!own && !paths.length) continue;
    const animation = own ? [animationOf(own, `p2d-motion-${shape.id}`)] : [];
    const fades = own && isFade(own);
    ofShapes.set(shape.id, {
      around: fades ? animation : [],
      insideTheFilter: [
        ...paths.map((path) => ofGroups.get(path) as string),
        ...(fades ? [] : animation),
      ],
      box,
    });
  }
  if (!keyframes) return undefined;
  return {
    css: `@media (prefers-reduced-motion:no-preference){${keyframes}}`,
    box: exportBox(isInfinite(scene) ? { ...scene, shapes: needed } : scene),
    ofGroup: (path) => (isMovedShapeByShape(path) ? undefined : ofGroups.get(path)),
    of: ({ id }) => ofShapes.get(id),
  };
}

export function animatedSVGOf(
  drawing: Drawing,
  options: { readonly precision?: number } = {},
): string {
  const scene = toolEnvOf(drawing)?.store.getScene();
  const motions = scene && svgMotionsOf(scene);
  return motions ? renderToSVG(scene, options, motions) : drawing.toSVG(options);
}

export function toAnimatedSVG(drawing: Drawing): string {
  checkDrawing("toAnimatedSVG", drawing);
  return animatedSVGOf(drawing);
}
