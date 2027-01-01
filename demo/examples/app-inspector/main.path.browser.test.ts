import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  errorOf,
  setup,
  TYPING_TEST_TIMEOUT_MS,
  typeInto,
} from "../../testing/app-inspector-fields.ts";
import { dragOn, mountAppWithLayers } from "../../testing/app-layers-mount.ts";
import { paperInBitmap } from "../../testing/paper.ts";
import { nodesOf } from "../../testing/path-d.ts";
import { addShape, idsOf, shapeOf } from "../../testing/shapes.ts";
import { eventually } from "../../testing/wait.ts";

describe("the path data of the selected shape", () => {
  it("puts the path data in a closed details, in a monospace field of at most 8 lines", () => {
    const { drawing, line, details, textarea } = setup();
    drawing.select([line]);
    expect(details().open).toBe(false);
    details().open = true;
    const style = getComputedStyle(textarea());
    expect(style.fontFamily).toMatch(/monospace/);
    const lineHeight = Number.parseFloat(style.lineHeight);
    expect(Number.parseFloat(style.maxHeight)).toBeLessThanOrEqual(lineHeight * 8 + 10);
  });

  it("gives the shape the path data with Apply, as one undo step that keeps its place", async () => {
    const { drawing, line, details, textarea, button } = setup();
    drawing.select([line]);
    details().open = true;
    await typeInto(textarea(), "M10 10L200 40");
    await userEvent.click(button("Apply"));
    expect(idsOf(drawing)[0]).toBe(line);
    expect(shapeOf(drawing, line)?.d).toBe("M10 10L200 40");
    expect(drawing.selection.ids).toEqual([line]);
    expect(textarea().value).toBe("M10 10L200 40");
    drawing.undo();
    expect(idsOf(drawing)[0]).toBe(line);
    expect(textarea().value).toBe("M10 10L100 100");
  });

  it("applies with Ctrl+Enter and when the field is left", async () => {
    const { drawing, details, textarea, width, line } = setup();
    drawing.select([line]);
    details().open = true;
    await typeInto(textarea(), "M0 0L50 50{Control>}{Enter}{/Control}");
    expect(drawing.selection.shapes[0]?.d).toBe("M0 0L50 50");
    await typeInto(textarea(), "M5 5L60 60");
    width().focus();
    expect(drawing.selection.shapes[0]?.d).toBe("M5 5L60 60");
  });

  it(
    "says where wrong path data goes wrong while typing, and does not change the shape",
    async () => {
      const { drawing, line, details, textarea, button } = setup();
      drawing.select([line]);
      details().open = true;
      const before = drawing.toJSON();
      await typeInto(textarea(), "M10 10L20 x");
      await eventually(() =>
        expect(errorOf(textarea())).toBe("At character 11: a number is required"),
      );
      expect(textarea().getAttribute("aria-invalid")).toBe("true");
      const message = document.getElementById(
        textarea().getAttribute("aria-describedby") as string,
      );
      expect(message?.getAttribute("aria-live")).toBe("polite");
      await userEvent.click(button("Apply"));
      expect(drawing.toJSON()).toEqual(before);
      expect(textarea().selectionStart).toBe(10);
      await typeInto(textarea(), "M10 10L20 30");
      await eventually(() => expect(textarea().hasAttribute("aria-invalid")).toBe(false));
    },
    TYPING_TEST_TIMEOUT_MS,
  );

  it("puts the path data of the shape back with Revert and with Escape, which goes no further", async () => {
    const { drawing, line, details, textarea, button, container } = setup();
    drawing.select([line]);
    details().open = true;
    await typeInto(textarea(), "M1 1L2 x");
    await userEvent.click(button("Revert"));
    expect(textarea().value).toBe("M10 10L100 100");
    expect(textarea().hasAttribute("aria-invalid")).toBe(false);
    expect(idsOf(drawing)[0]).toBe(line);

    const escapes = vi.fn();
    container.addEventListener("keydown", (e) => escapes(e.defaultPrevented));
    await typeInto(textarea(), "M1 1L2 2");
    await userEvent.keyboard("{Escape}");
    expect(textarea().value).toBe("M10 10L100 100");
    expect(escapes).toHaveBeenLastCalledWith(true);
    expect(drawing.selection.ids).toEqual([line]);
  });
});

