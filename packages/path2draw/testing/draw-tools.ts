import type { Matrix, Patch, Scene, Style } from "./fake-store.ts";
import type { Drag, Env, Parts, Sample } from "./tool.ts";

export type FakeTool = ((first: Sample, env: Env) => Drag | null) & Parts;

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
let made = 0;

export const newId = (): string => `fake${(made++).toString(36)}`;

export function zAbove(scene: Scene): string {
  let top = "";
  for (const shape of Object.values(scene.shapes)) if (shape.z > top) top = shape.z;
  return `${top}V`;
}

function makeTool(fn: (first: Sample, env: Env) => Drag | null, parts: Parts = {}): FakeTool {
  return Object.assign(fn, parts);
}

export interface LineOptions {
  strokeStyle?: string;
  lineWidth?: number;
}

const lineStyle = (options: LineOptions, env: Env): Style => ({
  strokeStyle: options.strokeStyle ?? env.color?.() ?? "#000",
  lineWidth: options.lineWidth ?? env.lineWidth?.() ?? 2,
  lineCap: "round",
  lineJoin: "round",
});

export function strokeTool(options: LineOptions = {}): FakeTool {
  return makeTool((first, env) => {
    const id = newId();
    const step = env.store.beginStep();
    env.store.apply({
      op: "put",
      shape: {
        type: "stroke",
        id,
        z: zAbove(env.store.getScene()),
        points: [first.x, first.y],
        style: lineStyle(options, env),
      },
    });
    return {
      move(samples) {
        env.store.appendPoints(
          id,
          samples.flatMap((s) => [s.x, s.y]),
        );
      },
      end(last) {
        env.store.appendPoints(id, [last.x, last.y]);
        step.commit();
      },
      cancel() {
        step.cancel();
      },
    };
  });
}

export function segmentTool(options: LineOptions = {}): FakeTool {
  return makeTool((first, env) => {
    const id = newId();
    const z = zAbove(env.store.getScene());
    const style = lineStyle(options, env);
    const segment = (x: number, y: number): Patch => ({
      op: "put",
      shape: { type: "path", id, z, d: `M${first.x} ${first.y}L${x} ${y}`, style },
    });
    return {
      move(samples) {
        const last = samples.at(-1);
        if (last) env.setDraft([segment(last.x, last.y)]);
      },
      end(last) {
        const step = env.store.beginStep();
        env.store.apply(segment(last.x, last.y));
        step.commit();
      },
    };
  });
}

export interface BoxOptions extends LineOptions {
  fillStyle?: string | null;
}

export function boxTool(options: BoxOptions = {}): FakeTool {
  return makeTool((first, env) => {
    const id = newId();
    const z = zAbove(env.store.getScene());
    const fill = options.fillStyle === undefined ? (env.fill?.() ?? null) : options.fillStyle;
    const style: Style = {
      ...lineStyle(options, env),
      ...(fill === null ? {} : { fillStyle: fill }),
    };
    const box = (x: number, y: number): Patch => ({
      op: "put",
      shape: {
        type: "path",
        id,
        z,
        d: `M${first.x} ${first.y}L${x} ${first.y}L${x} ${y}L${first.x} ${y}Z`,
        style,
      },
    });
    return {
      move(samples) {
        const last = samples.at(-1);
        if (last) env.setDraft([box(last.x, last.y)]);
      },
      end(last) {
        const step = env.store.beginStep();
        env.store.apply(box(last.x, last.y));
        step.commit();
      },
    };
  });
}

export function draftTool(draft: (sample: Sample) => readonly Patch[]): FakeTool {
  return makeTool((_, env) => ({
    move(samples) {
      const last = samples.at(-1);
      if (last) env.setDraft(draft(last));
    },
  }));
}

export interface PickOptions {
  onPick?(path: unknown): void;
  reachPx?: number;
  overlay?: Parts["overlay"];
}

const moved = (transform: Matrix | undefined, dx: number, dy: number): Matrix => {
  const [a, b, c, d, e, f] = transform ?? IDENTITY;
  return [a, b, c, d, e + dx, f + dy];
};

export function pickTool(options: PickOptions = {}): FakeTool {
  return makeTool(
    (first, env) => {
      const reach = (options.reachPx ?? 4) * (env.unitsPerPixel?.() ?? 1);
      const shape = env.hit.pick(env.store.getScene(), first.x, first.y, reach);
      env.select?.(shape?.id ?? null);
      options.onPick?.(shape ? (env.handleOf?.(shape.id) ?? null) : null);
      if (!shape) return null;
      const update = (s: Sample): Patch => ({
        op: "update",
        id: shape.id,
        props: { transform: moved(shape.transform, s.x - first.x, s.y - first.y) },
      });
      return {
        move(samples) {
          const last = samples.at(-1);
          if (last) env.setDraft([update(last)]);
        },
        end(last) {
          if (last.x === first.x && last.y === first.y) return;
          const step = env.store.beginStep();
          env.store.apply(update(last));
          step.commit();
        },
      };
    },
    options.overlay ? { overlay: options.overlay } : {},
  );
}

export function eraseTool(radius = 8): FakeTool {
  return makeTool((first, env) => {
    const step = env.store.beginStep();
    const erase = (s: Sample): void => {
      const shape = env.hit.pick(env.store.getScene(), s.x, s.y, radius);
      if (shape) env.store.apply({ op: "delete", id: shape.id });
    };
    erase(first);
    return {
      move(samples) {
        for (const s of samples) erase(s);
      },
      end(last) {
        erase(last);
        step.commit();
      },
      cancel() {
        step.cancel();
      },
    };
  });
}

export interface Press {
  first: Sample;
  env: Env;
  moves: Sample[];
  end: Sample | null;
  cancelled: boolean;
}

export function recordTool(parts: Parts = {}): { tool: FakeTool; presses: Press[] } {
  const presses: Press[] = [];
  const tool = makeTool((first, env) => {
    const press: Press = { first, env, moves: [], end: null, cancelled: false };
    presses.push(press);
    return {
      move(samples) {
        press.moves.push(...samples);
      },
      end(last) {
        press.end = last;
      },
      cancel() {
        press.cancelled = true;
      },
    };
  }, parts);
  return { tool, presses };
}
