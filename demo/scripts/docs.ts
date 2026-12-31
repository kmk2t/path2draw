import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import { Marked, Renderer, type Token, type Tokens } from "marked";
import type { Plugin } from "vite";
import { SITE, withShareTags } from "./share.ts";
import { siteBar, siteMenu, TEXT_SCALE } from "./site-bar.ts";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const DOCS = "packages/path2draw/docs";
const GITHUB = "https://github.com/kmk2t/path2draw";
const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='5' fill='%23fff'/%3E%3Cpath d='M5 17c3-9 5-9 7-3s4 6 7-3' fill='none' stroke='%231c7ed6' stroke-width='2.5' stroke-linecap='round'/%3E%3C/svg%3E";

type Doc = {
  source: string;
  page: string;
  title: string;
  description: string;
  markdown: string;
};

type Heading = { depth: number; id: string; html: string };

const pageOf = (source: string) =>
  `${source.replace(/(^|\/)README\.md$/, "$1index.md").slice(0, -3)}.html`;

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function textOf(tokens: Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === "html") return "";
      if ("tokens" in token && token.tokens) return textOf(token.tokens);
      return "text" in token ? String(token.text) : "";
    })
    .join("");
}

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

// The languages of the code of the docs, by the name after the fence
const LANGUAGES = { ts: typescript, js: javascript, html: xml, css, json, sh: bash };
for (const [name, language] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, language);

/**
 * A block of code as HTML, with its parts (keywords, strings, comments and so on) in spans of the
 * classes `hljs-…`, which docs.css colors. A block of a language that is not in the list, or of no
 * language, is plain text.
 */
