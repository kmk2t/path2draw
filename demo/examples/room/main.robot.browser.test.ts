import { describe, expect, it, vi } from "vitest";
import { $, around, fire, openPage, reduceMotion, uncaptured } from "../../testing/page.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import html from "./index.html?raw";

type Page = typeof import("./main.ts");
type Rgba = ReturnType<typeof around>[number];

const orange = ([r, , b]: Rgba) => r > 200 && b < 100;
const blue = ([r, , b]: Rgba) => r < 100 && b > 150;
const isOrange = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).some(orange);
const orangeBelow = (canvas: HTMLCanvasElement, x: number, from: number, to: number) => {
  for (let y = from; y <= to; y += 2) if (isOrange(canvas, x, y)) return true;
  return false;
};
const isWhite = (canvas: HTMLCanvasElement, x: number, y: number) =>
  around(canvas, x, y).every(([r, g, b]) => r > 240 && g > 240 && b > 240);

// The numbers Math.random gives the robot, in the order main.ts asks for them
const straightLine = (x: number, y: number) => [
  (x - 80) / 640,
  (y - 80) / 440,
  0, // heading right
  0, // for 1000 ms
  0.5, // without a bend
];
const shortRest = () => [0]; // 400 ms
const moveOldest = (by: { x: 150 | -150; y: 100 | -100 }) => [
  0, // the first line the robot has
  by.x > 0 ? 1 : 0,
  by.y > 0 ? 1 : 0,
  0, // in 800 ms
];
const FIRST_LINE = straightLine(240, 190); // to (540, 190)
const REST = shortRest();
const SECOND_LINE = straightLine(240, 410); // to (540, 410)
const MOVE_FIRST_LINE = moveOldest({ x: 150, y: 100 });

async function open(load: () => Promise<Page>, randoms: number[], { reducedMotion = false } = {}) {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  later(() => vi.useRealTimers());
  if (reducedMotion) reduceMotion();
  openPage(html);
  const page = await load();
  const queue = [...randoms];
  vi.spyOn(Math, "random").mockImplementation(() => queue.shift() ?? 0.5);
  const robot = $<HTMLInputElement>("#robot");
  later(() => {
    if (robot.checked) robot.click();
  });
  return {
    page,
    ann: uncaptured($<HTMLCanvasElement>("#ann-board")),
    bo: uncaptured($<HTMLCanvasElement>("#bo-board")),
    robot,
    live: $<HTMLInputElement>("#live"),
    wait: (ms: number) => vi.advanceTimersByTime(ms),
  };
}

const boButtons = () =>
  ["pen", "eraser", "move", "undo", "redo"].map((part) => $<HTMLButtonElement>(`#bo-${part}`));

