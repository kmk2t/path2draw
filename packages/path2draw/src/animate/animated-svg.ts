import { exportBox } from "../core/drawn-bounds.ts";
import { pathsOf } from "../core/groups.ts";
import { resolveStyle } from "../core/style.ts";
import type { PathShape, Scene, Shape } from "../core/types.ts";
import { isInfinite } from "../core/validate.ts";
import type { PlacedFilter } from "../filter/filters.ts";
import { filterMarkup } from "../filter/svg.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import type { Drawing, ToAnimatedSVGOptions } from "../publicInterface.ts";
import {
  AT_REST_CLASS,
  MORPHING,
  MOVING,
  renderToSVG,
  type SVGMotions,
} from "../svg/render-svg.ts";
import { checkDrawing } from "./check-drawing.ts";
import { partsOf } from "./filter-time.ts";
import { placedFiltersOf } from "./filtered.ts";
import { animationsOf, type Change } from "./frames.ts";
import { lookChanges, looksOf } from "./look.ts";
import { formToPathData, morphOf } from "./morph.ts";
import { inPlace } from "./morph-pair.ts";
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

/** CSS cannot put the `d` back in Safari, so the shape at rest is there too, and takes its place. */
const AT_REST_OF_A_MORPH = `@media (prefers-reduced-motion:reduce){.${MORPHING}{display:none!important}.${AT_REST_CLASS}{display:inline!important}}`;

/** An animation that puts a filter on gives way to this */
const AT_REST_OF_A_FILTER = `@media (prefers-reduced-motion:reduce){.${MOVING}{filter:none!important}}`;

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
      return [{ attribute: "opacity", stops: fromTo([0], [1]) }];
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
    case "morph":
      return [];
  }
}

type SVGMotion = NonNullable<ReturnType<SVGMotions["of"]>>;

function boxAsShape({ id, z }: Shape, { x, y, width, height }: SVGMotion["box"]): PathShape {
  const d = `M${x} ${y}h${width}v${height}h${-width}Z`;
  return { type: "path", id, z, d, style: { fillStyle: "#000" } };
}

const isFade = ({ motion: { type } }: Moving): boolean => type === "fade" || type === "blink";

