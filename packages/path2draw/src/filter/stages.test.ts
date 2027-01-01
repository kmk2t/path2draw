import { expect, it } from "vitest";
import { type Round, stagesAt } from "./stages.ts";

const round = (repeats: boolean): Round => ({
  frames: [{ from: 0, stages: [{ blocks: 9 }] }, { from: 1 }, { from: 2, stages: [{ blocks: 3 }] }],
  seconds: 3,
  repeats,
});
const blocksAt = (one: Round, ...times: number[]) =>
  times.map((time) => stagesAt(one, time)?.map((stage) => "blocks" in stage && stage.blocks));

it("gives the stages of the frame at a time, and none after the end", () => {
  expect(blocksAt(round(false), 0, 0.9, 1, 2.5, 3, 9)).toEqual([
    [9],
    [9],
    undefined,
    [3],
    undefined,
    undefined,
  ]);
});

it("starts again when it repeats", () => {
  expect(blocksAt(round(true), 3, 4, 5)).toEqual([[9], undefined, [3]]);
});
