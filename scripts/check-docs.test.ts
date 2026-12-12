import { expect, it } from "vitest";
// @ts-expect-error the script has no types
import { checkLinks } from "./check-docs.mjs";

const files = ["README.md", "docs/a.md", "docs/b.md", "demo/examples/pen/index.html"];
const texts = (a: string) => ({
  "README.md": "# Top\n\nSee [a](docs/a.md).\n",
  "docs/a.md": a,
  "docs/b.md": "# B\n\n## A part\n",
});

it("passes links to files, folders and headings that exist", () => {
  const a =
    "# A\n\n[b](b.md#a-part), [up](../README.md#top), [here](#a), [pen](../demo/examples/pen/), [site](https://example.com/x)\n";
  expect(checkLinks({ texts: texts(a), files })).toEqual([]);
});

it("fails on a missing file and on a missing heading", () => {
  const a = '# A\n\n[c](c.md), [b](b.md#nothing), <img src="no.png">\n';
  expect(checkLinks({ texts: texts(a), files })).toEqual([
    "docs/a.md: c.md does not exist",
    "docs/a.md: no heading for b.md#nothing",
    "docs/a.md: no.png does not exist",
  ]);
});

it("does not read links in code", () => {
  const a = "# A\n\n```md\n[c](c.md)\n```\n\n`[d](d.md)`\n";
  expect(checkLinks({ texts: texts(a), files })).toEqual([]);
});
