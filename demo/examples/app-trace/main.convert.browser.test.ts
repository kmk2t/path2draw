import type { DrawingChange, ShapeDraft } from "path2draw";
import { createRoom, type RoomMessage } from "path2draw/room";
import { mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { frame, frames } from "../../testing/app-main-mount.ts";
import {
  convertApp,
  imageData,
  RED,
  rgb,
  STRIPES,
  stripes,
  stripesTracer,
  tracer,
} from "../../testing/convert-mount.ts";
import { fileOf, solid } from "../../testing/pictures.ts";
import { until } from "../../testing/wait.ts";

const LINE: ShapeDraft & { id: string } = {
  id: "line",
  d: "M20 20L120 60",
  style: { strokeStyle: "#1f2328", lineWidth: 6 },
};
const [BLUE, GREEN] = STRIPES.map(rgb) as [string, string];
const AT_FIRST = 6;
const WHITE = "255,255,255";

const transferOf = (file: File) => {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  return transfer;
};

function bring(how: "button" | "paste" | "drop", root: HTMLElement, file: File) {
  const transfer = transferOf(file);
  if (how === "button") {
    const input = root.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const init = { bubbles: true, cancelable: true };
  const event =
    how === "paste"
      ? new ClipboardEvent("paste", { ...init, clipboardData: transfer })
      : new DragEvent("drop", { ...init, dataTransfer: transfer });
  if (event instanceof ClipboardEvent && event.clipboardData?.files.length !== 1) {
    Object.defineProperty(event, "clipboardData", { value: transfer });
  }
  root.dispatchEvent(event);
}

describe("the button in the bar of the selected shapes", () => {
  it("is there for images, first in the bar, and works for one alone", async () => {
    const { drawing, bar, barButton } = await convertApp({ insertImage: false });
    expect(barButton()?.checkVisibility()).toBe(true);
    expect(barButton()?.textContent).toBe("To shapes");
    const first = [...bar.querySelectorAll("button")].find((b) => b.checkVisibility());
    expect(first?.getAttribute("aria-label")).toBe("Convert to shapes");

    drawing.update([imageData("other"), LINE]);
    for (const [ids, shows] of [
      [["picture", "other"], true],
      [["picture", "line"], false],
      [["line"], false],
      [["other"], true],
    ] as const) {
      drawing.select(ids);
      expect(barButton()?.checkVisibility(), ids.join()).toBe(shows);
      if (shows) expect(barButton()?.disabled, ids.join()).toBe(ids.length > 1);
    }
  });

  it("is not there with trace: false", async () => {
    const { barButton, panel } = await convertApp({ trace: false });
    expect(barButton()).toBeNull();
    expect(panel).toBeNull();
  });

  it("does not take something that is not a boolean or a function", () => {
    const container = frame(400, 300);
    expect(() => mountDrawingApp(container, { trace: "yes" as never })).toThrow(
      new TypeError("mountDrawingApp: trace must be a boolean or a function"),
    );
    expect(container.childElementCount).toBe(0);
  });

  it.each(["button", "paste", "drop"] as const)(
    "shows once a picture came in (%s), which is placed as an image without a question",
    async (how) => {
      const { drawing, root, barButton, isOpen } = await convertApp();
      drawing.remove(["picture"]);
      bring(how, root, await fileOf(solid(RED, 120, 60)));
      await until(() => drawing.shapes[0]?.image !== undefined);
      expect(drawing.selection.ids).toEqual([drawing.shapes[0]?.id]);
      expect(barButton()?.checkVisibility()).toBe(true);
      expect(isOpen()).toBe(false);
    },
  );
});

describe("converting", () => {
  it.each(["mouse", "touch"])(
    "puts one group where the image was, in two presses (%s)",
    async (who) => {
      const { drawing, root, bar, open, convert, isOpen, barButton, tap, toggle } =
        await convertApp();
      const before = drawing.toJSON();
      drawing.select([]);
      tap(400, 200, who);
      expect(drawing.selection.ids).toEqual(["picture"]);
      const from = drawing.selection.bounds;
      await open();
      convert.click();
      expect(isOpen()).toBe(false);
      expect(drawing.shapes).toHaveLength(AT_FIRST);
      expect(drawing.selection.ids).toEqual(drawing.shapes.map((shape) => shape.id));
      expect(drawing.selection.bounds).toMatchObject({ left: from?.left, top: from?.top });
      expect(new Set(drawing.shapes.map((shape) => shape.groups?.join())).size).toBe(1);
      expect(bar.checkVisibility()).toBe(true);
      expect(bar.querySelector('button[aria-label="Ungroup"]')?.checkVisibility(), "Ungroup").toBe(
        true,
      );
      expect(barButton()?.checkVisibility()).toBe(false);
      toggle().click();
      await until(() => root.querySelectorAll(".p2d-layer-row").length > 0);
      expect(root.querySelectorAll(".p2d-layer-row")).toHaveLength(1);
      drawing.undo();
      expect(drawing.toJSON()).toEqual(before);
    },
  );

  it("shows the shapes as they will be, for each setting", async () => {
    const { drawing, open, colors, detail, slide, isReady, colorAt, status, convert, isOpen } =
      await convertApp();
    await open();
    expect([colors.value, colors.min, colors.max]).toEqual(["6", "2", "16"]);
    expect([detail.value, detail.min, detail.max, detail.step]).toEqual(["50", "0", "100", "10"]);
    expect(status()).toBe("Shapes: 6");
    slide(colors, 2);
    await until(isReady);
    await frames();
    expect(status()).toBe("Shapes: 2");
    const POINTS = [
      [330, 180],
      [380, 180],
      [430, 180],
      [480, 180],
      [333, 238],
      [483, 238],
    ] as const;
    const look = () => POINTS.map(([x, y]) => colorAt(x, y));
    expect(look()).toEqual([BLUE, BLUE, GREEN, GREEN, WHITE, WHITE]);

    slide(colors, 4);
    expect(isReady()).toBe(false);
    await until(isReady);
    await frames();
    expect(status()).toBe("Shapes: 4");
    expect(look().slice(0, 4)).toEqual(STRIPES.map(rgb));

    slide(detail, 100);
    await until(isReady);
    await frames();
    const preview = look();
    expect(preview[4]).toBe(BLUE);
    convert.click();
    await until(() => !isOpen());
    await frames();
    expect(look()).toEqual(preview);
    expect(drawing.shapes).toHaveLength(4);
  });

  it("changes nothing while the panel is open, and takes no other work", async () => {
    const { app, drawing, canvas, root, open, tap, press, colors } = await convertApp();
    drawing.update([LINE]);
    drawing.select(["picture"]);
    const before = JSON.stringify(drawing);
    const written: DrawingChange[] = [];
    drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) written.push(change);
    });
    await open();
    tap(70, 40, "mouse");
    tap(600, 400, "touch");
    for (const target of [colors, root]) {
      target.focus();
      for (const init of [
        { key: "z", ctrlKey: true },
        { key: "a", ctrlKey: true },
        { key: "d", ctrlKey: true },
        { key: "Delete" },
        { key: "p" },
        { key: "]" },
      ]) {
        press(init);
      }
    }
    press({ key: "ArrowLeft" }, root);
    const file = await fileOf(solid(RED));
    bring("paste", root, file);
    bring("drop", root, file);
    await frames();
    expect(JSON.stringify(drawing)).toBe(before);
    expect(written).toEqual([]);
    expect(drawing.selection.ids).toEqual(["picture"]);
    for (const part of root.querySelectorAll(".p2d-app-top, .p2d-app-side")) {
      expect(part.hasAttribute("inert")).toBe(true);
    }

    const { zoom } = drawing.view;
    press({ key: "+" });
    expect(drawing.view.zoom).toBeGreaterThan(zoom);
    press({ key: "0" });
    expect(drawing.view.zoom).toBe(1);
    canvas.dispatchEvent(
      new WheelEvent("wheel", { deltaY: -200, ctrlKey: true, bubbles: true, cancelable: true }),
    );
    expect(drawing.view.zoom).toBeGreaterThan(1);
    expect(app.tool).toBe("select");
  });
});