export function highlighted(code: string, lang: string | undefined): string {
  const known = lang !== undefined && Object.hasOwn(LANGUAGES, lang);
  const html = known ? hljs.highlight(code, { language: lang }).value : escapeHtml(code);
  const language = known ? ` class="language-${lang}"` : "";
  return `<pre tabindex="0"><code${language}>${html}\n</code></pre>\n`;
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

function toHtml(doc: Doc, sources: ReadonlySet<string>): { html: string; headings: Heading[] } {
  const idOf = headingIds();
  const headings: Heading[] = [];
  const marked = new Marked({
    walkTokens(token) {
      if (token.type === "link" || token.type === "image") {
        token.href = pageLink(token.href, doc.source, sources);
      }
    },
    renderer: {
      heading({ tokens, depth }: Tokens.Heading) {
        const html = this.parser.parseInline(tokens).replace(/<\/?a\b[^>]*>/g, "");
        const id = escapeHtml(idOf(textOf(tokens)));
        headings.push({ depth, id, html });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}">${html}</a></h${depth}>\n`;
      },
      table(token: Tokens.Table) {
        return `<div class="scroll" tabindex="0">${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
      code(token: Tokens.Code) {
        return highlighted(token.text, token.lang);
      },
    },
  });
  return { html: marked.parse(doc.markdown, { async: false }), headings };
}

function markdownFiles(folder = ""): string[] {
  return readdirSync(join(repo, DOCS, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(folder, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith(".md") ? [path] : [];
  });
}

/** The first sentences of a document, as many as a search result shows; nothing when it opens with a heading */
export function descriptionOf(tokens: Token[]): string {
  const opening = tokens.find(
    (t) => t.type === "paragraph" || (t.type === "heading" && t.depth > 1),
  );
  if (opening?.type !== "paragraph") return "";
  const sentences = textOf((opening as Tokens.Paragraph).tokens).split(/(?<=[.?!])\s+/);
  let description = sentences[0] ?? "";
  for (const sentence of sentences.slice(1)) {
    if (`${description} ${sentence}`.length > 160) break;
    description += ` ${sentence}`;
  }
  return description;
}

function readDoc(source: string): Doc {
  const markdown = readFileSync(join(repo, DOCS, source), "utf8");
  const tokens = new Marked().lexer(markdown);
  const title = tokens.find((t) => t.type === "heading" && t.depth === 1) as
    | Tokens.Heading
    | undefined;
  return {
    source,
    page: pageOf(source),
    title: title ? textOf(title.tokens) : source.slice(0, -3),
    description: descriptionOf(tokens),
    markdown,
  };
}

function sections(docs: Doc[]) {
  const reference = (doc: Doc) => doc.source.startsWith("reference/");
  const isFirst = (doc: Doc) => /(^|\/)(getting-started|README)\.md$/.test(doc.source);
  const by = (key: (doc: Doc) => string) => (a: Doc, b: Doc) =>
    Number(isFirst(b)) - Number(isFirst(a)) || key(a).localeCompare(key(b), "en");
  return [
    { name: "Guides", docs: docs.filter((d) => !reference(d)).sort(by((d) => d.title)) },
    { name: "Reference", docs: docs.filter(reference).sort(by((d) => d.source.slice(0, -3))) },
  ];
}

type Group = ReturnType<typeof sections>[number];

const linkList = (links: string[]) =>
  `<ul>${links.map((link) => `<li>${link}</li>`).join("")}</ul>`;

const headingLink = ({ id, html }: Heading) => `<a href="#${id}">${html}</a>`;

function namesOf(headings: Heading[]): string {
  const groups: { name: Heading; members: Heading[] }[] = [];
  let section: Heading | undefined;
  for (const heading of headings) {
    if (heading.depth === 2) section = heading;
    if (heading.depth !== 3 || !section) continue;
    if (groups.at(-1)?.name !== section) groups.push({ name: section, members: [] });
    groups.at(-1)?.members.push(heading);
  }
  return groups
    .map(
      ({ name, members }) =>
        `<p class="group">${name.html}</p>${linkList(members.map(headingLink))}`,
    )
    .join("");
}

function onThisPage(headings: Heading[]): string {
  const listed = headings.filter((h) => h.depth === 2 || h.depth === 3);
  if (listed.length === 0) return "";
  const links = listed.map((h) => `<li class="depth-${h.depth}">${headingLink(h)}</li>`).join("");
  return `      <nav class="onpage" aria-labelledby="docs-onpage"><h2 id="docs-onpage">On this page</h2><ul>${links}</ul></nav>\n`;
}

function layout(doc: Doc, page: string, groups: Group[], sources: ReadonlySet<string>): string {
  const toDocs = "../".repeat(page.split("/").length - 1) || "./";
  const toSite = "../".repeat(page.split("/").length);
  const { html, headings } = toHtml(doc, sources);
  const entry = (d: Doc) => {
    const current = d === doc ? ' aria-current="page"' : "";
    const link = `<a href="${posix.relative(posix.dirname(page), d.page)}"${current}>${escapeHtml(d.title)}</a>`;
    return d === doc && d.source.startsWith("reference/") ? link + namesOf(headings) : link;
  };
  const toc = groups
    .map((group) => `<h2>${group.name}</h2>${linkList(group.docs.map(entry))}`)
    .join("");
  const bar = siteBar({ toSite, current: "docs" });
  const document = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    ${TEXT_SCALE}
    <meta name="color-scheme" content="light dark" />
    <title>${escapeHtml(doc.title)} · path2draw docs</title>
    <meta name="description" content="${escapeHtml(doc.description || `${doc.title}: the documentation of path2draw.`)}" />
    <link rel="icon" href="${ICON.replaceAll("'", "&#39;")}" />
    <link rel="stylesheet" href="${toDocs}style.css" />
    <script type="module" src="${toDocs}toc.js"></script>
  </head>
  <body>
    <a class="skip" href="#docs-main">Skip to content</a>
    ${bar}
    ${siteMenu({ toSite, docs: toc })}
    <div class="layout">
      <nav class="toc" id="docs-toc" aria-label="Documents">${toc}</nav>
      <main id="docs-main" tabindex="-1">
<article class="doc">
${html}</article>
<p class="source"><a href="${GITHUB}/blob/main/${DOCS}/${doc.source}">View this page on GitHub</a></p>
      </main>
${onThisPage(headings)}    </div>
  </body>
</html>
`;
  return withShareTags(document, `docs/${page}`);
}

/** The lists of the docs for the menu of a page outside the docs, which has the demo at `toSite` */
export function docsMenu(toSite: string): string {
  return sections(markdownFiles().map(readDoc))
    .map(
      (group) =>
        `<h2>${group.name}</h2>${linkList(
          group.docs.map((d) => `<a href="${toSite}docs/${d.page}">${escapeHtml(d.title)}</a>`),
        )}`,
    )
    .join("");
}

export function renderDocs(): Map<string, string | Uint8Array> {
  const docs = markdownFiles().map(readDoc);
  const sources = new Set(docs.map((d) => d.source));
  const groups = sections(docs);
  const files = new Map<string, string | Uint8Array>();

  for (const doc of docs) files.set(`docs/${doc.page}`, layout(doc, doc.page, groups, sources));
  const first = groups[0]?.docs[0];
  if (first) files.set("docs/index.html", layout(first, "index.html", groups, sources));

  files.set(
    "docs/style.css",
    ["../site-bar.css", "../examples/page.css", "./docs.css"]
      .map((path) => readFileSync(new URL(path, import.meta.url), "utf8"))
      .join("\n"),
  );
  files.set("docs/toc.js", readFileSync(new URL("./docs-toc.js", import.meta.url), "utf8"));
  const images = resolve(repo, DOCS, "images");
  for (const name of existsSync(images) ? readdirSync(images) : []) {
    files.set(`docs/images/${name}`, readFileSync(join(images, name)));
  }
  return files;
}

/** The paths of the pages of the docs on the site */
export const docsPages = () => [...renderDocs().keys()].filter((path) => path.endsWith(".html"));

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
  js: "text/javascript; charset=utf-8",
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
