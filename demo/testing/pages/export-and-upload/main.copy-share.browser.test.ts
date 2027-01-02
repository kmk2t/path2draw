import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, mountApp, saveSvgButton } from "../../app-pages.ts";
import { stubEncoder } from "../../encoder.ts";
import "../../page.ts";
import { axeViolations, later } from "../../ui.ts";
import { eventually } from "../../wait.ts";

const ALL = ["Copy image", "Share…", "Save as PNG image", "Save as SVG (sharp at any size)"];
const WITHOUT_COPY = ALL.slice(1);
const WITHOUT_SHARE = ALL.filter((name) => name !== "Share…");

function replace(target: object, key: string, value: unknown): void {
  const own = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
  later(() => {
    if (own) Object.defineProperty(target, key, own);
    else Reflect.deleteProperty(target, key);
  });
}

class FakeClipboardItem {
  readonly data: Record<string, Promise<Blob>>;
  constructor(data: Record<string, Promise<Blob>>) {
    this.data = data;
  }
}

function browserThatCan() {
  const write = vi.fn(async ([item]: FakeClipboardItem[]) => {
    await item?.data["image/png"];
  });
  const share = vi.fn(async (_: { files: File[] }) => {});
  const canShare = vi.fn((_: { files: File[] }) => true);
  replace(window, "ClipboardItem", FakeClipboardItem);
  replace(navigator, "clipboard", { write });
  replace(navigator, "share", share);
  replace(navigator, "canShare", canShare);
  return { write, share, canShare };
}

function setup(options: DrawingAppOptions = {}) {
  const mounted = mountApp(options);
  drawLine(mounted.canvas);
  const part = mounted.container.querySelector<HTMLElement>(".p2d-export") as HTMLElement;
  const trigger = () => part.querySelector<HTMLButtonElement>(":scope > button")!;
  const items = () => [...part.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const names = () => items().map((item) => item.textContent);
  const item = (name: string) => items().find((each) => each.textContent === name)!;
  const pick = async (name: string) => {
    await userEvent.click(trigger());
    await userEvent.click(item(name));
    if (name.includes("SVG")) await userEvent.click(saveSvgButton(part));
  };
  const notice = () => mounted.container.querySelector(".p2d-notice")?.textContent;
  return { ...mounted, part, trigger, items, names, item, pick, notice };
}

const silenceErrors = () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  later(() => spy.mockRestore());
};