describe("stopping", () => {
  it.each(["Cancel", "Escape"])("with %s leaves the drawing as it was", async (how) => {
    const { app, drawing, canvas, open, cancel, press, isOpen, colorAt, tap, root } =
      await convertApp();
    const before = JSON.stringify(drawing);
    const { tool } = drawing;
    await open();
    expect(colorAt(330, 180)).toBe(BLUE);
    if (how === "Cancel") cancel.click();
    else {
      tap(600, 400, "mouse");
      press({ key: "Escape" }, root);
    }
    expect(isOpen()).toBe(false);
    for (let i = 0; i < 4; i++) {
      await new Promise(requestAnimationFrame);
      if (i > 0) expect(colorAt(330, 180), `frame ${i}`).toBe(rgb(RED));
    }
    expect(JSON.stringify(drawing)).toBe(before);
    expect(drawing.selection.ids).toEqual(["picture"]);
    expect([app.tool, drawing.tool === tool]).toEqual(["select", true]);
    expect(root.querySelector("[inert]")).toBeNull();
    drawing.undo();
    expect(drawing.shapes).toEqual([]);
    expect(canvas.isConnected).toBe(true);
  });

  it("says what is wrong and shows the image, for a picture of background and for one that fails", async () => {
    const { trace } = tracer(({ colors, detail }) => {
      if (colors === 3) return [];
      if (colors === 4) throw new Error("no");
      if (colors === 5) return [{ d: "not a path" }];
      return stripes(2, detail ?? 0);
    });
    const { drawing, open, colors, slide, status, isReady, colorAt, convert, isOpen, press } =
      await convertApp({ trace });
    await open();
    for (const [value, text] of [
      [3, "Only a background was found, so there is nothing to convert"],
      [4, "This image could not be read"],
      [5, "This image could not be read"],
    ] as const) {
      slide(colors, value);
      await until(() => status() === text);
      await frames();
      expect(colorAt(330, 180)).toBe(rgb(RED));
      expect(isReady()).toBe(false);
      expect(convert.disabled).toBe(false);
      convert.click();
      press({ key: "Enter" }, colors);
      expect(isOpen()).toBe(true);
      slide(colors, 2);
      await until(isReady);
    }
    expect(drawing.shapes).toHaveLength(1);
  });

  it("stops the trace it no longer needs, and does not use what that gives later", async () => {
    const waiting: ((shapes: ShapeDraft[]) => void)[] = [];
    const { trace, calls } = tracer(() => new Promise((resolve) => waiting.push(resolve)));
    const { app, drawing, barButton, colors, slide, status, isReady, cancel, isOpen, colorAt } =
      await convertApp({ trace });
    barButton()?.click();
    await until(() => calls.length === 1);
    await until(() => status() === "Converting…");
    slide(colors, 3);
    expect(calls[0]?.signal?.aborted).toBe(true);
    slide(colors, 4);
    await until(() => calls.length === 2);
    expect(calls[1]).toMatchObject({ colors: 4, detail: 0.5 });
    waiting[0]?.(stripes(2, 0.5));
    await frames();
    expect(isReady()).toBe(false);
    expect(colorAt(330, 180)).toBe(rgb(RED));
    waiting[1]?.(stripes(4, 0.5));
    await until(isReady);

    slide(colors, 5);
    await until(() => calls.length === 3);
    cancel.click();
    expect(calls[2]?.signal?.aborted).toBe(true);
    waiting[2]?.(stripes(5, 0.5));
    await frames();
    expect(colorAt(330, 180)).toBe(rgb(RED));
    expect(isOpen()).toBe(false);
    expect(drawing.shapes).toHaveLength(1);

    barButton()?.click();
    await until(() => calls.length === 4);
    expect(calls[3]).toMatchObject({ colors: AT_FIRST, detail: 0.5 });
    app.destroy();
    expect(calls[3]?.signal?.aborted).toBe(true);
    waiting[3]?.(stripes(2, 0.5));
    await frames();
  });
});

