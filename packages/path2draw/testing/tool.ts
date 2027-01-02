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

export interface Hit {
  test(shape: Shape, x: number, y: number, tolerance?: number): boolean;
  pick(scene: Scene, x: number, y: number, tolerance?: number): Shape | undefined;
}

export interface Env {
  store: FakeStore;
  hit: Hit;
  setDraft(patches: readonly Patch[]): void;
  select?(id: string | null): void;
  selected?(): string | null;
  selection?(): readonly string[];
  unitsPerPixel?(): number;
  redraw?(): void;
  color?(): string;
  fill?(): string | null;
  lineWidth?(): number;
  handleOf?(id: string): unknown;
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

/** A hit tester for a tool that must not hit-test: it throws when it is asked. */
export const noHit: Hit = {
  test() {
    throw new Error("the tool hit-tested");
  },
  pick() {
    throw new Error("the tool hit-tested");
  },
};

/** Calls the function of `tool` for a press at `first`. */
export function pressTool(tool: unknown, first: Sample, env: Env): Drag | null {
  return (tool as (first: Sample, env: Env) => Drag | null)(first, env);
}

/** The parts of `tool` (`finish`). */
export function toolParts(tool: unknown): Parts {
  return tool as Parts;
}

export const RESIZES_WITH_TWO_FINGERS = "~resizesWithTwoFingers";

export const resizesWithTwoFingers = (tool: unknown): boolean =>
  !!(tool as Record<string, unknown> | null)?.[RESIZES_WITH_TWO_FINGERS];

/**
 * Presses `tool` on `store` and keeps every draft it shows, as `draw` would. `env` adds to or
 * replaces the env (`hit` is `noHit` unless given).
 */
export function toolOn(tool: unknown, store: FakeStore, env: Partial<Env> = {}) {
  const drafts: (readonly Patch[])[] = [];
  const press = (first: Sample): Drag | null =>
    pressTool(tool, first, {
      store,
      hit: noHit,
      setDraft: (patches) => drafts.push(patches),
      ...env,
    });
  return { drafts, press };
}
