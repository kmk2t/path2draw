import { pointEditingOf } from "./point-editing.ts";
import { type Tool, type ToolFunction, type ToolParts, toolFunction } from "./tool.ts";
import type { Drag, PointerSample } from "./track.ts";

/** Code that loads with `import()`. */
export interface Late<Code> {
  /** The code, once it has loaded */
  now(): Code | undefined;
  /** Loads it, once however often it is called. A call after a failure tries again */
  load(): Promise<Code>;
}

export interface Arrival {
  /** Whether the tool is still the one in use. The presses kept for a tool that is not are dropped */
  isInUse(): boolean;
  /** Called when the tool has its code, before it gets the presses kept for it */
  arrived(): void;
  /** Called when the code did not load for a press, which is dropped */
  failed(): void;
}

interface KeptPress {
  readonly start: Parameters<ToolFunction>;
  readonly moves: PointerSample[];
  last?: PointerSample;
  drag?: Drag | null;
}

const arrivals = new WeakMap<Tool, (arrival: Arrival) => void>();

/** Says what to do when a tool of {@link lateTool} gets its code. Does nothing for another tool. */
export const onArrival = (tool: Tool, arrival: Arrival): void => arrivals.get(tool)?.(arrival);

/**
 * The tool `make` makes of code that may not have loaded yet. Until it has, the tool shows nothing
 * and keeps the presses it gets, and they go on in the tool when it is there.
 */
export function lateTool<Code>(code: Late<Code>, make: (code: Code) => Tool): Tool {
  const now = code.now();
  if (now) return make(now);
  let real: (ToolFunction & ToolParts) | undefined;
  let arrival: Arrival | undefined;
  let kept: KeptPress[] = [];

  const goOn = (press: KeptPress, tool: ToolFunction): void => {
    press.drag = tool(...press.start);
    if (press.moves.length > 0) press.drag?.move?.(press.moves);
    if (press.last) press.drag?.end?.(press.last);
  };
  const load = async (): Promise<void> => {
    const loaded = await code.load().catch(() => undefined);
    if (real) return;
    const presses = kept;
    kept = [];
    if (!loaded) {
      if (presses.length > 0) arrival?.failed();
      return;
    }
    const made = make(loaded);
    real = toolFunction(made);
    const editing = pointEditingOf.get(made);
    if (editing) pointEditingOf.set(tool, editing);
    if (!arrival?.isInUse()) return;
    arrival.arrived();
    for (const press of presses) goOn(press, real);
  };

  const keep: ToolFunction = (...start) => {
    const press: KeptPress = { start, moves: [] };
    kept.push(press);
    void load();
    return {
      move(samples) {
        if (press.drag === undefined) press.moves.push(...samples);
        else press.drag?.move?.(samples);
      },
      end(last) {
        press.last = last;
        press.drag?.end?.(last);
      },
      cancel() {
        kept = kept.filter((other) => other !== press);
        press.drag?.cancel?.();
      },
    };
  };
  const tool = new Proxy(keep, {
    apply: (_, __, start: Parameters<ToolFunction>) => (real ?? keep)(...start),
    get: (_, part) => real && Reflect.get(real, part),
    set: (_, part, value) => !real || Reflect.set(real, part, value),
  }) as unknown as Tool;
  arrivals.set(tool, (next) => {
    arrival = next;
  });
  void load();
  return tool;
}