function groupsMovedShapeByShape(scene: Scene, { groups, filters }: Motions) {
  const withEffects = new Set(
    [...filters.groups.keys()].flatMap((path) => pathsOf({ groups: path.split("/") })),
  );
  for (const shape of Object.values(scene.shapes)) {
    const { shadow, blur } = resolveStyle(shape.style);
    if (!isPainted(shape) || !(shadow || blur || filters.shapes.has(shape.id))) continue;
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

export function svgMotionsOf(scene: Scene, loop: boolean): SVGMotions | undefined {
  const cycle = loop ? lengthOf(scene).seconds : 0;
  const allFilters = placedFiltersOf(scene);
  const all = motionsOf(scene);
  const motions: Motions = {
    shapes: withoutDraw(all.shapes),
    groups: withoutDraw(all.groups),
    filters: all.filters,
  };
  const { groups } = motions;
  const animationOf = (moving: Moving) =>
    changesOf(moving).flatMap((change) => animationsOf(change, moving.motion, cycle));
  const markupOf = (filters: readonly PlacedFilter[], id: string) =>
    filters.flatMap(
      ({ filter, stagesAt, box }) =>
        filterMarkup(partsOf(filter, stagesAt, cycle), box, `p2d-${filter.type}-${id}`) ?? [],
    );
  const filtersOfGroups = new Map(
    [...allFilters.groups].map(([path, filters]) => [
      path,
      markupOf(filters, `group-${path.replaceAll("/", "-")}`),
    ]),
  );
  const isMovedShapeByShape = groupsMovedShapeByShape(scene, motions);
  const ofGroups = new Map([...groups].map(([path, moving]) => [path, animationOf(moving)]));
  const ofShapes = new Map<string, SVGMotion>();
  const drawnByAPen = drawnByThePen(scene, all);
  const morphs = new Map<string, NonNullable<ReturnType<SVGMotions["morphOf"]>>>();
  const needed: Record<string, Shape> = { ...scene.shapes };
  for (const shape of Object.values(scene.shapes)) {
    if (!isPainted(shape)) continue;
    const own = motions.shapes.get(shape.id);
    const morph = own && !drawnByAPen.has(shape.id) ? morphOf(shape) : undefined;
    if (own && morph) {
      const { from, to, lines } = morph;
      const stops = [
        { at: 0, value: to },
        { at: 1, value: from },
      ];
      const write = (numbers: readonly number[]) => formToPathData(numbers, lines);
      morphs.set(shape.id, (recolor) => {
        const looks = looksOf(shape, recolor);
        const look = looks && lookChanges(looks);
        const changes: Change[] = [{ attribute: "d", stops, write }, ...(look?.changes ?? [])];
        return {
          attributes: { d: write(from), ...look?.atRest },
          animations: changes.flatMap((change) => animationsOf(change, own.motion, cycle)),
        };
      });
    }
    const innermost = own ? [own] : [];
    const around = movingAround(shape, motions);
    const paths = pathsOf(shape).filter((path) => groups.has(path) && isMovedShapeByShape(path));
    const inside = paths.map((path) => groups.get(path) as Moving);
    const wholeWay = boundsOfMotion(shape, ...around, ...innermost);
    const box = boundsOfMotion(shape, ...inside, ...innermost);
    if (!box || !wholeWay) continue;
    const filters = allFilters.shapes.get(shape.id) ?? [];
    const outermost = pathsOf(shape).find((path) => allFilters.groups.has(path));
    const filtered = (outermost ? allFilters.groups.get(outermost) : undefined) ?? filters;
    if (!(own || around.length || filtered.length)) continue;
    needed[shape.id] = boxAsShape(shape, filtered.at(-1)?.box ?? wholeWay);
    if (!(own || paths.length || filters.length)) continue;
    const animation = own && !own.end ? [animationOf(own)] : [];
    const fades = own && isFade(own);
    ofShapes.set(shape.id, {
      around: fades ? animation : [],
      insideTheFilter: [
        ...paths.map((path) => ofGroups.get(path) as Element[]),
        ...(fades ? [] : animation),
      ],
      filters: markupOf(filters, shape.id),
      box,
    });
  }
  const masks = new Map<string, ReturnType<typeof masksOf>>();
  for (const [id, drawn] of drawnByAPen) {
    masks.set(
      id,
      masksOf(scene.shapes[id] as Shape, drawn, (stops) =>
        animationsOf({ attribute: "stroke-dashoffset", stops }, drawn.motion, cycle),
      ),
    );
  }
  const isDrawn = [...masks.values()].some(({ markup }) => markup.length);
  const isFiltered = allFilters.shapes.size + allFilters.groups.size > 0;
  if (!(ofGroups.size || ofShapes.size || isDrawn || isFiltered)) return undefined;
  return {
    css: [AT_REST, morphs.size && AT_REST_OF_A_MORPH, isFiltered && AT_REST_OF_A_FILTER]
      .filter(Boolean)
      .join(""),
    box: exportBox(isInfinite(scene) ? { ...scene, shapes: needed } : scene),
    ofGroup: (path) => (isMovedShapeByShape(path) ? undefined : ofGroups.get(path)),
    filtersOfGroup: (path) => filtersOfGroups.get(path),
    of: ({ id }) => ofShapes.get(id),
    masksOf: ({ id }) => masks.get(id),
    morphOf: ({ id }) => morphs.get(id),
  };
}

export function animatedSVGOf(drawing: Drawing, options: ToAnimatedSVGOptions = {}): string {
  const { loop = false, ...rest } = options;
  if (typeof loop !== "boolean") throw new TypeError("toAnimatedSVG: loop: pass true or false");
  const env = toolEnvOf(drawing);
  if (env?.animatedSVG) return env.animatedSVG(rest, loop) ?? drawing.toSVG(rest);
  const atRest = env?.store.getScene();
  const scene = atRest && inPlace(atRest);
  const motions = scene && svgMotionsOf(scene, loop);
  return motions ? renderToSVG(scene, rest, motions) : drawing.toSVG(rest);
}

export function toAnimatedSVG(drawing: Drawing, options?: ToAnimatedSVGOptions): string {
  checkDrawing("toAnimatedSVG", drawing);
  return animatedSVGOf(drawing, options);
}
