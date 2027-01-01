import { describe, expect, it } from "vitest";
import {
  type Board,
  editBoard,
  LINE,
  numbersOf,
  stroke,
  tokensOf,
  wave,
  type XY,
} from "../../testing/edit-board.ts";
import { absoluteD } from "../../testing/path-d.ts";

// A pen line that an earlier version saved as points is read as the path the pen writes now, so it
// is edited as a curve (see main.curves.browser.test.ts). Its points and its pressures are gone.

/** The end point of each part of the path data, as written in absolute commands */
const nodesOf = (b: Board, i = 0): XY[] =>
  tokensOf(absoluteD(b.d(i))).flatMap((token) => {
    const numbers = numbersOf(token);
    return numbers.length >= 2 ? [[numbers.at(-2) as number, numbers.at(-1) as number] as XY] : [];
  });

describe("editTool: a pen line that was saved as points", () => {
  const points = wave(200);
  const lineBoard = () => editBoard([stroke(points)]);

  it("is read as a path with its style and no points, and a tap selects it and shows a handle at each node, writing nothing", () => {
    const b = lineBoard();
    const saved = b.saved();
    expect(saved.type).toBe("path");
    expect(saved).not.toHaveProperty("points");
    expect(saved).not.toHaveProperty("pressures");
    expect(saved.style).toEqual(LINE);

    const nodes = nodesOf(b);
    expect(nodes.length).toBeGreaterThan(5);
    expect(nodes.length).toBeLessThanOrEqual(40);
    const before = JSON.stringify(b.drawing.toJSON());
    b.tap(nodes[3] as XY);
    expect(b.selected()).toBe(0);
    expect(b.picked).toEqual([b.drawing.selection.ids[0]]);
    expect(b.handleCounts().nodes).toBe(nodes.length);
    for (const [k, node] of nodes.entries()) expect(b.handleAt(...node), `${k}`).toBe(true);
    expect(JSON.stringify(b.drawing.toJSON())).toBe(before);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("moving a handle moves that node in one undo step, and keeps the style and the other nodes", () => {
    const b = lineBoard();
    const nodes = nodesOf(b);
    const before = b.d();
    const k = Math.floor(nodes.length / 2);
    const [x, y] = nodes[k] as XY;
    b.tap([x, y]);
    b.drag([x, y], [x + 30, y - 40]);

    const after = nodesOf(b);
    expect(after).toHaveLength(nodes.length);
    expect(after[k]?.[0]).toBeCloseTo(x + 30, 1);
    expect(after[k]?.[1]).toBeCloseTo(y - 40, 1);
    for (const [j, node] of nodes.entries()) {
      if (j === k) continue;
      expect(after[j]?.[0], `${j}`).toBeCloseTo(node[0], 1);
      expect(after[j]?.[1], `${j}`).toBeCloseTo(node[1], 1);
    }
    expect(b.saved().type).toBe("path");
    expect(b.saved().style).toEqual(LINE);
    expect(b.drawing.shapes).toHaveLength(1);
    expect(b.steps()).toBe(1);
    expect(b.selected()).toBe(0);

    b.drawing.undo();
    expect(b.d()).toBe(before);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("the handle follows the node while it is dragged, and the line is not written until release", () => {
    const b = lineBoard();
    const nodes = nodesOf(b);
    const before = b.d();
    const [x, y] = nodes[Math.floor(nodes.length / 2)] as XY;
    b.tap([x, y]);
    b.down([x, y]);
    b.move([x + 30, y - 40]);
    b.paint();
    expect(b.pixelAt(x + 30, y - 40)[2]).toBeGreaterThan(b.pixelAt(x + 30, y - 40)[0]);
    expect(b.d()).toBe(before);
    expect(b.drawing.active).toBe(true);
    b.up([x + 30, y - 40]);
    expect(b.drawing.active).toBe(false);
    expect(b.d()).not.toBe(before);
  });

  it("a double press on a node takes that node out, and one undo brings it back", () => {
    const b = lineBoard();
    const nodes = nodesOf(b);
    const before = b.d();
    b.tap(nodes[2] as XY);
    b.pressTwice(nodes[5] as XY);
    expect(nodesOf(b)).toHaveLength(nodes.length - 1);
    expect(b.saved().type).toBe("path");
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    expect(b.d()).toBe(before);
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a double press on the line puts a node there, which is a handle that can be dragged", () => {
    const b = lineBoard();
    const nodes = nodesOf(b);
    b.tap(nodes[2] as XY);
    // A place on the curve itself, half way along the part between two nodes
    const parts = tokensOf(absoluteD(b.d())).map((_, i, all) => {
      const piece = document.createElementNS("http://www.w3.org/2000/svg", "path");
      piece.setAttribute("d", `M${(nodes[i - 1] ?? nodes[0])?.join(" ")}${all[i]}`);
      return piece;
    });
    const part = parts[5] as SVGPathElement;
    const at = part.getPointAtLength(part.getTotalLength() / 2);
    const middle: XY = [at.x, at.y];
    b.pressTwice(middle);
    const after = nodesOf(b);
    expect(after).toHaveLength(nodes.length + 1);
    const added = after.find(([x, y]) => Math.hypot(x - middle[0], y - middle[1]) < 6);
    expect(added).toBeDefined();
    expect(b.handleCounts().nodes).toBe(nodes.length + 1);
    b.drag(added as XY, [(added as XY)[0] + 10, (added as XY)[1] + 20]);
    expect(nodesOf(b)).toHaveLength(nodes.length + 1);
    b.drawing.undo();
    b.drawing.undo();
    expect(nodesOf(b)).toHaveLength(nodes.length);
  });
});

describe("editTool: a short pen line that was saved as points", () => {
  it("a straight line of two points is a line of one part, and a node moves", () => {
    const b = editBoard([stroke([100, 100, 500, 100])]);
    expect(absoluteD(b.d())).toBe("M100 100L500 100");
    b.tap([300, 100]);
    expect(b.handleAt(100, 100)).toBe(true);
    expect(b.handleAt(500, 100)).toBe(true);
    b.drag([500, 100], [500, 160]);
    expect(absoluteD(b.d())).toBe("M100 100L500 160");
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    expect(absoluteD(b.d())).toBe("M100 100L500 100");
  });

  it("a tap (two points at one place) is a dot that can be selected and moved by its node", () => {
    const b = editBoard([stroke([200, 200, 200, 200], { pressures: [0.5, 0.5] })]);
    expect(b.saved()).not.toHaveProperty("pressures");
    b.tap([200, 200]);
    expect(b.selected()).toBe(0);
    b.drag([200, 200], [260, 240]);
    expect(nodesOf(b).some(([x, y]) => Math.abs(x - 260) < 1 && Math.abs(y - 240) < 1)).toBe(true);
    expect(b.steps()).toBe(1);
    b.drawing.undo();
    expect(b.drawing.canUndo).toBe(false);
  });

  it("a point that was saved twice at the start of a line moves as one", () => {
    const b = editBoard([stroke([100, 100, 100, 100, 200, 100, 300, 200])]);
    b.tap([200, 100]);
    b.drag([100, 100], [100, 160]);
    expect(nodesOf(b)[0]).toEqual([100, 160]);
    expect(b.steps()).toBe(1);
  });

  it("a rotated pen line keeps its transform, and the node under the pointer follows the pointer on the screen", () => {
    const rotated = [0, 1, -1, 0, 0, 0] as const;
    const b = editBoard([stroke([100, -300, 200, -300, 200, -200], { transform: [...rotated] })]);
    expect(b.matrix()).toEqual([...rotated]);
    b.tap([300, 150]);
    b.drag([300, 200], [330, 210]);
    const moved = nodesOf(b).find(([x, y]) => Math.abs(x - 210) < 1 && Math.abs(y + 330) < 1);
    expect(moved).toBeDefined();
    expect(b.matrix()).toEqual([...rotated]);
  });
});
// 時間を測るための一時的な行
