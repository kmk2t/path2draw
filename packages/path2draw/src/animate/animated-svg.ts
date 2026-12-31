import { exportBox } from "../core/drawn-bounds.ts";
import { pathsOf } from "../core/groups.ts";
import type { Markup } from "../core/markup.ts";
import { MOVING, renderToSVG, type SVGMotions } from "../core/render-svg.ts";
import { resolveStyle } from "../core/style.ts";
import type { PathShape, Scene, Shape } from "../core/types.ts";
import { isInfinite } from "../core/validate.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import type { Drawing, ToAnimatedSVGOptions } from "../publicInterface.ts";
import { checkDrawing } from "./check-drawing.ts";
import { animationsOf, type Change } from "./frames.ts";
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

/**
 * An animation does not stop by itself for a person who asked for less motion, but `!important` goes
 * before it. `scale(1)` and not `none`, with which WebKit would take the animated attribute.
 */
const AT_REST = `@media (prefers-reduced-motion:reduce){.${MOVING}{transform:scale(1)!important;opacity:1!important;stroke-dashoffset:0!important}}`;

const withoutDraw = <Key>(all: ReadonlyMap<Key, Moving>): Map<Key, Moving> =>
  new Map([...all].filter(([, moving]) => !isDraw(moving)));

function changesOf({ motion, middle: [x, y] }: Moving): Change[] {
  const fromTo = (from: number[], to: number[]) => [
    { at: 0, value: from },
    { at: 1, value: to },
  ];
  switch (motion.type) {
    case "move":
      return [{ transform: "translate", stops: fromTo([0, 0], [motion.x, motion.y]) }];
    case "rotate":
      return [{ transform: "rotate", stops: fromTo([0, x, y], [motion.turns * 360, x, y]) }];
    case "scale": {
      // An SVG scales around its corner: this moves the middle back to where it was
      const back = 1 - motion.scale;
      return [
        { transform: "translate", stops: fromTo([0, 0], [x * back, y * back]) },
        { transform: "scale", adds: true, stops: fromTo([1], [motion.scale]) },
      ];
    }
    case "fade":
      return [
        { attribute: "opacity", stops: motion.to === "in" ? fromTo([0], [1]) : fromTo([1], [0]) },
      ];
    case "blink":
      return [
        {
          attribute: "opacity",
          stops: [
            { at: 0, value: [1] },
            { at: 0.5, value: [0] },
            { at: 1, value: [1] },
          ],
        },
      ];
    case "draw":
      return [];
  }
}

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
  const animationOf = (moving: Moving) =>
    changesOf(moving).flatMap((change) => animationsOf(change, moving.motion, cycle));
  const isMovedShapeByShape = groupsMovedShapeByShape(scene, groups);
  const ofGroups = new Map([...groups].map(([path, moving]) => [path, animationOf(moving)]));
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
    const animation = own ? [animationOf(own)] : [];
    const fades = own && isFade(own);
    ofShapes.set(shape.id, {
      around: fades ? animation : [],
      insideTheFilter: [
        ...paths.map((path) => ofGroups.get(path) as Markup[]),
        ...(fades ? [] : animation),
      ],
      box,
    });
  }
  const masks = new Map<string, ReturnType<typeof masksOf>>();
  for (const [id, drawn] of drawnByThePen(scene, all)) {
    masks.set(
      id,
      masksOf(scene.shapes[id] as Shape, drawn, (stops) =>
        animationsOf({ attribute: "stroke-dashoffset", stops }, drawn.motion, cycle, "linear"),
      ),
    );
  }
  const isDrawn = [...masks.values()].some(({ markup }) => markup.length);
  if (!(ofGroups.size || ofShapes.size || isDrawn)) return undefined;
  return {
    css: AT_REST,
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