describe("Bo as a robot", () => {
  it("shows Bo's line on Ann's copy while Bo draws it, with Bo's name, and writes one shape when Bo lets go", async () => {
    const { page, ann, robot, wait } = await open(
      () => import("./main.ts?robot-line-visit"),
      [...FIRST_LINE],
    );
    expect(robot.checked).toBe(true);
    wait(500);
    expect(page.bo.drawing.active).toBe(true);
    expect(isOrange(ann, 300, 190)).toBe(true);
    expect(isOrange(ann, 252, 172)).toBe(true);
    expect(page.ann.drawing.shapes).toEqual([]);

    wait(600);
    expect(page.bo.drawing.active).toBe(false);
    expect(page.ann.drawing.shapes).toHaveLength(1);
    expect(page.ann.drawing.toJSON()).toEqual(page.bo.drawing.toJSON());
    expect(isOrange(ann, 300, 190)).toBe(true);
    expect(isWhite(ann, 252, 172)).toBe(true);
  });

  it("keeps a line the robot is moving from Ann's eraser, and lets it go when the move ends", async () => {
    const { page, ann, wait } = await open(
      () => import("./main.ts?robot-move-visit"),
      [...FIRST_LINE, ...REST, ...SECOND_LINE, ...REST, ...MOVE_FIRST_LINE],
    );
    wait(3248);
    expect(page.bo.drawing.active).toBe(true);
    expect(orangeBelow(ann, 480, 205, 290)).toBe(true);
    expect(page.ann.drawing.shapes).toHaveLength(2);
    const [first] = page.ann.drawing.shapes.map((shape) => shape.id);

    $<HTMLButtonElement>("#ann-eraser").click();
    fire(ann, "pointerdown", 300, 170);
    fire(ann, "pointermove", 300, 210);
    fire(ann, "pointerup", 300, 210);
    expect(page.ann.drawing.shapes.map((shape) => shape.id)).toContain(first);

    wait(500);
    expect(page.bo.drawing.active).toBe(false);
    expect(page.bo.drawing.selection.ids).toEqual([]);
    expect(isOrange(ann, 500, 290)).toBe(true);
    fire(ann, "pointerdown", 500, 270);
    fire(ann, "pointermove", 500, 310);
    fire(ann, "pointerup", 500, 310);
    expect(page.ann.drawing.shapes.map((shape) => shape.id)).not.toContain(first);
    expect(page.bo.drawing.shapes.map((shape) => shape.id)).not.toContain(first);
  });

  it("does not move a line of Ann's drawn over its own", async () => {
    const { page, ann, wait } = await open(
      () => import("./main.ts?robot-over-visit"),
      [...FIRST_LINE, ...REST, ...SECOND_LINE, ...REST, ...MOVE_FIRST_LINE],
    );
    wait(1100);
    fire(ann, "pointerdown", 390, 150);
    fire(ann, "pointermove", 390, 190);
    fire(ann, "pointermove", 390, 230);
    fire(ann, "pointerup", 390, 230);
    const before = page.bo.drawing.shapes;
    expect(page.bo.drawing.shapes).toHaveLength(2);

    wait(2148);
    expect(page.bo.drawing.active).toBe(false);
    expect(page.bo.drawing.selection.ids).toEqual([]);
    wait(500);
    expect(page.bo.drawing.shapes.slice(0, 2)).toEqual(before);
    expect(page.ann.drawing.toJSON()).toEqual(page.bo.drawing.toJSON());
  });

  it("lets go of a line it is moving when it is turned off", async () => {
    const { page, ann, robot, wait } = await open(
      () => import("./main.ts?robot-off-moving-visit"),
      [...FIRST_LINE, ...REST, ...SECOND_LINE, ...REST, ...MOVE_FIRST_LINE],
    );
    wait(3248);
    expect(page.bo.drawing.selection.ids).toHaveLength(1);
    robot.click();
    wait(50);
    expect(page.bo.drawing.active).toBe(false);
    expect(page.bo.drawing.selection.ids).toEqual([]);
    const [first] = page.ann.drawing.shapes.map((shape) => shape.id);
    $<HTMLButtonElement>("#ann-eraser").click();
    fire(ann, "pointerdown", 300, 170);
    fire(ann, "pointermove", 300, 210);
    fire(ann, "pointerup", 300, 210);
    expect(page.ann.drawing.shapes.map((shape) => shape.id)).not.toContain(first);
  });

  it("stops when it is turned off, gives Bo back to a person, and starts again when it is turned on", async () => {
    const { page, ann, bo, robot, wait } = await open(
      () => import("./main.ts?robot-off-visit"),
      [...FIRST_LINE],
    );
    for (const button of boButtons().slice(0, 3)) expect(button.disabled).toBe(true);
    expect(getComputedStyle(bo).pointerEvents).toBe("none");
    expect($("#bo-robot-note").hidden).toBe(false);
    wait(500);
    expect(isOrange(ann, 300, 190)).toBe(true);

    robot.click();
    wait(50);
    expect(page.bo.drawing.active).toBe(false);
    expect(isWhite(ann, 300, 190)).toBe(true);
    expect(page.ann.drawing.shapes).toEqual([]);
    expect(page.bo.drawing.shapes).toEqual([]);
    for (const button of boButtons().slice(0, 3)) expect(button.disabled).toBe(false);
    expect($("#bo-pen").getAttribute("aria-pressed")).toBe("true");
    expect(getComputedStyle(bo).pointerEvents).not.toBe("none");
    expect($("#bo-robot-note").hidden).toBe(true);
    wait(2000);
    expect(page.bo.drawing.active).toBe(false);

    robot.click();
    wait(300);
    expect(page.bo.drawing.active).toBe(true);
    expect(isOrange(ann, 350, 300)).toBe(true);
  });

  it("is off when the system asks for reduced motion", async () => {
    const { page, ann, bo, robot, wait } = await open(
      () => import("./main.ts?robot-reduced-visit"),
      [],
      {
        reducedMotion: true,
      },
    );
    expect(robot.checked).toBe(false);
    expect(boButtons()[0]?.disabled).toBe(false);
    expect(getComputedStyle(bo).pointerEvents).not.toBe("none");
    wait(2000);
    expect(page.bo.drawing.shapes).toEqual([]);
    expect(isWhite(ann, 400, 300)).toBe(true);
  });

  it("has no accessibility violation in the switches and Bo's copy, on and off", async () => {
    const { robot } = await open(() => import("./main.ts?robot-axe-visit"), []);
    const violations = async () => {
      const found: string[] = [];
      for (const id of ["#live", "#robot", "#bo-robot-note", "#bo-board"]) {
        found.push(...(await axeViolations($(id))));
      }
      return found;
    };
    expect(await violations()).toEqual([]);
    robot.click();
    expect(await violations()).toEqual([]);
  });
});

describe("Send while drawing", () => {
  it("sends the line only when Bo lets go while it is off, and while Bo draws when it is on again", async () => {
    const { page, ann, bo, live, wait } = await open(
      () => import("./main.ts?live-off-visit"),
      [...FIRST_LINE, ...REST, ...SECOND_LINE],
    );
    expect(live.checked).toBe(true);
    fire(ann, "pointerdown", 600, 520);
    fire(ann, "pointermove", 700, 520);
    fire(ann, "pointerup", 700, 520);
    wait(300);
    expect(isOrange(ann, 280, 190)).toBe(true);

    live.click();
    wait(200);
    expect(page.bo.drawing.active).toBe(true);
    expect(isWhite(ann, 280, 190)).toBe(true);
    expect(page.ann.drawing.shapes).toHaveLength(1);
    wait(600);
    expect(page.bo.drawing.active).toBe(false);
    expect(page.ann.drawing.shapes).toHaveLength(2);
    expect(page.ann.drawing.toJSON()).toEqual(page.bo.drawing.toJSON());
    expect(isOrange(ann, 280, 190)).toBe(true);

    live.click();
    wait(900);
    expect(page.bo.drawing.active).toBe(true);
    expect(isOrange(ann, 280, 410)).toBe(true);
    expect(page.ann.drawing.shapes).toHaveLength(2);

    fire(ann, "pointermove", 600, 300, { buttons: 0 });
    wait(50);
    expect(around(bo, 603, 308).some(blue)).toBe(true);
    expect($<HTMLButtonElement>("#ann-undo").disabled).toBe(false);
    $<HTMLButtonElement>("#ann-undo").click();
    wait(50);
    expect(isWhite(bo, 650, 520)).toBe(true);
  });
});
// 時間を測るための一時的な行
