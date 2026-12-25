import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Marked, Renderer, type Tokens } from "marked";
import type { Plugin } from "vite";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const DOCS = "packages/path2draw/docs";
const SITE = "https://kmk2t.github.io/path2draw/";
const GITHUB = "https://github.com/kmk2t/path2draw";
const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='5' fill='%23fff'/%3E%3Cpath d='M5 17c3-9 5-9 7-3s4 6 7-3' fill='none' stroke='%231c7ed6' stroke-width='2.5' stroke-linecap='round'/%3E%3C/svg%3E";

type Doc = {
  source: string;
  page: string;
  title: string;
  summary: string;
  markdown: string;
};

const pageOf = (source: string) =>
  `${source.replace(/(^|\/)README\.md$/, "$1index.md").slice(0, -3)}.html`;

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");

/** The ids GitHub gives headings, so that a link to a heading works in both places. */
export function headingIds() {
  const used = new Map<string, number>();
  return (text: string) => {
    const slug = text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replaceAll(" ", "-");
    let id = slug;
    while (used.has(id)) {
      const n = (used.get(slug) ?? 0) + 1;
      used.set(slug, n);
      id = `${slug}-${n}`;
    }
    used.set(id, 0);
    return id;
  };
}

export function pageLink(href: string, source: string, sources: ReadonlySet<string>): string {
  const here = posix.dirname(pageOf(source));
  if (href.startsWith("#")) return href;
  if (href.startsWith(SITE)) {
    const up = "../".repeat(posix.join("docs", here).split("/").length);
    return up + href.slice(SITE.length);
  }
  if (/^[a-z][\w+.-]*:/i.test(href)) return href;
  const [path = "", hash] = href.split("#");
  const anchor = hash === undefined ? "" : `#${hash}`;
  const target = posix.join(DOCS, posix.dirname(source), path);
  const inDocs = posix.relative(DOCS, target);
  if (sources.has(inDocs)) return posix.relative(here, pageOf(inDocs)) + anchor;
  if (inDocs.startsWith("images/")) return posix.relative(here, inDocs) + anchor;
  const file = join(repo, target);
  const kind = existsSync(file) && statSync(file).isDirectory() ? "tree" : "blob";
  return `${GITHUB}/${kind}/main/${target.replace(/\/$/, "")}${anchor}`;
}

