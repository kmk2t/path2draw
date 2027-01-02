import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brokenLinks, headingIds, highlighted, pageLink, renderDocs } from "./docs.ts";

const docs = new URL("../../packages/path2draw/docs/", import.meta.url);

describe("the pages of the docs", () => {
  const files = renderDocs();
  const pages = [...files.keys()].filter((path) => path.endsWith(".html"));

  it("have one page for each Markdown file, and the list of them", () => {
    const sources = readdirSync(docs, { recursive: true, encoding: "utf8" }).filter((path) =>
      path.endsWith(".md"),
    );
    const expected = sources.map(
      (path) => `docs/${path.replace(/README\.md$/, "index.md").replace(/\.md$/, ".html")}`,
    );
    expect(pages.sort()).toEqual([...expected, "docs/index.html"].sort());
  });

  it("open on the guide to get started, with the list of every document beside it", () => {
    const index = String(files.get("docs/index.html"));
    expect(index).toContain('<a href="getting-started.html" aria-current="page">');
    expect(index).toContain('<a href="reference/path2draw-ui.html">');
  });

  it("list the names of the open page of the reference, and only of it", () => {
    const page = String(files.get("docs/reference/path2draw-ui.html"));
    const toc = page.slice(page.indexOf('<nav class="toc"'), page.indexOf("<main"));
    expect(toc).toContain('<a href="#mountdrawingapp">');
    expect(toc).not.toContain('<a href="#createroom">');
  });

  it("let the keyboard reach a code block and a table that scroll", () => {
    const page = String(files.get("docs/reference/path2draw-ui.html"));
    expect(page).toContain('<pre tabindex="0">');
    expect(page).not.toContain("<pre>");
    expect(page).toContain('<div class="scroll" tabindex="0"><table>');
  });

  it("link only to what is there, headings included", () => {
    const read = (path: string) => {
      if (
        path === "index.html" ||
        path === "readme/index.html" ||
        /^examples\/([\w-]+\/)?index\.html$/.test(path)
      )
        return "";
      const file = files.get(path);
      if (file === undefined) return undefined;
      return path.endsWith(".html") ? String(file) : "";
    };
    expect(brokenLinks(pages, read)).toEqual([]);
  });

  it("finds a link to a page or to a heading that is not there", () => {
    const site: Record<string, string> = {
      "docs/a.html": '<h2 id="here"></h2><a href="#here"></a><a href="b.html"></a><a href="#gone">',
    };
    expect(brokenLinks(["docs/a.html"], (path) => site[path])).toEqual([
      "docs/a.html: b.html is not on the site",
      "docs/a.html: #gone has no heading or element with that id",
    ]);
  });

  it("gives headings the ids of GitHub", () => {
    const idOf = headingIds();
    expect(["`Drawing.undo`", "Keys, undo and redo", "Example", "Example"].map(idOf)).toEqual([
      "drawingundo",
      "keys-undo-and-redo",
      "example",
      "example-1",
    ]);
  });

  it("turns the links of a document into links of its page", () => {
    const sources = new Set(["errors.md", "reference/README.md", "reference/path2draw.md"]);
    const link = (href: string) => pageLink(href, "reference/path2draw.md", sources);
    expect(link("../errors.md#codes")).toBe("../errors.html#codes");
    expect(link("README.md")).toBe("index.html");
    expect(link("../../CHANGELOG.md")).toBe(
      "https://github.com/kmk2t/path2draw/blob/main/packages/path2draw/CHANGELOG.md",
    );
    expect(link("../../../../demo/examples/pen")).toBe(
      "https://github.com/kmk2t/path2draw/tree/main/demo/examples/pen",
    );
    expect(link("https://kmk2t.github.io/path2draw/examples/pen/")).toBe("../../examples/pen/");
  });
});

describe("the code of the docs", () => {
  it("has its keywords, strings and comments marked for the colors", () => {
    const html = highlighted('// a comment\nconst name = "path2draw";', "ts");
    expect(html).toContain('<pre tabindex="0"><code class="language-ts">');
    expect(html).toContain('<span class="hljs-comment">// a comment</span>');
    expect(html).toContain('<span class="hljs-keyword">const</span>');
    expect(html).toContain('<span class="hljs-string">&quot;path2draw&quot;</span>');
  });

  it("leaves a block of no language, or of one it does not know, as plain text", () => {
    expect(highlighted("a < b && c", undefined)).toBe(
      '<pre tabindex="0"><code>a &lt; b &amp;&amp; c\n</code></pre>\n',
    );
    expect(highlighted("<b>", "text")).toBe('<pre tabindex="0"><code>&lt;b&gt;\n</code></pre>\n');
  });

  it("is marked on the pages", () => {
    const page = String(renderDocs().get("docs/getting-started.html"));
    expect(page).toContain('<span class="hljs-keyword">import</span>');
  });
});
