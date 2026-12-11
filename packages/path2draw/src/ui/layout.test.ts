/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LAYOUT_NAMES } from "./layout.ts";

const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");

describe("the layouts", () => {
  it("each have their CSS under [data-p2d-layout=<name>], and the CSS has no other layout", () => {
    const inCss = new Set([...css.matchAll(/\[data-p2d-layout="([^"]+)"\]/g)].map((m) => m[1]));
    expect([...inCss].sort()).toEqual([...LAYOUT_NAMES].sort());
  });

  it("place the boxes only in their own CSS: no rule of a box of the app is outside a layout", () => {
    const outside = css
      .split("\n")
      .filter((line) => /^\s*\.p2d-app-(frame|top|controls|tools|paint|side)\b/.test(line));
    expect(outside).toEqual([]);
  });
});
