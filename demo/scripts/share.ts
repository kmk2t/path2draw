// What a search engine and a link pasted in a chat or a post need from each page of the site: its one
// address, its picture, and the list of all the pages (sitemap.xml).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

export const SITE = "https://kmk2t.github.io/path2draw/";
const PICTURE = { path: "share.png", width: 1200, height: 630 };
const README_PAGE = "readme/index.html";
const PREVIEW = { width: 640, height: 400 };

const demo = new URL("../", import.meta.url);
const previewOf = (page: string) => page.replace(/index\.html$/, "preview.webp");
const hasPreview = (page: string) =>
  /^(examples\/[^/]+|readme)\/index\.html$/.test(page) &&
  existsSync(new URL(previewOf(page), demo));

/** The address of a page of the site, from its path in demo/dist */
export function addressOf(page: string): string {
  // The docs open on their first guide, which has a page of its own too
  if (page === "docs/index.html") return `${SITE}docs/getting-started.html`;
  return SITE + page.replace(/(^|\/)index\.html$/, "$1");
}

/** `html` with the tags of a shared link in its head; as it is when the page only sends an old address on */
export function withShareTags(html: string, page: string): string {
  if (html.includes('http-equiv="refresh"')) return html;
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
  const description = /<meta\s+name="description"\s+content="([^"]*)"/.exec(html)?.[1];
  if (title === undefined) throw new Error(`${page} has no title`);
  const picture = hasPreview(page) ? { path: previewOf(page), ...PREVIEW } : PICTURE;
  const address = addressOf(page);
  const property = (name: string, content: string | number) =>
    `<meta property="og:${name}" content="${content}" />`;
  const tags = [
    `<link rel="canonical" href="${address}" />`,
    property("type", "website"),
    property("site_name", "path2draw"),
    property("url", address),
    property("title", title),
    ...(description === undefined ? [] : [property("description", description)]),
    property("image", SITE + picture.path),
    property("image:width", picture.width),
    property("image:height", picture.height),
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  return html.replace("</head>", () => `${tags.map((tag) => `  ${tag}\n  `).join("")}</head>`);
}

export function sitemap(pages: string[]): string {
  const addresses = [...new Set(pages.map(addressOf))];
  const urls = addresses.map((address) => `  <url><loc>${address}</loc></url>\n`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}

/** Puts the tags on the demo and the examples, and adds the pictures and the sitemap to the build */
export function sharePlugin(examplePages: string[], docsPages: () => string[]): Plugin {
  const root = fileURLToPath(demo).replaceAll("\\", "/");
  const examples = examplePages.map((name) => `examples/${name}/index.html`);
  return {
    name: "path2draw-share",
    transformIndexHtml: {
      order: "post",
      handler: (html, context) =>
        withShareTags(html, context.filename.replaceAll("\\", "/").replace(root, "")),
    },
    generateBundle() {
      const pictures = [
        PICTURE.path,
        ...[README_PAGE, ...examples].filter(hasPreview).map(previewOf),
      ];
      for (const fileName of pictures) {
        this.emitFile({ type: "asset", fileName, source: readFileSync(new URL(fileName, demo)) });
      }
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: sitemap([
          "index.html",
          README_PAGE,
          "examples/index.html",
          ...examples,
          ...docsPages(),
        ]),
      });
    },
  };
}
