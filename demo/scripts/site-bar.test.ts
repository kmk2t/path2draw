import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { docsMenu, renderDocs } from "./docs.ts";
import { DEMO_EXTRA, exampleLinks, siteBar, TEXT_SCALE, withSiteBar } from "./site-bar.ts";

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
    const page = withSiteBar(
      read("../examples/app/index.html"),
      "/demo/examples/app/index.html",
      docsMenu,
    );
    const bar = page?.slice(page.indexOf('<nav class="site-bar"'), page.indexOf("</nav>"));
    expect(linksOf(bar ?? "")).toEqual([
      "../../",
      "../../docs/",
      "../../examples/",
      "https://github.com/kmk2t/path2draw",
    ]);
    expect(bar).toContain('<a href="../../examples/" aria-current="page">Examples</a>');
    expect(page).toContain('<link rel="stylesheet" href="../../site-bar.css" />');
    // One banner on a page: the header of the title. The bar is the navigation there
    expect(page).not.toContain('<header class="site-bar">');
  });

  it("is on the list of the examples, one folder up", () => {
    const page = withSiteBar(read("../examples/index.html"), "/demo/examples/index.html", docsMenu);
    expect(page).toContain('<a class="site-name" href="../">');
  });

  it("is on the README heading maker, which the menu lists on every page", () => {
    const maker = withSiteBar(read("../readme/index.html"), "/demo/readme/index.html", docsMenu);
    expect(maker).toContain('<a class="site-name" href="../">');
    expect(maker).toContain('<a href="../readme/" aria-current="page">README heading maker</a>');
    const example = withSiteBar(
      read("../examples/app/index.html"),
      "/demo/examples/app/index.html",
      docsMenu,
    );
    expect(example).toContain('<a href="../../readme/">README heading maker</a>');
  });

  it("is not put on a page that only sends an old address on", () => {
    expect(
      withSiteBar(
        read("../examples/paths/index.html"),
        "/demo/examples/paths/index.html",
        docsMenu,
      ),
    ).toBe(undefined);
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

  it("has a button that opens the menu, on every page", () => {
    const button = 'popovertarget="site-menu" aria-label="Menu"';
    expect(read("../index.html")).toContain(button);
    expect(siteBar({ toSite: "../", current: "examples", banner: false })).toContain(button);
    expect(String(renderDocs().get("docs/index.html"))).toContain(button);
  });
});

it("lets the text follow the text size of the phone, on every page of the site", () => {
  expect(read("../index.html")).toContain(TEXT_SCALE);
  expect(
    withSiteBar(read("../examples/app/index.html"), "/demo/examples/app/index.html", docsMenu),
  ).toContain(TEXT_SCALE);
  expect(String(renderDocs().get("docs/index.html"))).toContain(TEXT_SCALE);
});

describe("the menu of the site", () => {
  const menuOf = (page: string | undefined) =>
    page?.slice(
      page.indexOf('<nav class="site-menu"'),
      page.indexOf("</nav>", page.indexOf('<nav class="site-menu"')),
    ) ?? "";

  it("lists the demo, every example and every document on the demo, with the demo as the open page", () => {
    const menu = menuOf(withSiteBar(read("../index.html"), "/demo/index.html", docsMenu));
    expect(menu).toContain('<a href="./" aria-current="page">Demo</a>');
    expect(exampleLinks().length).toBeGreaterThan(20);
    for (const { name } of exampleLinks()) expect(menu).toContain(`href="./examples/${name}/"`);
    expect(menu).toContain('<a href="./docs/getting-started.html">');
    expect(menu).toContain('<a href="./docs/reference/path2draw-ui.html">');
  });

  it("marks the open example, with addresses from its folder", () => {
    const page = withSiteBar(
      read("../examples/app/index.html"),
      "/demo/examples/app/index.html",
      docsMenu,
    );
    expect(menuOf(page)).toContain('<a href="../../examples/app/" aria-current="page">');
    expect(menuOf(page)).toContain('<a href="../../docs/getting-started.html">');
  });

  it("marks the open document on a page of the docs, and lists the names of an open reference", () => {
    const menu = menuOf(String(renderDocs().get("docs/reference/path2draw-ui.html")));
    expect(menu).toContain('<a href="path2draw-ui.html" aria-current="page">');
    expect(menu).toContain('<a href="#mountdrawingapp">');
    expect(menu).toContain('<a href="../../examples/app/">');
  });
});
