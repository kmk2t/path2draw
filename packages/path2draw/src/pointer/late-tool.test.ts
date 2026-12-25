import { describe, expect, it } from "vitest";
import { type Drag, noHit, pressTool, sample, toolParts } from "../../testing/tool.ts";
import { type Late, lateTool, onArrival } from "./late-tool.ts";

type Make = Parameters<typeof lateTool<string[]>>[1];
type MadeTool = ReturnType<Make>;

const env = { store: {} as never, hit: noHit, setDraft: () => {} };

/** A tool that writes every call into the list it was made of, as the code that loads. */
const recorder = (log: string[]) =>
  Object.assign(
    (): Drag => {
      log.push("press");
      return {
        move: (samples) => void log.push(`move ${samples.map(({ x }) => x).join()}`),
        end: ({ x }) => void log.push(`end ${x}`),
        cancel: () => void log.push("cancel"),
      };
    },
    { finish: () => true, adding: false },
  ) as unknown as MadeTool;

function setUp({ inUse = (): boolean => true } = {}) {
  const log: string[] = [];
  let settle: { resolve(): void; reject(): void } | undefined;
  let loads = 0;
  const code: Late<string[]> = {
    now: () => undefined,
    load() {
      loads++;
      return new Promise((resolve, reject) => {
        const before = settle;
        settle = {
          resolve() {
            before?.resolve();
            resolve(log);
          },
          reject() {
            before?.reject();
            reject(new Error("offline"));
          },
        };
      });
    },
  };
  const tool = lateTool(code, recorder);
  onArrival(tool, {
    isInUse: inUse,
    arrived: () => void log.push("arrived"),
    failed: () => void log.push("failed"),
  });
  const finishLoading = async (how: "resolve" | "reject") => {
    settle?.[how]();
    await new Promise((resolve) => setTimeout(resolve));
  };
  const press = () => pressTool(tool, sample(1, 0), env);
  return { tool, log, finishLoading, press, loads: () => loads };
}

describe("lateTool", () => {
  it("is the tool itself when the code is there", () => {
    const log: string[] = [];
    const made = recorder(log);
    const code = { now: () => log, load: () => Promise.resolve(log) };
    expect(lateTool(code, () => made)).toBe(made);
  });

  it("plays the presses it kept in their order, once it has the code", async () => {
    const { log, finishLoading, press } = setUp();
    const first = press();
    first?.move?.([sample(2, 0), sample(3, 0)]);
    first?.end?.(sample(4, 0));
    const second = press();
    expect(log).toEqual([]);
    await finishLoading("resolve");
    expect(log).toEqual(["arrived", "press", "move 2,3", "end 4", "press"]);
    second?.move?.([sample(5, 0)]);
    second?.end?.(sample(6, 0));
    expect(log.slice(-2)).toEqual(["move 5", "end 6"]);
  });

  it("forgets a press that was cancelled", async () => {
    const { log, finishLoading, press } = setUp();
    press()?.cancel?.();
    await finishLoading("resolve");
    expect(log).toEqual(["arrived"]);
  });

  it("drops the presses when another tool is in use by then", async () => {
    const { log, finishLoading, press } = setUp({ inUse: () => false });
    press();
    await finishLoading("resolve");
    expect(log).toEqual([]);
  });

  it("says that a press failed, and loads again at the next press", async () => {
    const { log, finishLoading, press, loads } = setUp();
    press();
    await finishLoading("reject");
    expect(log).toEqual(["failed"]);
    const before = loads();
    press();
    expect(loads()).toBe(before + 1);
    await finishLoading("resolve");
    expect(log).toEqual(["failed", "arrived", "press"]);
  });

  it("says nothing when the code does not load and nothing was pressed", async () => {
    const { log, finishLoading } = setUp();
    await finishLoading("reject");
    expect(log).toEqual([]);
  });

  it("has the parts of the tool only once it is there", async () => {
    const { tool, finishLoading } = setUp();
    expect(toolParts(tool).finish).toBeUndefined();
    expect(toolParts(tool).adding).toBeUndefined();
    await finishLoading("resolve");
    expect(toolParts(tool).finish?.()).toBe(true);
    toolParts(tool).adding = true;
    expect(toolParts(tool).adding).toBe(true);
  });
});