function toHtml(doc: Doc, sources: ReadonlySet<string>): string {
  const idOf = headingIds();
  const marked = new Marked({
    walkTokens(token) {
      if (token.type === "link" || token.type === "image") {
        token.href = pageLink(token.href, doc.source, sources);
      }
    },
    renderer: {
      heading({ tokens, depth }: Tokens.Heading) {
        const html = this.parser.parseInline(tokens);
        const id = escapeHtml(idOf(plainText(html)));
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}">${html.replace(/<\/?a\b[^>]*>/g, "")}</a></h${depth}>\n`;
      },
      table(token: Tokens.Table) {
        return `<div class="scroll" tabindex="0">${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
      code(token: Tokens.Code) {
        return Renderer.prototype.code.call(this, token).replace("<pre>", '<pre tabindex="0">');
      },
    },
  });
  return marked.parse(doc.markdown, { async: false });
}

function markdownFiles(folder = ""): string[] {
  return readdirSync(join(repo, DOCS, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(folder, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith(".md") ? [path] : [];
  });
}

function readDoc(source: string): Doc {
  const markdown = readFileSync(join(repo, DOCS, source), "utf8");
  const tokens = new Marked().lexer(markdown);
  const inline = new Marked();
  const textOf = (text: string) => plainText(inline.parseInline(text, { async: false }));
  const title = tokens.find((t) => t.type === "heading" && t.depth === 1) as
    | Tokens.Heading
    | undefined;
  const first = tokens.find((t) => t.type === "paragraph") as Tokens.Paragraph | undefined;
  const summary = textOf(first?.text ?? "");
  return {
    source,
    page: pageOf(source),
    title: title ? textOf(title.text) : source.slice(0, -3),
    summary: /^.*?\.(?=\s|$)/s.exec(summary)?.[0] ?? summary.replace(/:$/, "."),
    markdown,
  };
}

function sections(docs: Doc[]) {
  const reference = (doc: Doc) => doc.source.startsWith("reference/");
  const isFirst = (doc: Doc) => /(^|\/)(install|README)\.md$/.test(doc.source);
  const by = (key: (doc: Doc) => string) => (a: Doc, b: Doc) =>
    Number(isFirst(b)) - Number(isFirst(a)) || key(a).localeCompare(key(b), "en");
  return [
    { name: "Guides", docs: docs.filter((d) => !reference(d)).sort(by((d) => d.title)) },
    { name: "Reference", docs: docs.filter(reference).sort(by((d) => d.source.slice(0, -3))) },
  ];
}

function layout(options: {
  page: string;
  title: string;
  description: string;
  nav: string;
  main: string;
}): string {
  const toDocs = "../".repeat(options.page.split("/").length - 1) || "./";
  const toSite = `${"../".repeat(options.page.split("/").length)}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="light dark" />
    <title>${escapeHtml(options.title)}</title>
    <meta name="description" content="${escapeHtml(options.description)}" />
    <link rel="icon" href="${ICON.replaceAll("'", "&#39;")}" />
    <link rel="stylesheet" href="${toDocs}style.css" />
  </head>
  <body>
    <div class="page">
      <header>
        <p class="crumbs">
          <a href="${toSite}">path2draw</a>
          <a href="${toDocs}">Docs</a>
          <a href="${toSite}examples/">Examples</a>
          <a href="${GITHUB}">GitHub</a>
        </p>
${options.nav}      </header>
      <main>
${options.main}      </main>
    </div>
  </body>
</html>
`;
}

export function renderDocs(): Map<string, string | Uint8Array> {
  const docs = markdownFiles().map(readDoc);
  const sources = new Set(docs.map((d) => d.source));
  const groups = sections(docs);
  const files = new Map<string, string | Uint8Array>();
  const linkFrom = (page: string, to: Doc) => posix.relative(posix.dirname(page), to.page);

  for (const doc of docs) {
    const list = groups
      .map(
        (group) =>
          `<h2>${group.name}</h2><ul>${group.docs
            .map(
              (d) =>
                `<li><a href="${linkFrom(doc.page, d)}"${d === doc ? ' aria-current="page"' : ""}>${escapeHtml(d.title)}</a></li>`,
            )
            .join("")}</ul>`,
      )
      .join("");
    const source = `${GITHUB}/blob/main/${DOCS}/${doc.source}`;
    files.set(
      `docs/${doc.page}`,
      layout({
        page: doc.page,
        title: `${doc.title} · path2draw docs`,
        description: doc.summary,
        nav: `        <details class="all"><summary>All documents</summary><nav aria-label="Documents">${list}</nav></details>\n`,
        main: `<article class="doc">\n${toHtml(doc, sources)}</article>\n<p class="source"><a href="${source}">View this page on GitHub</a></p>\n`,
      }),
    );
  }

  const cards = groups
    .map(
      (group) =>
        `<h2>${group.name}</h2>\n<ul class="cards">\n${group.docs
          .map(
            (d) =>
              `<li class="card"><h3><a href="${d.page}">${escapeHtml(d.title)}</a></h3><p>${escapeHtml(d.summary)}</p></li>\n`,
          )
          .join("")}</ul>\n`,
    )
    .join("");
  files.set(
    "docs/index.html",
    layout({
      page: "index.html",
      title: "path2draw docs",
      description: "The guides and the API reference of path2draw.",
      nav: "",
      main: `<h1>path2draw docs</h1>\n<p class="lead">The guides and the API reference.</p>\n${cards}`,
    }),
  );

  files.set(
    "docs/style.css",
    ["../examples/page.css", "./docs.css"]
      .map((path) => readFileSync(new URL(path, import.meta.url), "utf8"))
      .join("\n"),
  );
  const images = resolve(repo, DOCS, "images");
  for (const name of existsSync(images) ? readdirSync(images) : []) {
    files.set(`docs/images/${name}`, readFileSync(join(images, name)));
  }
  return files;
}

export function brokenLinks(
  pages: Iterable<string>,
  read: (path: string) => string | undefined,
): string[] {
  const problems: string[] = [];
  for (const page of pages) {
    const html = read(page) ?? "";
    const links = html.matchAll(
      /<(?:a|link|img|script|source)\b[^>]*?\s(?:href|src)="([^"]*)"|<meta http-equiv="refresh" content="\d+; url=([^"]*)"/g,
    );
    for (const match of links) {
      const href = match[1] ?? match[2] ?? "";
      if (/^([a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
      const [path = "", hash] = href.split("#");
      let target = path === "" ? page : posix.join(posix.dirname(page), path);
      if (target === "." || target === "./") target = "index.html";
      else if (target.endsWith("/")) target += "index.html";
      const found = read(target);
      if (found === undefined) problems.push(`${page}: ${href} is not on the site`);
      else if (hash && !found.includes(` id="${hash}"`)) {
        problems.push(`${page}: ${href} has no heading or element with that id`);
      }
    }
  }
  return problems;
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  png: "image/png",
};

export function docsPlugin(): Plugin {
  return {
    name: "path2draw-docs",
    generateBundle() {
      for (const [fileName, source] of renderDocs()) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        let path = new URL(request.url ?? "/", "http://localhost").pathname.slice(1);
        if (!/^docs(\/|$)/.test(path)) return next();
        if (path === "docs") {
          response.writeHead(302, { location: "/docs/" });
          return response.end();
        }
        if (path.endsWith("/")) path += "index.html";
        const file = renderDocs().get(path);
        if (file === undefined) return next();
        response.setHeader("content-type", TYPES[path.split(".").at(-1) ?? ""] ?? "");
        response.end(file);
      });
    },
  };
}
