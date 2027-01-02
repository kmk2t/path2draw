/**
 * Presses a tool the way `draw` does, for the unit tests of the tools, without importing them: a
 * `Tool` is the function it was made from (`defineTool`), so it is called with a sample and an env.
 */
import type { FakeStore, Patch, Scene, Shape } from "./fake-store.ts";

export interface Sample {
  x: number;
  y: number;
  pressure: number | null;
  pointerType: string;
  event: PointerEvent;
}

export interface Drag {
  move?(samples: readonly Sample[]): void;
  end?(sample: Sample): void;
  cancel?(): void;
}

export interface Env {
  store: FakeStore;
  setDraft(patches: readonly Patch[] | "shown", along?: readonly string[]): void;
  select?(id: string | null): void;
  selected?(): string | null;
  selection?(): readonly string[];
  unitsPerPixel?(): number;
  redraw?(): void;
  color?(): string;
  fill?(): string | null;
  lineWidth?(): number;
  touchable?(shape: Shape): boolean;
}

/** What a tool has besides its function (`ToolParts`). */
export interface Parts {
  finish?(): boolean | undefined;
  overlay?(
    ctx: CanvasRenderingContext2D,
    scene: () => Scene,
    env: Pick<Env, "selected" | "selection" | "unitsPerPixel">,
  ): void;
  adding?: boolean;
}

export function sample(
  x: number,
  y: number,
  {
    pressure = null,
    pointerType = pressure === null ? "mouse" : "pen",
    event = {},
  }: {
    pressure?: number | null;
    pointerType?: string;
    event?: { shiftKey?: boolean; timeStamp?: number; pointerType?: string };
  } = {},
): Sample {
  return { x, y, pressure, pointerType, event: event as PointerEvent };
}

/** The parts of `tool` (`finish`). */
export function toolParts(tool: unknown): Parts {
  return tool as Parts;
}

export const RESIZES_WITH_TWO_FINGERS = "~resizesWithTwoFingers";

export const resizesWithTwoFingers = (tool: unknown): boolean =>
  !!(tool as Record<string, unknown> | null)?.[RESIZES_WITH_TWO_FINGERS];

/** What differs between two scenes, as patches */
function patchesBetween(before: Scene, after: Scene): Patch[] {
  const gone = Object.keys(before.shapes).filter((id) => !after.shapes[id]);
  const made = Object.values(after.shapes).filter((shape) => shape !== before.shapes[shape.id]);
  return [
    ...gone.map((id) => ({ op: "delete" as const, id })),
    ...made.map((shape) => ({ op: "put" as const, shape })),
  ];
}

/**
 * Presses `tool` on `store` and keeps every draft it shows, as `draw` would. A draft that the module
 * made itself is kept as the shapes that it changes. `env` adds to or replaces the env.
 */
export function toolOn(tool: unknown, store: FakeStore, env: Partial<Env> = {}) {
  const drafts: (readonly Patch[])[] = [];
  const { inModule } = store;
  const selection = (): readonly string[] => env.selection?.() ?? [env.selected?.() ?? []].flat();
  const all = {
    store,
    hit: {
      test: (shape: never, x: number, y: number, tolerance = 0) =>
        inModule.isHit(shape, x, y, tolerance),
      pick: (x: number, y: number, tolerance = 0) => inModule.pick(x, y, tolerance, selection()),
    },
    setDraft(patches, along = []) {
      if (patches !== "shown") inModule.setDraft(patches as never, along);
      drafts.push(
        patches === "shown" ? patchesBetween(store.getScene(), inModule.shown() as Scene) : patches,
      );
    },
    topZ: inModule.topZ,
    erase: (radius: number, isPart: boolean) => inModule.erase(radius, isPart, selection()),
    arranger: () => inModule.arranger(selection()),
    frames: (unitsPerCssPx: number) => inModule.frames(selection(), unitsPerCssPx),
    paths: inModule.paths,
    motions: inModule.motions,
    animatedSVG: inModule.svg,
    ...env,
  } satisfies Env & Record<string, unknown>;
  const press = (first: Sample): Drag | null => {
    inModule.press(true);
    const drag = (tool as (first: Sample, env: Env) => Drag | null)(first, all);
    if (!drag) inModule.press(false);
    return (
      drag && {
        move: (samples) => drag.move?.(samples),
        end(at) {
          drag.end?.(at);
          inModule.press(false);
        },
        cancel() {
          drag.cancel?.();
          inModule.press(false);
        },
      }
    );
  };
  return { drafts, press, env: all };
}
