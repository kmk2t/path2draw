import { formatNumber } from "../core/commands.ts";
import { exportBox } from "../core/drawn-bounds.ts";
import { pathsOf } from "../core/groups.ts";
import { nameOf } from "../core/markup.ts";
import { renderToSVG, type SVGMotions } from "../core/render-svg.ts";
import { resolveStyle } from "../core/style.ts";
import type { PathShape, Scene, Shape } from "../core/types.ts";
import { isInfinite } from "../core/validate.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import type { Drawing, ToAnimatedSVGOptions } from "../publicInterface.ts";
import { checkDrawing } from "./check-drawing.ts";
import { inOneCycle } from "./cycle.ts";
import {
  boundsOfMotion,
  isPainted,
  lengthOf,
  type Motions,
  type Moving,
  motionsOf,
  movingAround,
} from "./motion.ts";
import { drawnByThePen, isDraw, masksOf } from "./pen.ts";

const n = (value: number): string => formatNumber(value, 6);

const withoutDraw = <Key>(all: ReadonlyMap<Key, Moving>): Map<Key, Moving> =>
  new Map([...all].filter(([, moving]) => !isDraw(moving)));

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
    case "draw":
      return "";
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

function svgMotionsOf(scene: Scene, loop: boolean): SVGMotions | undefined {
  const cycle = loop ? lengthOf(scene).seconds : 0;
  const all = motionsOf(scene);
  const motions: Motions = { shapes: withoutDraw(all.shapes), groups: withoutDraw(all.groups) };
  const { groups } = motions;
  let keyframes = "";
  const animationOf = (
    moving: Pick<Moving, "motion">,
    name: string,
    frames: string,
    easing: "ease-in-out" | "linear" = "ease-in-out",
  ): string => {
    const { duration, delay = 0, repeat = "once" } = moving.motion;
    const again = cycle ? inOneCycle(frames, moving.motion, cycle, easing) : undefined;
    if (again) {
      keyframes += `@keyframes ${name}{${again}}`;
      return `${name} ${n(cycle)}s ${easing} 0s infinite both`;
    }
    keyframes += `@keyframes ${name}{${frames}}`;
    return `${name} ${n(duration)}s ${easing} ${n(delay)}s${REPEATS[repeat]} both`;
  };
  const isMovedShapeByShape = groupsMovedShapeByShape(scene, groups);
  const ofGroups = new Map<string, string>();
  for (const [path, moving] of groups) {
    ofGroups.set(
      path,
      animationOf(moving, `p2d-group-motion-${ofGroups.size + 1}`, keyframesOf(moving)),
    );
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
    const animation = own
      ? [animationOf(own, `p2d-motion-${nameOf(shape.id)}`, keyframesOf(own))]
      : [];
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
  const masks = new Map<string, ReturnType<typeof masksOf>>();
  for (const [id, drawn] of drawnByThePen(scene, all)) {
    let marks = 0;
    masks.set(
      id,
      masksOf(scene.shapes[id] as Shape, drawn, (frames) =>
        animationOf(drawn, `p2d-draw-${++marks}-${nameOf(id)}`, frames, "linear"),
      ),
    );
  }
  if (!keyframes) return undefined;
  return {
    css: `@media (prefers-reduced-motion:no-preference){${keyframes}}`,
    box: exportBox(isInfinite(scene) ? { ...scene, shapes: needed } : scene),
    ofGroup: (path) => (isMovedShapeByShape(path) ? undefined : ofGroups.get(path)),
    of: ({ id }) => ofShapes.get(id),
    masksOf: ({ id }) => masks.get(id),
  };
}

export function animatedSVGOf(drawing: Drawing, options: ToAnimatedSVGOptions = {}): string {
  const { loop = false, ...rest } = options;
  if (typeof loop !== "boolean") throw new TypeError("toAnimatedSVG: loop: pass true or false");
  const scene = toolEnvOf(drawing)?.store.getScene();
  const motions = scene && svgMotionsOf(scene, loop);
  return motions ? renderToSVG(scene, rest, motions) : drawing.toSVG(rest);
}

export function toAnimatedSVG(drawing: Drawing, options?: ToAnimatedSVGOptions): string {
  checkDrawing("toAnimatedSVG", drawing);
  return animatedSVGOf(drawing, options);
}
