import { describe, expect, it } from "vitest";
import { drawLine, setup } from "../../testing/app-main-mount.ts";
import { decoded, fileOf, solid, until } from "../../testing/pictures.ts";
import { axeViolations } from "../../testing/ui.ts";

const picture = (color = "#e03131", width = 120, height = 60) =>
  fileOf(solid(color, width, height), "image/png", "photo.png");

const transferOf = (...files: File[]) => {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  return transfer;
};

const paste = (target: EventTarget, ...files: File[]) => {
  const clipboardData = transferOf(...files);
  const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData });
  if (event.clipboardData?.files.length !== files.length) {
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
  }
  target.dispatchEvent(event);
  return event;
};

const dropOn = (target: EventTarget, ...files: File[]) => {
  const dataTransfer = transferOf(...files);
  const over = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer });
  target.dispatchEvent(over);
  const drop = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer });
  target.dispatchEvent(drop);
  return { over, drop };
};

const pick = (root: HTMLElement, ...files: File[]) => {
  const input = root.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("no file input");
  input.files = transferOf(...files).files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("the app takes a picture", () => {
  it("shows an Insert image button left of Download, and a file input for pictures", () => {
    const { root, button } = setup();
    const insert = button("Insert image") as HTMLButtonElement;
    const download = button("Download") as HTMLButtonElement;
    expect(insert).not.toBeNull();
    expect(insert.type).toBe("button");
    expect(
      insert.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const input = root.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input?.accept).toBe("image/*");
    expect(input?.hidden).toBe(true);
  });

  it("names the button in Japanese with lang: ja", () => {
    const { button } = setup({ lang: "ja" });
    expect(button("画像を挿入")).not.toBeNull();
  });

  it("opens the file picker when the button is pressed", () => {
    const { root, button } = setup();
    const input = root.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    let opened = 0;
    input.click = () => {
      opened++;
    };
    (button("Insert image") as HTMLButtonElement).click();
    expect(opened).toBe(1);
  });

  it("puts a chosen file in as one shape, selects it, and Undo takes it away in one step", async () => {
    const { app, root } = setup();
    pick(root, await picture());
    await until(() => app.drawing.shapes.length > 0);
    const [shape] = app.drawing.shapes;
    expect(app.drawing.shapes).toHaveLength(1);
    expect(shape?.image?.src).toMatch(/^data:image\//);
    expect(app.drawing.selection.ids).toEqual([shape?.id]);
    const size = await decoded(shape?.image?.src ?? "");
    expect([size.width, size.height]).toEqual([120, 60]);
    app.drawing.undo();
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("puts a pasted picture in, the same way", async () => {
    const { app, root } = setup();
    root.focus();
    const event = paste(root, await picture());
    expect(event.defaultPrevented).toBe(true);
    await until(() => app.drawing.shapes.length > 0);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(app.drawing.shapes[0]?.image).toBeDefined();
    expect(app.drawing.selection.ids).toEqual([app.drawing.shapes[0]?.id]);
  });

  it("puts a dropped picture in, the same way", async () => {
    const { app, root } = setup();
    const { over, drop } = dropOn(root, await picture());
    expect(over.defaultPrevented).toBe(true);
    expect(drop.defaultPrevented).toBe(true);
    await until(() => app.drawing.shapes.length > 0);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(app.drawing.selection.ids).toEqual([app.drawing.shapes[0]?.id]);
  });

  it("puts every picture of a drop in, each one a step of Undo", async () => {
    const { app, root } = setup();
    dropOn(root, await picture("#e03131"), await picture("#1971c2"));
    await until(() => app.drawing.shapes.length === 2);
    expect(app.drawing.shapes).toHaveLength(2);
    app.drawing.undo();
    expect(app.drawing.shapes).toHaveLength(1);
  });

  it("leaves a paste that holds no picture alone, and adds nothing for a dropped file that is not one", async () => {
    const { app, root } = setup();
    const text = new File(["hello"], "note.txt", { type: "text/plain" });
    const pasted = paste(root, text);
    const dropped = dropOn(root, text);
    expect(pasted.defaultPrevented).toBe(false);
    expect(dropped.drop.defaultPrevented).toBe(true);
    expect(root.querySelector(".p2d-notice-box")?.textContent).toBe(
      "The picture could not be added",
    );
    await settle();
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("pastes a picture while a checkbox of the details has the focus, but not into a text field", async () => {
    const { app, root } = setup();
    const box = document.createElement("input");
    box.type = "checkbox";
    root.append(box);
    const event = paste(box, await picture());
    expect(event.defaultPrevented).toBe(true);
    await until(() => app.drawing.shapes.length > 0);
    expect(app.drawing.shapes).toHaveLength(1);
  });

  it("leaves a paste into a text field to the field", async () => {
    const { app, root } = setup();
    const field = document.createElement("input");
    root.append(field);
    const event = paste(field, await picture());
    expect(event.defaultPrevented).toBe(false);
    await settle();
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("says so, and adds nothing, for a file that is a picture in name only", async () => {
    const { app, root } = setup();
    pick(root, new File(["not a picture"], "broken.png", { type: "image/png" }));
    await until(() => root.querySelector(".p2d-notice-box") !== null, 240);
    expect(root.querySelector(".p2d-notice-box")?.textContent).toBe(
      "The picture could not be added",
    );
    expect(root.querySelector(".p2d-notice")?.getAttribute("aria-live")).toBe("polite");
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("switches to a tool that selects when the pen is in use, so the picture can be moved", async () => {
    const { app, root } = setup();
    expect(app.tool).toBe("pen");
    pick(root, await picture());
    await until(() => app.drawing.shapes.length > 0);
    expect(app.tool).toBe("move");
    expect(app.drawing.selection.ids).toHaveLength(1);
  });

  it("is named Image in the list of shapes", async () => {
    const { app, root, toggle } = setup();
    pick(root, await picture());
    await until(() => app.drawing.shapes.length > 0);
    toggle().click();
    const names = [...root.querySelectorAll<HTMLElement>(".p2d-layer-row")].map((row) =>
      row.getAttribute("aria-label"),
    );
    expect(names).toEqual(["Image"]);
  });

  it("shows only the details that fit a picture (opacity, position and size), not line, fill or path data", async () => {
    const { app, root } = setup();
    pick(root, await picture());
    await until(() => app.drawing.shapes.length > 0);
    await until(() => (root.querySelector(".p2d-layers") as HTMLElement).offsetParent !== null);
    const details = root.querySelector<HTMLElement>(".p2d-layers") as HTMLElement;
    // biome-ignore lint/performance/useDomNodeTextContent: only innerText leaves out the rows that are hidden
    const text = details.innerText;
    expect(text).toContain("Opacity");
    expect(text).toContain("Position & size");
    for (const word of ["Line", "Fill", "Width", "Style details", "Path data"]) {
      expect(text, word).not.toContain(word);
    }
    expect(await axeViolations(root)).toEqual([]);
  });

  it("leaves the style of a selected picture alone when a color or a width is picked", async () => {
    const { app, root } = setup();
    pick(root, await picture());
    await until(() => app.drawing.shapes.length > 0);
    const before = JSON.stringify(app.drawing.shapes[0]);
    const swatches = root.querySelectorAll<HTMLInputElement>(".p2d-palette input[type=radio]");
    swatches[1]?.click();
    root.querySelectorAll<HTMLInputElement>(".p2d-widths input[type=radio]")[2]?.click();
    expect(JSON.stringify(app.drawing.shapes[0])).toBe(before);
  });

  it("does nothing while the app is disabled", async () => {
    const { app, root } = setup();
    app.disabled = true;
    paste(root, await picture());
    dropOn(root, await picture());
    await settle();
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("is reached by the keyboard: the button is a focusable button, the file input is not in the tab order", () => {
    const { root, button } = setup();
    const insert = button("Insert image") as HTMLButtonElement;
    expect(insert.tabIndex).toBeGreaterThanOrEqual(0);
    insert.focus();
    expect(document.activeElement).toBe(insert);
    const input = root.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    expect(input.hidden).toBe(true);
  });

  it("passes the accessibility check with the button", async () => {
    const { root } = setup();
    expect(await axeViolations(root)).toEqual([]);
  });

  it("keeps drawing a pen line after a picture", async () => {
    const { app, root, canvas } = setup();
    pick(root, await picture());
    await until(() => app.drawing.shapes.length > 0);
    app.tool = "pen";
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(2);
  });
});

describe("insertImage: false", () => {
  it("leaves out the button, and the file input", () => {
    const { root, button } = setup({ insertImage: false });
    expect(button("Insert image")).toBeNull();
    expect(root.querySelector('input[type="file"]')).toBeNull();
  });

  it("leaves a paste and a drop alone", async () => {
    const { app, root } = setup({ insertImage: false });
    const pasted = paste(root, await picture());
    const dropped = dropOn(root, await picture());
    expect(pasted.defaultPrevented).toBe(false);
    expect(dropped.drop.defaultPrevented).toBe(false);
    await settle();
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("throws a TypeError for a value that is not a boolean", () => {
    const call = () => setup({ insertImage: "yes" as unknown as boolean });
    expect(call).toThrow(TypeError);
    expect(call).toThrow(/insertImage/);
  });
});

describe("after destroy", () => {
  it("stops listening for a paste", async () => {
    const { app, root } = setup();
    const file = await picture();
    app.destroy();
    const pasted = paste(root, file);
    expect(pasted.defaultPrevented).toBe(false);
  });
});
