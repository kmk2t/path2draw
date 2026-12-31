import { readFileSync } from "node:fs";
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
  const a = '# A\n\n[c](c.md), [b](b.md#nothing), <img src="no.png"> <source srcset="no.svg">\n';
  expect(checkLinks({ texts: texts(a), files })).toEqual([
    "docs/a.md: c.md does not exist",
    "docs/a.md: no heading for b.md#nothing",
    "docs/a.md: no.png does not exist",
    "docs/a.md: no.svg does not exist",
  ]);
});

it("does not read links in code", () => {
  const a = "# A\n\n```md\n[c](c.md)\n```\n\n`[d](d.md)`\n";
  expect(checkLinks({ texts: texts(a), files })).toEqual([]);
});

it("the page of createRoom says that a room trusts its members, and what the relay has to check", () => {
  const page = readFileSync(
    new URL("../packages/path2draw/docs/reference/path2draw-room.md", import.meta.url),
    "utf8",
  );
  expect(page).toContain("Trust: a room trusts everyone in it");
  const trust = page.slice(page.indexOf("Trust: "));
  for (const said of [
    "change or remove any shape",
    "say that it has every shape selected",
    'send a `"leave"` with the id of someone else',
    "Tie one `member.id` to each connection",
    "Limit the size of a message",
    "how many members a room takes",
  ]) {
    expect(trust).toContain(said);
  }
});
