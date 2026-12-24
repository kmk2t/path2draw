import type { PathStyle } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { press as pressKey } from "../../testing/app-layers-mount.ts";
import { frames, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

type Mounted = Awaited<ReturnType<typeof mount>>;
type Who = "mouse" | "touch";

const CLUSTERS = ".p2d-history, .p2d-zoom, .p2d-app-files, .p2d-app-controls, .p2d-app-side";
const SIZES = [
  ["a wide screen", 1280, 800],
  ["a phone", 390, 780],
  ["a narrow phone", 320, 640],
  ["a phone held sideways", 844, 390],
  ["a small dialog", 360, 420],
] as const;
const LINE: PathStyle = { strokeStyle: "#1f2328", lineWidth: 4 };
const FILLED: PathStyle = { ...LINE, fillStyle: "#cccccc" };
const ORANGE = "#f08c00";
const SQUARE = "M0 0H60V60H0Z";
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function mount(width: number, height: number, options: DrawingAppOptions = {}) {
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = setup({ tool: "select", ...options }, width, height);
  const { app, root, canvas } = mounted;
  const { drawing } = app;
  await frames();
  const bar = root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
  const inBar = (name: string) =>
    bar.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`) as HTMLButtonElement;
  const panel = root.querySelector<HTMLElement>(".p2d-paint-panel") as HTMLElement;
  const screen = (x: number, y: number) => {
    const box = canvas.getBoundingClientRect();
    const from = drawing.pointOf({ clientX: box.left, clientY: box.top });
    const next = drawing.pointOf({ clientX: box.left + 100, clientY: box.top });
    const scale = 100 / (next.x - from.x);
    return { x: box.left + (x - from.x) * scale, y: box.top + (y - from.y) * scale };
  };
  const frameOnScreen = () => {
    const { bounds } = drawing.selection;
    if (!bounds) throw new Error("nothing is selected");
    const from = screen(bounds.left, bounds.top);
    const to = screen(bounds.right, bounds.bottom);
    return new DOMRect(from.x, from.y, to.x - from.x, to.y - from.y);
  };
  const tap = (x: number, y: number, who: Who) => {
    const at = screen(x, y);
    for (const type of ["pointerdown", "pointerup"]) {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: who,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: at.x,
          clientY: at.y,
        }),
      );
    }
  };
  return { ...mounted, drawing, bar, inBar, panel, screen, frameOnScreen, tap };
}

const overlap = (a: DOMRect, b: DOMRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

const HANDLE_REACH = 12;
const ROTATE_HANDLE_ABOVE = 28;

function expectClearBar({ root, bar, frameOnScreen }: Mounted) {
  expect(bar.checkVisibility()).toBe(true);
  const at = bar.getBoundingClientRect();
  const stage = root.querySelector(".p2d-app-stage")!.getBoundingClientRect();
  expect(at.left).toBeGreaterThanOrEqual(stage.left);
  expect(at.right).toBeLessThanOrEqual(stage.right);
  expect(at.top).toBeGreaterThanOrEqual(stage.top);
  expect(at.bottom).toBeLessThanOrEqual(stage.bottom);
  const frame = frameOnScreen();
  for (const x of [frame.left, frame.right]) {
    for (const y of [frame.top, frame.bottom]) {
      const handle = new DOMRect(
        x - HANDLE_REACH,
        y - HANDLE_REACH,
        2 * HANDLE_REACH,
        2 * HANDLE_REACH,
      );
      expect(overlap(at, handle), `the corner at ${x}, ${y}`).toBe(false);
    }
  }
  const rotates = new DOMRect(
    (frame.left + frame.right) / 2 - HANDLE_REACH,
    frame.top - ROTATE_HANDLE_ABOVE - HANDLE_REACH,
    2 * HANDLE_REACH,
    2 * HANDLE_REACH,
  );
  expect(overlap(at, rotates), "the handle that rotates").toBe(false);
  for (const cluster of root.querySelectorAll<HTMLElement>(CLUSTERS)) {
    if (!cluster.checkVisibility()) continue;
    expect(overlap(at, cluster.getBoundingClientRect()), cluster.className).toBe(false);
  }
}

const gapToTheShape = ({ bar, frameOnScreen }: Mounted) => {
  const at = bar.getBoundingClientRect();
  const frame = frameOnScreen();
  return Math.max(frame.top - at.bottom, at.top - frame.bottom);
};
const NEAR = 54;

describe("the bar is beside the selected shapes", () => {
  for (const [name, width, height] of SIZES) {
    for (const paper of [false, true]) {
      it(`clear of the corners and the tools, on ${name}, ${paper ? "a paper" : "no edges"}`, async () => {
        const mounted = await mount(width, height, paper ? { width: 800, height: 600 } : {});
        const { drawing, canvas, tap } = mounted;
        const view = canvas.getBoundingClientRect();
        const middle = drawing.pointOf({
          clientX: view.left + view.width / 2,
          clientY: view.top + view.height / 2,
        });
        for (const who of ["mouse", "touch"] as const) {
          drawing.update([
            {
              id: "a",
              d: SQUARE,
              style: FILLED,
              transform: [1, 0, 0, 1, middle.x - 30, middle.y - 30],
            },
          ]);
          tap(middle.x, middle.y, who);
          expect(drawing.selection.ids).toEqual(["a"]);
          expectClearBar(mounted);
          expect(gapToTheShape(mounted)).toBeLessThanOrEqual(NEAR);
          drawing.select([]);
        }
      });
    }
  }

  it("under a shape at the top, and in the canvas for one at a side", async () => {
    const mounted = await mount(390, 780);
    const { drawing, bar, frameOnScreen } = mounted;
    drawing.update([{ id: "a", d: SQUARE, style: FILLED }]);
    drawing.select(["a"]);
    expectClearBar(mounted);
    expect(bar.getBoundingClientRect().top).toBeGreaterThan(frameOnScreen().bottom);
  });

  it("follows the shape when the view is scrolled, zoomed and turned", async () => {
    const mounted = await mount(390, 780);
    const { drawing, container, bar } = mounted;
    drawing.update([{ id: "a", d: "M150 250H210V310H150Z", style: FILLED }]);
    drawing.select(["a"]);
    const start = bar.getBoundingClientRect();
    const expectNear = () => {
      expectClearBar(mounted);
      expect(gapToTheShape(mounted)).toBeLessThanOrEqual(NEAR);
    };
    expectNear();
    drawing.changeCanvas({ scrollBy: { x: 0, y: 60 } });
    await eventually(() =>
      expect(bar.getBoundingClientRect().top).toBeCloseTo(start.top - 60, -0.5),
    );
    expectNear();
    mounted.button("Zoom in")!.click();
    await frames();
    expectNear();
    container.style.width = "844px";
    container.style.height = "390px";
    await page.viewport(844, 390);
    await frames();
    drawing.changeCanvas({ scrollBy: { x: 0, y: 100 } });
    await frames();
    expectClearBar(mounted);
  });

  it("goes round the frame of a turned shape", async () => {
    const mounted = await mount(1280, 800);
    const { drawing, bar, screen } = mounted;
    const turned = [Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, 500, 300] as const;
    drawing.update([{ id: "a", d: "M-60 -60H60V60H-60Z", style: LINE, transform: turned }]);
    drawing.select(["a"]);
    const top = screen(500, 300 - 62 * Math.SQRT2);
    expect(top.y - bar.getBoundingClientRect().bottom).toBeCloseTo(22, -0.5);
  });

  it("makes way for the notice, and comes back when it goes", async () => {
    const mounted = await mount(390, 780);
    const { drawing, root, bar } = mounted;
    drawing.update([{ id: "a", d: "M-2000 -2000H4000V4000H-2000Z", style: LINE }]);
    drawing.select(["a"]);
    await frames();
    const { top } = bar.getBoundingClientRect();
    const input = root.querySelector<HTMLInputElement>("input[type=file]") as HTMLInputElement;
    const files = new DataTransfer();
    files.items.add(new File(["not a picture"], "broken.png", { type: "image/png" }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const notice = () => root.querySelector<HTMLElement>(".p2d-notice-box");
    let topWithTheNotice = top;
    const appears = new MutationObserver(() => {
      if (notice()) topWithTheNotice = bar.getBoundingClientRect().top;
      appears.disconnect();
    });
    appears.observe(root.querySelector(".p2d-notice")!, { childList: true });
    later(() => appears.disconnect());
    await eventually(() => expect(notice()).not.toBeNull());
    expect(topWithTheNotice, "before the notice is painted").toBeLessThan(top);
    expect(overlap(bar.getBoundingClientRect(), notice()!.getBoundingClientRect())).toBe(false);
    drawing.update([{ id: "b", d: SQUARE, style: LINE }]);
    await eventually(() => expect(bar.getBoundingClientRect().top).toBe(top));
  });
});

describe("Color in the bar", () => {
  const ELLIPSE = "M150 300a60 60 0 1 0 120 0a60 60 0 1 0 -120 0Z";
  const pick = async ({ panel, inBar }: Mounted, who: Who) => {
    if (who === "mouse") await userEvent.click(inBar("Color"));
    else inBar("Color").click();
    await eventually(() => expect(panel.matches(":popover-open")).toBe(true));
    panel.querySelector<HTMLInputElement>(`input[value="${ORANGE}"]`)!.click();
  };

  it.each([
    ["mouse", "fill", FILLED],
    ["touch", "fill", FILLED],
    ["mouse", "line", LINE],
    ["touch", "line", LINE],
  ] as const)("with a %s, changes the %s in four presses", async (who, part, style) => {
    const mounted = await mount(390, 780);
    const { app, drawing, tap, panel } = mounted;
    drawing.update([{ id: "a", d: ELLIPSE, style }]);
    app.tool = "pen";
    mounted.root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="select"]')!.click();
    tap(part === "fill" ? 210 : 150, 300, who);
    expect(drawing.selection.ids).toEqual(["a"]);
    await pick(mounted, who);
    const now = drawing.shapes[0]?.style;
    expect(part === "fill" ? now?.fillStyle : now?.strokeStyle).toBe(ORANGE);
    expect(part === "fill" ? now?.strokeStyle : now?.fillStyle).toBe(
      part === "fill" ? LINE.strokeStyle : undefined,
    );
    expect(
      panel.querySelector('.p2d-target[aria-checked="true"]')?.getAttribute("data-target"),
    ).toBe(part === "fill" ? "fill" : "stroke");
    drawing.undo();
    expect(drawing.shapes[0]?.style).toEqual(style);
  });

  it("changes every selected shape and every shape of a group, in one step", async () => {
    const mounted = await mount(1280, 800);
    const { drawing } = mounted;
    drawing.update([
      { id: "a", d: "M300 300H360V360H300Z", style: FILLED },
      { id: "b", d: "M400 300H460V360H400Z", style: FILLED },
    ]);
    const fills = () => drawing.shapes.map((shape) => shape.style?.fillStyle);
    for (const select of [["a", "b"], [drawing.group(["a", "b"]) as string]]) {
      drawing.select(select);
      await pick(mounted, "touch");
      expect(fills()).toEqual([ORANGE, ORANGE]);
      drawing.undo();
      expect(fills()).toEqual([FILLED.fillStyle, FILLED.fillStyle]);
      pressKey(mounted.panel, "Escape");
      expect(document.activeElement).toBe(mounted.inBar("Color"));
    }
  });

  it("stays where it is while the width changes, and is beside the shape after that", async () => {
    const mounted = await mount(1280, 800);
    const { drawing, bar, inBar, panel } = mounted;
    drawing.update([{ id: "a", d: "M300 300H360V360H300Z", style: LINE }]);
    drawing.select(["a"]);
    inBar("Color").click();
    await eventually(() => expect(inBar("Color").getAttribute("aria-expanded")).toBe("true"));
    const { top } = bar.getBoundingClientRect();
    const width = panel.querySelector<HTMLInputElement>(".p2d-width-range") as HTMLInputElement;
    width.value = "40";
    width.dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.shapes[0]?.style?.lineWidth).toBe(40);
    await frames();
    expect(bar.getBoundingClientRect().top).toBe(top);
    panel.hidePopover();
    await eventually(() => expect(bar.getBoundingClientRect().top).toBeCloseTo(top - 18, 0));
  });

  it("opens one panel from both buttons, each next to its own", async () => {
    const { root, drawing, inBar, panel } = await mount(1280, 800);
    drawing.update([{ id: "a", d: "M300 300H360V360H300Z", style: LINE }]);
    drawing.select(["a"]);
    const other = root.querySelector<HTMLButtonElement>(".p2d-paint-button") as HTMLButtonElement;
    for (const button of [other, inBar("Color"), other]) {
      button.click();
      await eventually(() => expect(button.getAttribute("aria-expanded")).toBe("true"));
      const [at, from] = [panel.getBoundingClientRect(), button.getBoundingClientRect()];
      expect(Math.min(Math.abs(from.top - at.bottom), Math.abs(at.top - from.bottom))).toBeLessThan(
        8,
      );
      expect(root.querySelectorAll('[aria-haspopup="dialog"][aria-expanded="true"]')).toHaveLength(
        1,
      );
      expect(overlap(at, from)).toBe(false);
    }
  });

  it("is not there for an image, without the panel, and in an app with no colors", async () => {
    const image = { id: "i", d: SQUARE, image: { src: PIXEL, width: 60, height: 60 } };
    const first = await mount(1280, 800);
    first.drawing.update([image, { id: "a", d: SQUARE, style: FILLED }]);
    first.drawing.select(["i"]);
    expect(first.inBar("Color").hidden).toBe(true);
    first.drawing.select(["i", "a"]);
    expect(first.inBar("Color").hidden).toBe(false);
    first.app.destroy();
    for (const options of [{ paintPopover: false }, { colors: false }] as const) {
      const { app, inBar } = await mount(1280, 800, options);
      expect(inBar("Color")).toBeNull();
      app.destroy();
    }
  });
});

describe("Points and Edit text in the bar", () => {
  const ELLIPSE = "M150 300a60 60 0 1 0 120 0a60 60 0 1 0 -120 0Z";
  const WORDS = {
    id: "t",
    d: SQUARE,
    style: { fillStyle: "#1f2328" },
    text: { value: "Hello", size: 32, family: "sans-serif" },
    transform: [1, 0, 0, 1, 100, 300],
  } as const;
  const press = async (button: HTMLButtonElement, who: Who) => {
    if (who === "mouse") await userEvent.click(button);
    else button.click();
  };
  const field = ({ canvas }: Mounted) =>
    canvas.parentElement!.querySelector<HTMLTextAreaElement>("textarea");
  const shown = ({ bar }: Mounted) =>
    [...bar.querySelectorAll("button")].filter((b) => !b.hidden).map((b) => b.ariaLabel);

  it.each(["mouse", "touch"] as const)("show the points in three presses: %s", async (who) => {
    const mounted = await mount(390, 780, { tool: "pen" });
    const { app, root, drawing, tap, inBar } = mounted;
    drawing.update([{ id: "a", d: ELLIPSE, style: FILLED }]);
    root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="select"]')!.click();
    tap(210, 300, who);
    const points = inBar("Points");
    const pressAHandle = () => {
      tap(150, 300, who);
      return drawing.selection.ids;
    };
    expect(points.ariaPressed).toBe("false");
    await press(points, who);
    expect(points.ariaPressed).toBe("true");
    expect(app.tool).toBe("select");
    expect(pressAHandle()).toEqual(["a"]);
    expect(points.ariaPressed).toBe("true");
    await press(points, who);
    expect(points.ariaPressed).toBe("false");
    await press(points, who);
    pressKey(document.activeElement!, "Escape");
    expect(points.ariaPressed).toBe("false");
    expect(drawing.selection.ids).toEqual(["a"]);
    pressKey(points, "a");
    expect(points.ariaPressed).toBe("true");
  });

  it("the points can be dragged after the press, in one step of Undo", async () => {
    const { drawing, canvas, inBar, screen } = await mount(1280, 800);
    drawing.update([{ id: "a", d: "M300 300L400 300L400 400", style: LINE }]);
    drawing.select(["a"]);
    inBar("Points").click();
    const at = (x: number, y: number, buttons: number) => {
      const { x: clientX, y: clientY } = screen(x, y);
      return { bubbles: true, pointerId: 1, isPrimary: true, buttons, clientX, clientY };
    };
    canvas.dispatchEvent(new PointerEvent("pointerdown", at(300, 300, 1)));
    canvas.dispatchEvent(new PointerEvent("pointermove", at(260, 340, 1)));
    canvas.dispatchEvent(new PointerEvent("pointerup", at(260, 340, 0)));
    expect(drawing.shapes[0]?.d).toBe("M260 340l140 -40l0 100");
    drawing.undo();
    expect(drawing.shapes[0]?.d).toBe("M300 300L400 300L400 400");
  });

  it.each(["mouse", "touch"] as const)("open the field of a text: %s", async (who) => {
    const mounted = await mount(390, 780);
    const { drawing, inBar } = mounted;
    drawing.update([WORDS]);
    drawing.select(["t"]);
    const edit = inBar("Edit text");
    expect(edit.ariaPressed).toBeNull();
    await press(edit, who);
    expect(document.activeElement).toBe(field(mounted));
    await userEvent.type(field(mounted)!, " you");
    await press(edit, who);
    expect(drawing.shapes[0]?.text?.value).toBe("Hello you");
    expect(document.activeElement).toBe(field(mounted));
    expect(field(mounted)?.value).toBe("Hello you");
    pressKey(field(mounted)!, "Escape");
    expect(field(mounted)).toBeNull();
    expect(document.activeElement).toBe(edit);
    drawing.undo();
    expect(drawing.shapes[0]?.text?.value).toBe("Hello");
  });

  it("stay under the pointer while the press keeps what was typed", async () => {
    const mounted = await mount(1280, 800);
    const { drawing, inBar } = mounted;
    drawing.update([{ ...WORDS, transform: [1, 0, 0, 1, 500, 300] }]);
    drawing.select(["t"]);
    const edit = inBar("Edit text");
    await userEvent.click(edit);
    // Much wider, so that the bar goes far from under the pointer when it is placed again
    await userEvent.type(field(mounted)!, " and many more words");
    const typedAt = edit.getBoundingClientRect().x;
    await userEvent.click(edit);
    expect(document.activeElement).toBe(field(mounted));
    await eventually(() => expect(edit.getBoundingClientRect().x).not.toBe(typedAt));
  });

  it("give the focus to the canvas when the text was emptied and is gone", async () => {
    const mounted = await mount(390, 780);
    const { drawing, canvas, inBar } = mounted;
    drawing.update([WORDS]);
    drawing.select(["t"]);
    inBar("Edit text").click();
    field(mounted)!.value = "";
    inBar("Edit text").click();
    expect(drawing.shapes).toEqual([]);
    expect(document.activeElement).toBe(canvas);
  });

  it("are there for one shape that has them, with the select tool", async () => {
    const mounted = await mount(1280, 800);
    const { app, drawing } = mounted;
    drawing.update([
      WORDS,
      { id: "a", d: ELLIPSE, style: FILLED },
      { id: "b", d: SQUARE, style: LINE },
      { id: "i", d: SQUARE, image: { src: PIXEL, width: 60, height: 60 } },
    ]);
    const both = (ids: string[]) => {
      drawing.select(ids);
      return shown(mounted).filter((name) => name === "Points" || name === "Edit text");
    };
    expect(both(["a"])).toEqual(["Points"]);
    expect(shown(mounted).slice(0, 2)).toEqual(["Color", "Points"]);
    expect(both(["t"])).toEqual(["Edit text"]);
    expect(shown(mounted).slice(0, 3)).toEqual(["Color", "Edit text", "Size"]);
    expect(both(["i"])).toEqual([]);
    expect(both(["a", "b"])).toEqual([]);
    expect(both([drawing.group(["a", "b"]) as string])).toEqual([]);
    app.destroy();
    const apart = await mount(1280, 800, { tools: ["pen", "move", "edit"], tool: "move" });
    apart.drawing.update([{ id: "a", d: ELLIPSE, style: FILLED }]);
    for (const tool of ["move", "edit"]) {
      apart.app.tool = tool;
      apart.drawing.select(["a"]);
      expect(apart.bar.hidden).toBe(false);
      expect(shown(apart)).not.toContain("Points");
    }
  });

  it.each(["en", "ja"] as const)("fit a phone 320px wide: %s", async (lang) => {
    const mounted = await mount(320, 640, { lang });
    const { root, drawing, bar } = mounted;
    root.style.setProperty("--p2d-target", "44px");
    drawing.update([WORDS, { id: "a", d: ELLIPSE, style: FILLED }]);
    // A text has seven buttons: seven of 44px do not fit in one row
    for (const [id, rows] of [
      ["a", 1],
      ["t", 2],
    ] as const) {
      drawing.select([id]);
      const boxes = [...bar.querySelectorAll("button")]
        .filter((b) => !b.hidden)
        .map((b) => b.getBoundingClientRect());
      expect(new Set(boxes.map(({ top }) => top)).size).toBe(rows);
      expect(Math.min(...boxes.flatMap(({ width, height }) => [width, height]))).toBeGreaterThan(
        43.9,
      );
      expectClearBar(mounted);
    }
    drawing.select(["a"]);
    bar.querySelector<HTMLButtonElement>("[aria-pressed]")!.click();
    expect(await axeViolations(root)).toEqual([]);
  });
});

describe("Opacity, dashes and more", () => {
  const more = ({ panel }: Mounted) => panel.querySelector<HTMLButtonElement>(".p2d-more-styles");
  const open = async (width: number, height: number, options?: DrawingAppOptions) => {
    const mounted = await mount(width, height, options);
    mounted.drawing.update([{ id: "a", d: "M100 200H160V260H100Z", style: FILLED }]);
    expect(more(mounted)).toBeNull();
    mounted.drawing.select(["a"]);
    return mounted;
  };

  it.each([
    ["the settings sheet of a phone", 390, 780, ".p2d-inspector input"],
    ["the list on a wide screen", 1280, 800, ".p2d-inspector"],
  ] as const)(
    "opens %s at the details, and Escape goes back",
    async (_, width, height, focused) => {
      const mounted = await open(width, height);
      const { root, side, inBar, panel } = mounted;
      inBar("Color").click();
      await eventually(() => expect(panel.matches(":popover-open")).toBe(true));
      more(mounted)!.click();
      expect(panel.matches(":popover-open")).toBe(false);
      expect(side().checkVisibility()).toBe(true);
      const details = root.querySelector<HTMLElement>(focused) as HTMLElement;
      expect(document.activeElement).toBe(details);
      pressKey(details, "Escape");
      expect(side().checkVisibility()).toBe(false);
      expect(mounted.drawing.selection.ids).toEqual(["a"]);
      expect(document.activeElement).toBe(inBar("Color"));
    },
  );

  it.each([{ layers: false }, { inspector: false }] as const)(
    "is not there with %o",
    async (options) => {
      expect(more(await open(1280, 800, options))).toBeNull();
    },
  );
});

it("axe-core finds no violation in the panel of the bar", async () => {
  const { root, drawing, inBar, panel } = await mount(390, 780);
  drawing.update([{ id: "a", d: "M100 200H160V260H100Z", style: FILLED }]);
  drawing.select(["a"]);
  inBar("Color").click();
  await eventually(() => expect(panel.matches(":popover-open")).toBe(true));
  expect(await axeViolations(root)).toEqual([]);
});
