import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderDocs } from "./docs.ts";
import { DEMO_EXTRA, siteBar, withSiteBar } from "./site-bar.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const linksOf = (bar: string) =>
  [...bar.matchAll(/<a (?:class="[^"]*" )?href="([^"]*)"/g)].map((link) => link[1]);

describe("the bar of the site", () => {
  it("is the same on the demo as the one the script makes", () => {
    expect(read("../index.html")).toContain(
      siteBar({ toSite: "./", current: "demo", extra: DEMO_EXTRA }),
    );
  });

  it("leads to the demo, the docs, the examples and GitHub from a page of the examples", () => {
    const page = withSiteBar(read("../examples/app/index.html"), "/demo/examples/app/index.html");
    const bar = page?.slice(page.indexOf('<header class="site-bar">'), page.indexOf("</header>"));
    expect(linksOf(bar ?? "")).toEqual([
      "../../",
      "../../docs/",
      "../../examples/",
      "https://github.com/kmk2t/path2draw",
    ]);
    expect(bar).toContain('<a href="../../examples/" aria-current="page">Examples</a>');
    expect(page).toContain('<link rel="stylesheet" href="../../site-bar.css" />');
  });

  it("is on the list of the examples, one folder up", () => {
    const page = withSiteBar(read("../examples/index.html"), "/demo/examples/index.html");
    expect(page).toContain('<a class="site-name" href="../">');
  });

  it("is not put on a page that only sends an old address on, nor on the demo", () => {
    expect(
      withSiteBar(read("../examples/paths/index.html"), "/demo/examples/paths/index.html"),
    ).toBe(undefined);
    expect(withSiteBar(read("../index.html"), "/demo/index.html")).toBe(undefined);
  });

  it("is on every page of the docs, with Docs as the open part and GitHub as an icon", () => {
    const files = renderDocs();
    for (const [path, page] of files) {
      if (!path.endsWith(".html")) continue;
      const toSite = "../".repeat(path.split("/").length - 1);
      expect(String(page), path).toContain(`<a href="${toSite}docs/" aria-current="page">Docs</a>`);
      expect(String(page), path).toContain("<span>GitHub</span></a>");
    }
    expect(String(files.get("docs/style.css"))).toContain(".site-bar {");
  });
});
