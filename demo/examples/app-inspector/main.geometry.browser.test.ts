import type { ShapeData } from "path2draw";
import { describe, expect, it } from "vitest";
import { setup } from "../../testing/app-inspector-fields.ts";
import { dragOn } from "../../testing/app-layers-mount.ts";
import { imageData } from "../../testing/convert-mount.ts";
import { readD } from "../../testing/path-d.ts";
import { addShape, idsOf, matrixOf, shapeOf } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";

describe("position and size", () => {
  const opened = (lang?: "ja") => {
    const t = setup(lang ? { lang } : {});
    const { geometry } = t;
    const field = (key: string) =>
      geometry().querySelector<HTMLInputElement>(`input[id$="-${key}"]`) as HTMLInputElement;
    const set = (key: string, value: string) => {
      field(key).value = value;
      field(key).dispatchEvent(new Event("change"));
    };
    const lock = () =>
      geometry().querySelector<HTMLButtonElement>(".p2d-lock") as HTMLButtonElement;
    const values = () => ["x", "y", "width", "height"].map((key) => field(key).value);
    const info = () => shapeOf(t.drawing, t.drawing.selection.ids[0] as string);
    const box = () => {
      const b = t.drawing.selection.bounds;
      return b && [b.x, b.y, b.width, b.height];
    };
    const letters = () => info()?.d?.replace(/[^a-z]/gi, "");
    const steps = () => {
      // undoing the shapes away takes them out of the selection, so select them again after
      const selected = t.drawing.selection.ids;
      let n = 0;
      while (t.drawing.canUndo) {
        t.drawing.undo();
        n++;
      }
      for (let i = 0; i < n; i++) t.drawing.redo();
      t.drawing.select(selected);
      return n;
    };
    t.drawing.select([t.rect]);
    geometry().open = true;
    const before = steps();
    return { ...t, field, set, lock, values, info, box, letters, steps, before };
  };

  it("is a closed details between the style details and the path data", () => {
    const { drawing, rect, styleDetails, details, geometry } = setup();
    drawing.select([rect]);
    const section = geometry();
    expect(section.open).toBe(false);
    expect(section.querySelector("summary")?.textContent).toBe("Position & size");
    expect(section.querySelector("summary h1, summary h2, summary h3")).toBeNull();
    expect(styleDetails().compareDocumentPosition(section)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(section.compareDocumentPosition(details())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows the box of the shape, and the radius only for a rectangle", () => {
    const { drawing, line, rect, values, field, geometry } = opened();
    expect(values()).toEqual(["200", "200", "100", "100"]);
    expect(field("radius").disabled).toBe(false);
    expect(field("radius").value).toBe("0");
    expect(geometry().querySelector(".p2d-lock")?.getAttribute("aria-pressed")).toBe("true");
    drawing.select([line]);
    expect(values()).toEqual(["10", "10", "90", "90"]);
    expect([field("radius").disabled, field("radius").value]).toEqual([true, ""]);
    drawing.select([rect]);
    expect(values()).toEqual(["200", "200", "100", "100"]);
  });

  it("uses the words of lang", () => {
    const { geometry, lock } = opened("ja");
    expect(geometry().querySelector("summary")?.textContent).toBe("位置とサイズ");
    expect(lock().getAttribute("aria-label")).toBe("縦横比を固定");
    expect(geometry().textContent).toContain("角の丸み");
  });

  it("moves the shape with X and Y: only its transform changes, and one undo step each", () => {
    const { drawing, rect, set, box, values, field, info, textarea, steps, before } = opened();
    set("x", "250");
    expect(box()).toEqual([250, 200, 100, 100]);
    expect(info()?.transform).toEqual([1, 0, 0, 1, 50, 0]);
    expect(idsOf(drawing)).toContain(rect);
    expect(values()).toEqual(["250", "200", "100", "100"]);
    set("y", "-10.5");
    expect(box()).toEqual([250, -10.5, 100, 100]);
    expect(info()?.transform).toEqual([1, 0, 0, 1, 50, -210.5]);
    expect(info()?.d).toBe("M200 200L300 200L300 300L200 300Z");
    expect(textarea().value).toBe("M250 -10.5L350 -10.5L350 89.5L250 89.5Z");
    drawing.undo();
    expect(box()).toEqual([250, 200, 100, 100]);
    drawing.undo();
    expect(box()).toEqual([200, 200, 100, 100]);
    expect(steps()).toBe(before);
    set("x", "abc");
    expect(field("x").value).toBe("200");
    set("x", "");
    expect(field("x").value).toBe("200");
    expect(steps()).toBe(before);
  });

  it("keeps the path form and moves a shape that has a transform", () => {
    const { drawing, rect, set, box, info } = opened();
    drawing.update([{ id: rect, transform: { a: 2, d: 2, e: 5, f: 5 } }]);
    expect(box()).toEqual([405, 405, 200, 200]);
    set("x", "0");
    expect(box()).toEqual([0, 405, 200, 200]);
    expect(info()?.transform).toEqual([2, 0, 0, 2, -400, 5]);
    drawing.undo();
    expect(box()).toEqual([405, 405, 200, 200]);
  });

  it("moves a rotated shape with X and Y: only the translation of its transform changes", () => {
    const { drawing, rect, set, box, info, values } = opened();
    const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    drawing.update([{ id: rect, transform: [cos, sin, -sin, cos, 10, 20] }]);
    const [x0, y0] = box() as number[];
    set("x", "100");
    expect((box() as number[])[0]).toBeCloseTo(100, 3);
    expect((box() as number[])[1]).toBeCloseTo(y0 as number, 3);
    expect(info()?.transform?.slice(0, 4)).toEqual([cos, sin, -sin, cos]);
    expect(info()?.transform?.[4]).toBeCloseTo(10 + 100 - (x0 as number), 3);
    expect(info()?.transform?.[5]).toBe(20);
    set("y", "50");
    expect((box() as number[])[0]).toBeCloseTo(100, 3);
    expect((box() as number[])[1]).toBeCloseTo(50, 3);
    expect(info()?.transform?.slice(0, 4)).toEqual([cos, sin, -sin, cos]);
    expect(Number(values()[0])).toBeCloseTo(100, 2);
    expect(Number(values()[1])).toBeCloseTo(50, 2);
    drawing.undo();
    expect((box() as number[])[1]).toBeCloseTo(y0 as number, 3);
  });

  it("resizes with W and H in proportion, keeping the line width, as one undo step", () => {
    const { drawing, set, box, values, lock, info, steps, before } = opened();
    expect(lock().getAttribute("aria-pressed")).toBe("true");
    set("width", "200");
    expect(box()).toEqual([200, 200, 200, 200]);
    expect(values()).toEqual(["200", "200", "200", "200"]);
    expect(info()?.style.lineWidth).toBe(2);
    drawing.undo();
    expect(box()).toEqual([200, 200, 100, 100]);
    expect(steps()).toBe(before);
    lock().click();
    expect(lock().getAttribute("aria-pressed")).toBe("false");
    set("height", "40");
    expect(box()).toEqual([200, 200, 100, 40]);
    set("width", "150");
    expect(box()).toEqual([200, 200, 150, 40]);
    lock().click();
    set("height", "80");
    expect(box()).toEqual([200, 200, 300, 80]);
  });

  it("puts back a size under 1 and what is not a number", () => {
    const { set, field, box, steps, before } = opened();
    for (const wrong of ["0", "0.5", "-5", "abc", "", "1e999"]) {
      set("width", wrong);
      expect(field("width").value).toBe("100");
      set("height", wrong);
      expect(field("height").value).toBe("100");
    }
    expect(box()).toEqual([200, 200, 100, 100]);
    expect(steps()).toBe(before);
  });

  it("keeps both sides at 1 or more when the ratio is locked", () => {
    const { drawing, set, box } = opened();
    const wide = addShape(drawing, "M0 0L1000 0L1000 100L0 100Z", { strokeStyle: "#000" });
    drawing.select([wide]);
    set("width", "5");
    expect(box()).toEqual([0, 0, 10, 1]);
  });

  it("scales a path that is none of the shapes, and an arc with it", () => {
    const { drawing, set, box } = opened();
    const bow = addShape(drawing, "M100 100C100 50 200 50 200 100", { strokeStyle: "#000" });
    drawing.select([bow]);
    const before = box() as number[];
    set("width", String((before[2] as number) * 2));
    const after = box() as number[];
    expect(after[0]).toBeCloseTo(100, 1);
    expect(after[2]).toBeCloseTo((before[2] as number) * 2, 1);
    expect(after[3]).toBeCloseTo((before[3] as number) * 2, 1);
  });

  it("takes the line width of a shape that was scaled, as it is drawn", () => {
    const { drawing, rect, set, box, info } = opened();
    drawing.update([{ id: rect, transform: { a: 2, d: 2 } }]);
    set("width", "100");
    expect(box()).toEqual([400, 400, 100, 100]);
    expect(info()?.style.lineWidth).toBe(4);
    expect(info()?.transform).toBeUndefined();
  });

  it("leaves out the width of a vertical line and the height of a horizontal line", () => {
    const { drawing, set, field, lock, box, info, values } = opened();
    const vertical = addShape(drawing, "M50 10L50 90", { strokeStyle: "#000" });
    drawing.select([vertical]);
    expect(values()).toEqual(["50", "10", "0", "80"]);
    expect(field("width").disabled).toBe(true);
    expect(field("height").disabled).toBe(false);
    expect(lock().disabled).toBe(true);
    set("height", "160");
    expect(box()).toEqual([50, 10, 0, 160]);
    const horizontal = addShape(drawing, "M10 50L90 50", { strokeStyle: "#000" });
    drawing.select([horizontal]);
    expect(field("height").disabled).toBe(true);
    expect(field("width").disabled).toBe(false);
    set("width", "40");
    expect(box()).toEqual([10, 50, 40, 0]);
    for (const value of values()) expect(value).not.toContain("NaN");
    expect(info()?.d).not.toContain("NaN");
  });

  it("turns a rectangle into a rounded rectangle and back with the radius", () => {
    const { drawing, set, field, letters, box, info, steps, before } = opened();
    set("radius", "20");
    expect(letters()).toBe("MLALALALAZ");
    expect(field("radius").value).toBe("20");
    expect(box()).toEqual([200, 200, 100, 100]);
    set("radius", "999");
    expect(field("radius").value).toBe("50");
    set("radius", "0");
    expect(letters()).toBe("MLLLZ");
    expect(info()?.d).toBe("M200 200L300 200L300 300L200 300Z");
    drawing.undo();
    expect(field("radius").value).toBe("50");
    drawing.undo();
    expect(field("radius").value).toBe("20");
    drawing.undo();
    expect(letters()).toBe("MLLLZ");
    expect(steps()).toBe(before);
  });

  it("puts back a radius that is below 0 or not a number", () => {
    const { set, field, steps, before } = opened();
    for (const wrong of ["-1", "abc", ""]) {
      set("radius", wrong);
      expect(field("radius").value).toBe("0");
    }
    expect(steps()).toBe(before);
  });

  it("keeps the radius, within half the shorter side, when the size changes", () => {
    const { set, field, lock, box, info, letters } = opened();
    set("radius", "30");
    lock().click();
    set("height", "40");
    expect(letters()).toBe("MLALALALAZ");
    expect(field("radius").value).toBe("20");
    expect(box()).toEqual([200, 200, 100, 40]);
    set("width", "300");
    expect(field("radius").value).toBe("20");
    expect(info()?.d).toContain("A20 20 0 0 1");
  });

  it("keeps an ellipse an ellipse, and has no radius for it", () => {
    const { drawing, set, field, box, letters } = opened();
    const ellipse = addShape(drawing, "M300 150A100 50 0 0 1 100 150A100 50 0 0 1 300 150Z", {
      strokeStyle: "#000",
    });
    drawing.select([ellipse]);
    expect([field("radius").disabled, field("radius").value]).toEqual([true, ""]);
    expect(box()).toEqual([100, 100, 200, 100]);
    set("width", "400");
    expect(box()).toEqual([100, 100, 400, 200]);
    expect(letters()).toBe("MAAZ");
  });

  const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];

  const expectTransform = (shape: ShapeData | undefined, wanted: readonly number[]) => {
    expect(shape?.transform).toHaveLength(6);
    for (const [i, n] of wanted.entries()) expect(shape?.transform?.[i]).toBeCloseTo(n, 6);
  };

  describe("of an image", () => {
    const withImage = (transform: ShapeData["transform"]) => {
      const t = opened();
      const image = imageData("picture", { transform });
      t.drawing.update([image]);
      t.drawing.select(["picture"]);
      return { ...t, image };
    };

    it.each([
      ["upright", [1.5, 0, 0, 1.5, 300, 150]],
      ["turned by 30°", [1.5 * cos, 1.5 * sin, -1.5 * sin, 1.5 * cos, 300, 150]],
    ] as const)("resizes the picture with W from its top left corner: %s", (_, transform) => {
      const { drawing, set, info, values, image, steps } = withImage(transform);
      const before = steps();
      expect(values().slice(2)).toEqual(["300", "150"]);
      set("width", "600");
      const [a, b, c, d, e, f] = transform;
      expectTransform(info(), [2 * a, 2 * b, 2 * c, 2 * d, e, f]);
      expect(info()?.d).toBe(image.d);
      expect(info()?.image).toEqual(image.image);
      expect(info()?.style).toEqual(image.style);
      expect(values().slice(2)).toEqual(["600", "300"]);
      expect(steps()).toBe(before + 1);
      drawing.undo();
      expect(info()?.transform).toEqual(transform);
    });

    it("stretches along its own side when the ratio is not locked", () => {
      const { set, lock, info, values } = withImage([cos, sin, -sin, cos, 300, 150]);
      lock().click();
      set("height", "50");
      expectTransform(info(), [cos, sin, -sin / 2, cos / 2, 300, 150]);
      expect(values().slice(2)).toEqual(["200", "50"]);
    });

    it("has no corner radius", () => {
      const { field } = withImage([1, 0, 0, 1, 300, 150]);
      expect(field("radius").closest("[hidden]")).not.toBeNull();
    });
  });

  describe("of a turned shape", () => {
    const turn = [cos, sin, -sin, cos, 300, 20] as const;
    const turned = (d?: string) => {
      const t = opened();
      const id = d ? addShape(t.drawing, d, { strokeStyle: "#000", lineWidth: 2 }) : t.rect;
      t.drawing.update([{ id, transform: turn }]);
      t.drawing.select([id]);
      const corners = () => {
        const matrix = matrixOf(t.info());
        return readD(t.info()?.d ?? "")
          .filter(([letter]) => letter !== "Z")
          .map((command) => {
            const [x, y] = command.slice(-2) as number[];
            return matrix.transformPoint({ x, y });
          });
      };
      return { ...t, corners };
    };

    it("keeps the right angles and the width of a rectangle when H changes", () => {
      const { set, lock, values, corners, info } = turned();
      expect(values().slice(2)).toEqual(["100", "100"]);
      const [first] = corners();
      lock().click();
      set("height", "200");
      const points = corners();
      expect(points).toHaveLength(4);
      const sides = points.map((from, i) => {
        const to = points[(i + 1) % 4] as DOMPoint;
        return [to.x - from.x, to.y - from.y] as const;
      });
      for (const [i, [x, y]] of sides.entries()) {
        const [nextX, nextY] = sides[(i + 1) % 4] as readonly [number, number];
        expect(x * nextX + y * nextY).toBeCloseTo(0, 3);
        expect(Math.hypot(x, y)).toBeCloseTo(i % 2 ? 200 : 100, 3);
      }
      expect(points[0]?.x).toBeCloseTo(first?.x as number, 3);
      expect(points[0]?.y).toBeCloseTo(first?.y as number, 3);
      expectTransform(info(), turn);
      expect(info()?.style.lineWidth).toBe(2);
      expect(values().slice(2)).toEqual(["100", "200"]);
    });

    it("rounds the corners of a rectangle", () => {
      const { set, field, letters, info } = turned();
      expect(field("radius").disabled).toBe(false);
      expect(field("radius").value).toBe("0");
      set("radius", "10");
      expect(letters()).toBe("MLALALALAZ");
      expect(field("radius").value).toBe("10");
      expectTransform(info(), turn);
      set("radius", "0");
      expect(letters()).toBe("MLLLZ");
      expectTransform(info(), turn);
    });

    it("makes a circle an ellipse that is turned", () => {
      const circle = "M200 150A50 50 0 0 1 100 150A50 50 0 0 1 200 150Z";
      const { set, lock, letters, info, values } = turned(circle);
      lock().click();
      set("width", "200");
      expect(letters()).toBe("MAAZ");
      expect(readD(info()?.d ?? "")[1]?.slice(0, 4)).toEqual(["A", 100, 50, 0]);
      expect(values().slice(2)).toEqual(["200", "100"]);
      expectTransform(info(), turn);
    });

    it("takes the scale into the path and the line width, and leaves the turn", () => {
      const { drawing, rect, set, info, values } = turned();
      drawing.update([{ id: rect, transform: [2 * cos, 2 * sin, -2 * sin, 2 * cos, 300, 20] }]);
      expect(values().slice(2)).toEqual(["200", "200"]);
      set("width", "100");
      expect(info()?.d).toBe("M400 400L500 400L500 500L400 500Z");
      expect(info()?.style.lineWidth).toBeCloseTo(4, 6);
      expectTransform(info(), turn);
    });
  });

  describe("Angle", () => {
    const centerOf = ({ drawing }: ReturnType<typeof opened>) => {
      const { x, y, width, height } = drawing.selection.bounds as DOMRectReadOnly;
      return [x + width / 2, y + height / 2] as const;
    };
    const expectCenter = (t: ReturnType<typeof opened>, [x, y]: readonly [number, number]) => {
      const [nowX, nowY] = centerOf(t);
      expect(nowX).toBeCloseTo(x, 6);
      expect(nowY).toBeCloseTo(y, 6);
    };

    it("turns a rectangle about its center, in one step of Undo, and back with 0", () => {
      const t = opened();
      const { field, set, info, values, steps, before, drawing } = t;
      const { d } = info() as ShapeData;
      expect(field("angle").value).toBe("0");
      set("angle", "30");
      expect(field("angle").value).toBe("30");
      const m = new DOMMatrix().translate(250, 250).rotate(30).translate(-250, -250);
      expectTransform(info(), [m.a, m.b, m.c, m.d, m.e, m.f]);
      expect(info()?.d).toBe(d);
      expectCenter(t, [250, 250]);
      expect(values().slice(2)).toEqual(["100", "100"]);
      expect(steps()).toBe(before + 1);
      set("angle", "0");
      expect(field("angle").value).toBe("0");
      expect(info()?.transform).toBeUndefined();
      drawing.undo();
      expect(field("angle").value).toBe("30");
    });

    it.each([
      ["-90", "-90"],
      ["180", "180"],
      ["-180", "180"],
      ["270", "-90"],
      ["370", "10"],
      ["12.345", "12.35"],
    ])("shows %s as %s", (typed, shown) => {
      const { field, set } = opened();
      set("angle", typed);
      expect(field("angle").value).toBe(shown);
    });

    it("puts back what is not a number", () => {
      const { field, set, steps, before } = opened();
      for (const typed of ["", "abc"]) {
        set("angle", typed);
        expect(field("angle").value).toBe("0");
      }
      expect(steps()).toBe(before);
    });

    it("follows the handle that rotates", () => {
      const t = opened();
      const { canvas, drawing, field } = t;
      drawing.select([t.rect]);
      t.app.tool = "select";
      drawing.select([t.rect]);
      dragOn(canvas, [
        [250, 171],
        [300, 200],
        [329, 250],
      ]);
      expect(Number(field("angle").value)).toBeCloseTo(90, 0);
      expectCenter(t, [250, 250]);
    });

    it("stays when W, H and the corner radius change", () => {
      const { field, set, lock } = opened();
      lock().click();
      set("angle", "30");
      for (const [key, value] of [
        ["width", "160"],
        ["height", "40"],
        ["radius", "8"],
      ] as const) {
        set(key, value);
        expect(field(key).value).toBe(value);
        expect(field("angle").value).toBe("30");
      }
    });

    it.each([
      ["a text", { text: { value: "Hello", size: 40, family: "sans-serif" }, d: "M0 0H120V48H0Z" }],
      ["an image", imageData("other", {})],
      ["a mirrored line", { d: "M0 0L80 40", style: { strokeStyle: "#000", lineWidth: 2 } }],
    ] as const)("turns %s about its center", (name, shape) => {
      const t = opened();
      const { drawing, field, set, info } = t;
      const flip = name === "a mirrored line" ? -1 : 1;
      drawing.update([{ ...shape, id: "it", transform: [flip, 0, 0, 1, 300, 150] }]);
      drawing.select(["it"]);
      expect(field("angle").closest("[hidden]")).toBeNull();
      expect(field("angle").value).toBe("0");
      const center = centerOf(t);
      set("angle", "30");
      expect(field("angle").value).toBe("30");
      expectCenter(t, center);
      set("angle", "0");
      expectTransform(info(), [flip, 0, 0, 1, 300, 150]);
    });

    it("has a name in Japanese, is off with several shapes, and passes axe-core", async () => {
      const { drawing, field, geometry, line, rect, container } = opened("ja");
      expect(field("angle").labels?.[0]?.textContent).toBe("角度");
      expect(await axeViolations(container)).toEqual([]);
      drawing.select([line, rect]);
      expect(geometry().checkVisibility()).toBe(true);
      expect([field("angle").disabled, field("angle").value]).toEqual([true, ""]);
      expect(await axeViolations(container)).toEqual([]);
    });
  });

  describe("with the edit tool", () => {
    const dragCorner = (t: ReturnType<typeof opened>, from: number[], to: number[]) => {
      t.app.tool = "edit";
      dragOn(t.canvas, [from, to] as [number, number][]);
      const d = t.info()?.d ?? "";
      const bounds = t.drawing.selection.bounds;
      const commands = readD(d);
      const arc = commands.find(([letter]) => letter === "A");
      return {
        letters: commands.map(([letter]) => letter).join(""),
        width: bounds?.width,
        height: bounds?.height,
        x: bounds?.x,
        y: bounds?.y,
        radius: arc?.[1],
      };
    };

    it("still has the 8 handles and the radius handle of a rectangle written here", () => {
      const t = opened();
      t.set("radius", "20");
      t.set("width", "150");
      t.lock().click();
      t.set("height", "100");
      expect(dragCorner(t, [350, 300], [400, 330])).toEqual({
        letters: "MLALALALAZ",
        x: 200,
        y: 200,
        width: 200,
        height: 130,
        radius: 20,
      });
      dragOn(t.canvas, [
        [232, 232],
        [252, 252],
      ]);
      expect(readD(t.info()?.d ?? "").find(([letter]) => letter === "A")?.[1]).toBe(40);
    });

    it("still has the 8 handles of a rectangle and an ellipse after a resize", () => {
      const t = opened();
      t.set("width", "200");
      expect(dragCorner(t, [400, 400], [440, 460])).toMatchObject({
        letters: "MLLLZ",
        width: 240,
        height: 260,
      });
      const ellipse = addShape(t.drawing, "M300 150A100 50 0 0 1 100 150A100 50 0 0 1 300 150Z", {
        strokeStyle: "#000",
      });
      t.drawing.select([ellipse]);
      t.set("width", "300");
      expect(dragCorner(t, [400, 100], [440, 60])).toMatchObject({
        letters: "MAAZ",
        width: 340,
        height: 190,
      });
    });
  });

  it("follows a change of the shape from elsewhere", () => {
    const { drawing, rect, values } = opened();
    drawing.update([{ id: rect, transform: [1, 0, 0, 1, 30, 40] }]);
    expect(values()).toEqual(["230", "240", "100", "100"]);
    drawing.undo();
    expect(values()).toEqual(["200", "200", "100", "100"]);
  });

  it("is off for a shape without a box, and disabled with the app", () => {
    const { app, drawing, geometry, field, set, rect, box } = opened();
    const empty = addShape(drawing, "M10 10", { strokeStyle: "#000" });
    drawing.select([empty]);
    const off = () =>
      ["x", "y", "width", "height", "angle", "radius"].map((key) => field(key).disabled);
    expect(off()).toEqual([true, true, true, true, true, true]);
    drawing.select([rect]);
    expect(off()).toEqual([false, false, false, false, false, false]);
    app.disabled = true;
    expect(geometry().closest("fieldset")?.disabled).toBe(true);
    set("x", "5");
    expect(box()).toEqual([200, 200, 100, 100]);
  });
});
// 時間を測るための一時的な行