describe("what happens to the image while the panel is open", () => {
  const closes = {
    "is removed": ({ drawing }) => drawing.remove(["picture"]),
    "is hidden": ({ drawing }) => drawing.update([{ id: "picture", hidden: true }]),
    "is locked": ({ drawing }) => drawing.update([{ id: "picture", locked: true }]),
    "is no longer selected": ({ drawing }) => drawing.select([]),
    "is in an app that is disabled": ({ app }) => {
      app.disabled = true;
    },
    "is in an app with another tool": ({ app }) => {
      app.tool = "pen";
    },
  } satisfies Record<string, (at: Awaited<ReturnType<typeof convertApp>>) => void>;

  it.each(Object.entries(closes))("closes the panel when it %s", async (_, act) => {
    const mounted = await convertApp();
    const { app, drawing, open, isOpen, root } = mounted;
    await open();
    act(mounted);
    expect(isOpen()).toBe(false);
    expect(drawing.shapes.every((shape) => shape.image !== undefined)).toBe(true);
    app.disabled = false;
    expect(drawing.tool).not.toBeNull();
    await frames();
    expect(root.querySelector("[inert]")).toBeNull();
  });

  it("follows it to where it is moved, and traces a new picture", async () => {
    const { trace, calls } = stripesTracer();
    const { drawing, open, colorAt, isOpen, isReady } = await convertApp({ trace });
    await open();
    drawing.update([{ id: "picture", transformBy: new DOMMatrix().translate(0, 120) }]);
    await frames();
    expect([colorAt(330, 180), colorAt(330, 300)]).toEqual([WHITE, BLUE]);
    expect(calls).toHaveLength(1);
    const { image } = imageData("other");
    const src = solid("#000000").toDataURL("image/png");
    drawing.update([{ id: "picture", image: { ...image!, src } }]);
    expect(isReady()).toBe(false);
    await until(isReady);
    expect(calls).toHaveLength(2);
    expect(isOpen()).toBe(true);
  });

  function roomFor(drawing: Parameters<typeof createRoom>[0]) {
    const sent: RoomMessage[] = [];
    const room = createRoom(drawing, { id: "me", send: (message) => sent.push(message) });
    const edits = () =>
      sent.flatMap((message) => (message.type === "edit" ? [message.shapes] : []));
    return { room, sent, edits };
  }

  it("closes the panel when someone else in a room removes it, and follows when they move it", async () => {
    const { drawing, open, isOpen, colorAt } = await convertApp();
    const { room } = roomFor(drawing);
    await open();
    const moved = imageData("picture", { transform: [1, 0, 0, 1, 300, 270] });
    room.receive({ type: "edit", shapes: { picture: moved } });
    await frames();
    expect(colorAt(330, 300)).toBe(BLUE);
    room.receive({ type: "edit", shapes: { picture: null } });
    expect(isOpen()).toBe(false);
    expect(drawing.shapes).toEqual([]);
  });

  it("is in what the others in a room get until it is converted", async () => {
    const { drawing, open, convert } = await convertApp();
    const { sent, edits } = roomFor(drawing);
    await open();
    expect(edits()).toEqual([]);
    expect(JSON.stringify(sent)).not.toContain("stripes");
    convert.click();
    await until(() => edits().length > 0);
    const got = Object.assign({}, ...edits());
    expect(got.picture).toBeNull();
    expect(Object.keys(got)).toHaveLength(1 + AT_FIRST);
  });
});
// 時間を測るための一時的な行