describe("points, closing and the edit tool", () => {
  const WAVE: [number, number][] = Array.from({ length: 31 }, (_, i) => [
    100 + i * 20,
    300 + 80 * Math.sin((100 + i * 20) / 60),
  ]);
  const POLYLINE = "M300 100L400 100L400 200";
  const commandsOf = (d: string | undefined) => d?.match(/[A-Z][^A-Z]*/g) ?? [];
  const changedAt = (before: string | undefined, after: string | undefined) =>
    commandsOf(after).flatMap((c, i) => (c === commandsOf(before)[i] ? [] : [i]));
  const savedD = (drawing: { toJSON(): unknown }) =>
    Object.values((drawing.toJSON() as { shapes: Record<string, { d?: string }> }).shapes).at(-1)
      ?.d;
  const r2 = (n: number) => String(Math.round(n * 100) / 100);

  const opened = (lang?: "ja") => {
    const t = setup(lang ? { lang } : {});
    const points = () =>
      t
        .details()
        .querySelector<HTMLDetailsElement>('details[data-section="points"]') as HTMLDetailsElement;
    const rows = () => [...points().querySelectorAll<HTMLElement>(".p2d-point")];
    const field = (row: number, name: string) => {
      const label = [...(rows()[row]?.querySelectorAll("label") ?? [])].find(
        (l) => l.textContent === name,
      );
      return document.getElementById(label?.htmlFor ?? "") as HTMLInputElement;
    };
    const set = (row: number, name: string, value: string) => {
      field(row, name).value = value;
      field(row, name).dispatchEvent(new Event("change"));
    };
    const more = () =>
      points().querySelector<HTMLButtonElement>(".p2d-points-all") as HTMLButtonElement;
    const quick = (name: string) =>
      [...t.details().querySelectorAll("button")].find((b) => b.textContent === name && !b.hidden);
    const info = () => shapeOf(t.drawing, t.drawing.selection.ids[0] as string);
    const show = (path: string) => {
      t.drawing.select([path]);
      t.details().open = true;
      points().open = true;
    };
    return { ...t, points, rows, field, set, more, quick, info, show };
  };

  it("is a closed details in the path section, with a row for each command", () => {
    const { drawing, line, details, points, rows, field } = opened();
    drawing.select([line]);
    expect(points().open).toBe(false);
    expect(details().contains(points())).toBe(true);
    expect(points().querySelector("summary")?.textContent).toBe("Points");
    expect(rows().map((r) => r.querySelector(".p2d-point-kind")?.textContent)).toEqual(["M", "L"]);
    expect([field(0, "X").value, field(0, "Y").value]).toEqual(["10", "10"]);
    expect([field(1, "X").value, field(1, "Y").value]).toEqual(["100", "100"]);
    expect(rows()[1]?.getAttribute("aria-label")).toBe("L 2");
  });

  it("moves an end point on Enter or when left, as one undo step, and puts back what is no number", async () => {
    const { drawing, line, show, field, set, info } = opened();
    show(line);
    await typeInto(field(1, "X"), "150{Enter}");
    expect(info()?.d).toBe("M10 10L150 100");
    expect(field(1, "X").value).toBe("150");
    set(1, "Y", "40");
    expect(info()?.d).toBe("M10 10L150 40");
    set(0, "X", "");
    expect(info()?.d).toBe("M10 10L150 40");
    expect(field(0, "X").value).toBe("10");
    drawing.undo();
    drawing.undo();
    expect(idsOf(drawing)[0]).toBe(line);
    expect(info()?.d).toBe("M10 10L100 100");
  });

  it("changes the control points and the radii on their own, and not to 0", () => {
    const { drawing, show, field, set, info } = opened();
    const curve = addShape(drawing, "M50 400C100 300 150 500 200 400Q250 300 300 400", {
      strokeStyle: "#000",
    });
    show(curve);
    set(1, "C1 X", "110");
    set(1, "C2 Y", "510");
    expect(info()?.d).toBe("M50 400C110 300 150 510 200 400Q250 300 300 400");
    set(2, "Q Y", "250");
    expect(info()?.d).toBe("M50 400C110 300 150 510 200 400Q250 250 300 400");
    expect(field(1, "C1 X").value).toBe("110");
    const arc = addShape(drawing, "M10 10A20 10 0 0 1 60 40L100 100", { strokeStyle: "#000" });
    show(arc);
    set(1, "RX", "30");
    expect(info()?.d).toBe("M10 10A30 10 0 0 1 60 40L100 100");
    set(1, "RY", "0");
    expect(info()?.d).toBe("M10 10A30 10 0 0 1 60 40L100 100");
    expect(field(1, "RY").value).toBe("10");
  });

  it("moves the curves beside a point of a pen line and no other number, and the edit tool goes on from there", () => {
    const { app, drawing, canvas, show, rows, field, set, textarea } = opened();
    const shown = () => textarea().value;
    app.tool = "pen";
    dragOn(canvas, WAVE);
    const wave = drawing.shapes.at(-1)?.id as string;
    show(wave);
    const drawn = savedD(drawing);
    expect(drawn).toMatch(/^M[\d.]+ [\d.]+c/);
    const before = shown();
    const count = commandsOf(before).length;
    expect(count).toBeGreaterThan(5);
    expect(rows().length).toBe(Math.min(count, 30));
    const k = Math.min(count, 30) >> 1;
    const [ax, ay] = [Number(field(k, "X").value), Number(field(k, "Y").value)];

    set(k, "X", r2(ax + 25));
    expect(changedAt(before, shown())).toEqual([k, k + 1]);
    expect([field(k, "X").value, field(k, "Y").value]).toEqual([r2(ax + 25), r2(ay)]);
    drawing.undo();
    expect(shown()).toBe(before);
    expect(savedD(drawing)).toBe(drawn);

    set(k, "C1 Y", "123");
    expect(changedAt(before, shown())).toEqual([k]);
    drawing.undo();
    set(k, "C2 X", "321");
    expect(changedAt(before, shown())).toEqual([k]);
    drawing.undo();

    set(k, "Y", r2(ay + 30));
    const edited = shown();
    const letters = commandsOf(edited)
      .map((c) => c[0])
      .join("");
    app.tool = "edit";
    const nodes = nodesOf(edited);
    const node: [number, number] = [nodes[2 * k] as number, nodes[2 * k + 1] as number];
    dragOn(canvas, [node, [node[0] + 12, node[1] - 20]]);
    const after = shown();
    expect(
      commandsOf(after)
        .map((c) => c[0])
        .join(""),
    ).toBe(letters);
    expect(changedAt(edited, after)).toEqual([k, k + 1]);
    expect(savedD(drawing)).toMatch(/^M[\d.]+ [\d.]+c/);
    const moved = nodesOf(after);
    expect(moved[2 * k]).toBeCloseTo(node[0] + 12, 0);
    expect(moved[2 * k + 1]).toBeCloseTo(node[1] - 20, 0);
  });

  it("closes and opens a polyline as one undo step, and the closing side gets the line", async () => {
    const { drawing, canvas, show, quick, info } = opened();
    const open = addShape(drawing, POLYLINE, {
      strokeStyle: "#000000",
      fillStyle: "#ffd43b",
      lineWidth: 10,
    });
    show(open);
    expect(quick("Open the line")).toBeUndefined();
    const side = () => {
      const paper = paperInBitmap(canvas);
      const scale = paper.width / 800;
      const [r, g, b] = (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(
        Math.round(paper.left + 350 * scale),
        Math.round(paper.top + 150 * scale),
        1,
        1,
      ).data;
      return [r, g, b];
    };
    await eventually(() => expect(side()).not.toEqual([0, 0, 0]));
    quick("Close the line")?.click();
    expect(info()?.d).toBe(`${POLYLINE}Z`);
    expect(quick("Close the line")).toBeUndefined();
    await eventually(() => expect(side()).toEqual([0, 0, 0]));
    drawing.undo();
    expect(drawing.shapes.at(-1)?.id).toBe(open);
    expect(info()?.d).toBe(POLYLINE);
    quick("Close the line")?.click();
    quick("Open the line")?.click();
    expect(info()?.d).toBe(POLYLINE);
  });

  it("has Close path off for a box, an arc, a line of one side or more than one line", () => {
    const { drawing, show, rect, line, quick } = opened();
    const paths = ["M0 0A5 5 0 0 1 10 0L20 20", "M0 0L10 0M20 20L30 30L40 20"].map((d) =>
      addShape(drawing, d, { strokeStyle: "#000" }),
    );
    for (const path of [rect, line, ...paths]) {
      show(path);
      expect(quick("Close the line")?.disabled).toBe(true);
      expect(quick("Open the line")).toBeUndefined();
    }
  });

  it("shows the points on the canvas with the shape still selected", () => {
    const { app, drawing, line, show, quick } = opened();
    show(line);
    const button = quick("Edit points") as HTMLButtonElement;
    expect(button.getAttribute("aria-pressed")).toBe("false");
    button.click();
    expect(app.tool).toBe("select");
    expect(drawing.selection.ids).toEqual([line]);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    app.tool = "pen";
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves the edit button out when the app has no edit tool", () => {
    const { drawing, root } = mountAppWithLayers({ tools: ["pen"] });
    const path = addShape(drawing, "M10 10L100 100", { strokeStyle: "#000" });
    drawing.select([path]);
    expect(root.querySelector<HTMLElement>(".p2d-edit-points")?.hidden).toBe(true);
  });

  it("shows 30 rows of a long path, all with the button, and starts over for another shape", () => {
    const { drawing, show, rows, more, line, rect, info } = opened();
    const long = addShape(
      drawing,
      `M0 0${Array.from({ length: 39 }, (_, i) => `L${i + 1} ${(i % 2) * 10}`).join("")}`,
      { strokeStyle: "#000" },
    );
    show(long);
    expect(rows()).toHaveLength(30);
    expect(more().hidden).toBe(false);
    expect(more().textContent).toBe("Show all 40 points");
    more().click();
    expect(rows()).toHaveLength(40);
    expect(more().hidden).toBe(true);
    expect(document.activeElement).toBe(rows()[30]?.querySelector("input"));
    drawing.select([line]);
    expect(rows()).toHaveLength(2);
    drawing.select([long]);
    expect(rows()).toHaveLength(30);
    drawing.select([rect]);
    expect(more().hidden).toBe(true);
    expect(info()?.d).toBe("M200 200L300 200L300 300L200 300Z");
  });

  it("keeps its row while a value is changed, and does nothing while the app is disabled", () => {
    const { app, line, show, rows, set, info } = opened();
    show(line);
    const row = rows()[1];
    set(1, "X", "120");
    expect(rows()[1]).toBe(row);
    app.disabled = true;
    set(1, "X", "130");
    expect(info()?.d).toBe("M10 10L120 100");
  });

  it("speaks the words of lang", () => {
    const { line, show, details, points } = opened("ja");
    show(line);
    expect(points().querySelector("summary")?.textContent).toBe("点");
    expect(details().textContent).toContain("点を編集");
  });
});
// 時間を測るための一時的な行