describe("what the Save menu has", () => {
  it("copies, shares and saves by default, in this order", () => {
    const { canShare } = browserThatCan();
    expect(setup().names()).toEqual(ALL);
    const [file] = canShare.mock.calls[0]?.[0].files ?? [];
    expect([file?.name, file?.type]).toEqual(["drawing.png", "image/png"]);
  });

  it("leaves out Share where the browser shares no files", () => {
    const { canShare } = browserThatCan();
    canShare.mockReturnValue(false);
    expect(setup().names()).toEqual(WITHOUT_SHARE);
    replace(navigator, "canShare", undefined);
    expect(setup().names()).toEqual(WITHOUT_SHARE);
  });

  it("leaves out Copy where the browser copies no images", () => {
    browserThatCan();
    replace(window, "ClipboardItem", undefined);
    expect(setup().names()).toEqual(WITHOUT_COPY);
    replace(window, "ClipboardItem", FakeClipboardItem);
    replace(navigator, "clipboard", undefined);
    expect(setup().names()).toEqual(WITHOUT_COPY);
  });

  it("is what `export` says, and one output is a button of its own", async () => {
    const { write } = browserThatCan();
    stubEncoder();
    expect(setup({ export: ["png", "svg"] }).names()).toEqual(ALL.slice(2));
    expect(setup({ export: ["svg", "copy"] }).names()).toEqual([ALL[3], ALL[0]]);
    const { part, trigger, notice } = setup({ export: ["copy"] });
    expect(part.querySelectorAll("button")).toHaveLength(1);
    expect(part.querySelector('[role="menu"]')).toBeNull();
    expect(trigger().getAttribute("aria-label")).toBe("Copy image");
    expect(trigger().hasAttribute("aria-haspopup")).toBe(false);
    expect(await axeViolations(part)).toEqual([]);
    await userEvent.click(trigger());
    await eventually(() => expect(notice()).toBe("Copied"));
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("is one button or nothing when that is all the browser can do", () => {
    browserThatCan();
    replace(navigator, "canShare", undefined);
    const { part, trigger } = setup({ export: ["share", "svg"] });
    expect(part.querySelector('[role="menu"]')).toBeNull();
    expect(trigger().textContent).toBe("SVG");
    expect(setup({ export: ["share"] }).part).toBeNull();
  });
});

describe("Copy image", () => {
  it("puts the same PNG as Save on the clipboard in the press itself, and says so", async () => {
    const { write } = browserThatCan();
    const onExport = vi.fn();
    const { app, trigger, item, pick, notice } = setup({ onExport, width: 400, height: 300 });
    const encoded = stubEncoder();
    await userEvent.click(trigger());
    item("Copy image").click();
    expect(write).toHaveBeenCalledTimes(1);
    const [copied] = write.mock.calls[0]?.[0] ?? [];
    expect(Object.keys(copied?.data ?? {})).toEqual(["image/png"]);
    await eventually(() => expect(notice()).toBe("Copied"));
    const blob = await copied?.data["image/png"];
    const { raster } = encoded.find((each) => each.blob === blob)!;
    expect([raster.width, raster.height]).toEqual([app.drawing.width * 2, app.drawing.height * 2]);
    expect(document.activeElement).toBe(trigger());
    expect(onExport).not.toHaveBeenCalled();
    await pick("Save as PNG image");
    await eventually(() => expect(onExport).toHaveBeenCalledTimes(1));
    await pick("Save as SVG (sharp at any size)");
    await eventually(() => expect(onExport).toHaveBeenCalledTimes(2));
    expect(onExport.mock.calls.map(([file]) => file.fileName)).toEqual([
      "drawing.png",
      "drawing.svg",
    ]);
  });

  it("says that it could not, and can be pressed again", async () => {
    silenceErrors();
    const { write } = browserThatCan();
    stubEncoder();
    write.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    const { trigger, pick, notice } = setup();
    await pick("Copy image");
    await eventually(() => expect(notice()).toBe("Could not copy"));
    expect(trigger().disabled).toBe(false);
    await pick("Copy image");
    await eventually(() => expect(notice()).toBe("Copied"));
  });
});

describe("Share…", () => {
  it("opens the share sheet with the PNG made while the menu was open", async () => {
    const { share } = browserThatCan();
    const onExport = vi.fn();
    const { trigger, item, notice } = setup({ onExport, fileName: "my-art" });
    const encoded = stubEncoder();
    await userEvent.click(trigger());
    await eventually(() => expect(encoded).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve));
    item("Share…").click();
    expect(share).toHaveBeenCalledTimes(1);
    expect(encoded).toHaveLength(1);
    const { files } = share.mock.calls[0]?.[0] ?? { files: [] };
    expect(files.map(({ name, type }) => [name, type])).toEqual([["my-art.png", "image/png"]]);
    await eventually(() => expect(trigger().disabled).toBe(false));
    expect(notice()).toBe("");
    expect(onExport).not.toHaveBeenCalled();
  });

  it("shares the drawing as it is now when it changed while the menu was open", async () => {
    const { share } = browserThatCan();
    const { app, trigger, item } = setup();
    const encoded = stubEncoder();
    await userEvent.click(trigger());
    await eventually(() => expect(encoded).toHaveLength(1));
    app.drawing.update([{ id: "new", d: "M0 0H50V50H0Z", style: { fillStyle: "#f00" } }]);
    item("Share…").click();
    await eventually(() => expect(share).toHaveBeenCalledTimes(1));
    expect(encoded).toHaveLength(2);
  });

  it("says nothing when the share sheet is closed, and tells another failure", async () => {
    silenceErrors();
    const { share } = browserThatCan();
    stubEncoder();
    share.mockRejectedValueOnce(new DOMException("closed", "AbortError"));
    const { trigger, pick, notice } = setup();
    await pick("Share…");
    await eventually(() => expect(share).toHaveBeenCalledTimes(1));
    await eventually(() => expect(trigger().disabled).toBe(false));
    expect(notice()).toBe("");
    share.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    await pick("Share…");
    await eventually(() => expect(notice()).toBe("Could not share"));
  });
});

it("moves through the four items with the keys, and Escape closes the menu", async () => {
  browserThatCan();
  stubEncoder();
  const { trigger, item } = setup();
  const [first, second, third, last] = ALL.map(item);
  trigger().focus();
  await userEvent.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(first);
  for (const next of [second, third, last, first]) {
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(next);
  }
  await userEvent.keyboard("{ArrowUp}");
  expect(document.activeElement).toBe(last);
  await userEvent.keyboard("{Home}");
  expect(document.activeElement).toBe(first);
  await userEvent.keyboard("{End}");
  expect(document.activeElement).toBe(last);
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(trigger());
  expect(trigger().getAttribute("aria-expanded")).toBe("false");
});

it("moves to the next item that starts with the letter, and picks no tool behind the menu", async () => {
  browserThatCan();
  stubEncoder();
  const { app, trigger, item } = setup({ tool: "rect" });
  const [copy, share, png, svg] = ALL.map(item);
  trigger().focus();
  await userEvent.keyboard("{ArrowDown}");
  for (const next of [share, png, svg, share]) {
    await userEvent.keyboard("s");
    expect(document.activeElement).toBe(next);
  }
  await userEvent.keyboard("C");
  expect(document.activeElement).toBe(copy);
  await userEvent.keyboard("p");
  expect(document.activeElement).toBe(copy);
  expect(app.tool).toBe("rect");
});

it.each(["light", "dark"] as const)(
  "axe-core finds no violation in the open menu, in Japanese, %s",
  async (theme) => {
    browserThatCan();
    stubEncoder();
    const { part, trigger, names } = setup({ theme, lang: "ja" });
    expect(names()).toEqual([
      "画像をコピー",
      "共有…",
      "PNG 画像で保存",
      "SVG で保存（拡大してもきれい）",
    ]);
    await userEvent.click(trigger());
    expect(await axeViolations(part)).toEqual([]);
  },
);
