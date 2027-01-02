// The bar at the top of every page of the site: the demo, the examples and the docs. One place makes
// it, so that the pages cannot differ: the name (to the demo), Docs, Examples, GitHub as an icon, and
// the button of the menu, which lists every page of the site.
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

const GITHUB = "https://github.com/kmk2t/path2draw";

/** The line of the icon of the page, on the paper */
const MARK =
  '<svg class="site-mark" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect width="24" height="24" rx="6" /><path d="M5 17c3-9 5-9 7-3s4 6 7-3" /></svg>';

const GITHUB_ICON =
  '<svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>';

const MENU_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>';

const CLOSE_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>';

/** The button of the bar that opens the menu ({@link siteMenu}) */
const MENU_BUTTON = `<button type="button" class="site-menu-button" popovertarget="site-menu" aria-label="Menu" title="Menu">${MENU_ICON}</button>`;

export type SiteBarOptions = {
  /** The relative address of the demo from the page: `./`, `../` or `../../` */
  toSite: string;
  /** The part of the site the page is in */
  current: "demo" | "readme" | "docs" | "examples";
  /** More controls of the page, after the links (the colors of the demo) */
  extra?: string;
  /**
   * `false` on a page that has a `<header>` of its own for its title (the examples): a page has one
   * banner, so the bar is then only the navigation, with the name in it
   */
  banner?: boolean;
};

/** The HTML of the bar, on one line */
export function siteBar({ toSite, current, extra = "", banner = true }: SiteBarOptions): string {
  const here = (part: SiteBarOptions["current"]) =>
    part === current ? ' aria-current="page"' : "";
  // On the demo the name is the heading of the page; elsewhere it is the way back to the demo
  const name =
    current === "demo"
      ? `<h1 class="site-name">${MARK}path2draw</h1>`
      : `<a class="site-name" href="${toSite}">${MARK}path2draw</a>`;
  const links =
    `<a href="${toSite}docs/"${here("docs")}>Docs</a>` +
    `<a href="${toSite}examples/"${here("examples")}>Examples</a>` +
    `<a class="site-github" href="${GITHUB}" title="GitHub">${GITHUB_ICON}<span>GitHub</span></a>` +
    `${extra}${MENU_BUTTON}`;
  return banner
    ? `<header class="site-bar">${name}<nav class="site-links" aria-label="Site">${links}</nav></header>`
    : `<nav class="site-bar" aria-label="Site">${name}<div class="site-links">${links}</div></nav>`;
}

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The examples in the order of their list: the folder and the title of each */
export function exampleLinks(): { name: string; title: string }[] {
  const list = readFileSync(new URL("../examples/index.html", import.meta.url), "utf8");
  return [...list.matchAll(/<h2><a href="\.\/([^"/]+)\/">([^<]+)<\/a><\/h2>/g)].map((card) => ({
    name: card[1] ?? "",
    title: card[2] ?? "",
  }));
}

export type SiteMenuOptions = {
  /** The relative address of the demo from the page */
  toSite: string;
  /** The page that is open: `demo`, `readme`, `examples` (their list), or the folder of an example; none on the docs */
  current?: string;
  /** The lists of the docs as HTML (`<h2>` and `<ul>` of links), with addresses that work from the page */
  docs: string;
};

/**
 * The menu that the button of the bar opens, the same on every page: the demo, every example and
 * every document. It is a popover, so it needs no script to open and to close.
 */
export function siteMenu({ toSite, current, docs }: SiteMenuOptions): string {
  const here = (page: string) => (page === current ? ' aria-current="page"' : "");
  const examples = exampleLinks()
    .map(
      ({ name, title }) =>
        `<li><a href="${toSite}examples/${name}/"${here(name)}>${escapeHtml(title)}</a></li>`,
    )
    .join("");
  return (
    '<nav class="site-menu" id="site-menu" popover aria-label="Contents">' +
    `<div class="site-menu-head"><span>Contents</span><button type="button" popovertarget="site-menu" popovertargetaction="hide" aria-label="Close" title="Close">${CLOSE_ICON}</button></div>` +
    `<ul><li><a href="${toSite}"${here("demo")}>Demo</a></li>` +
    `<li><a href="${toSite}readme/"${here("readme")}>README heading maker</a></li></ul>` +
    `<h2>Examples</h2><ul><li><a href="${toSite}examples/"${here("examples")}>All examples</a></li>${examples}</ul>` +
    `${docs}</nav>`
  );
}

/** What the demo adds to its bar: the button of the colors, which main.ts fills in and shows */
export const DEMO_EXTRA = '<button type="button" class="theme" hidden></button>';

/** Lets the text follow the size of text that a phone is set to (Chrome 146 and later) */
export const TEXT_SCALE = '<meta name="text-scale" content="scale" />';

const EXAMPLE_PAGE = /\/examples\/(?:([^/]+)\/)?index\.html$/;
const README_PAGE = /\/demo\/readme\/index\.html$/;
const DEMO_PAGE = /\/demo\/index\.html$/;

/**
 * The bar, the menu and their styles for a page of the examples, and the menu for the demo (its bar
 * is in its HTML); `undefined` for any other page. `docsMenu` gives the lists of the docs for a page
 * that has the demo at `toSite`.
 */
export function withSiteBar(
  html: string,
  path: string,
  docsMenu: (toSite: string) => string,
): string | undefined {
  if (DEMO_PAGE.test(path)) {
    const bar = "</header>";
    const menu = siteMenu({ toSite: "./", current: "demo", docs: docsMenu("./") });
    return html.replace(bar, `${bar}\n    ${menu}`);
  }
  if (README_PAGE.test(path)) return withBar(html, "../", "readme", "readme", docsMenu);
  const page = EXAMPLE_PAGE.exec(path);
  // A page that only sends an old address on has no page to put a bar on
  if (!page || !html.includes('<div class="page">')) return undefined;
  const toSite = page[1] === undefined ? "../" : "../../";
  return withBar(html, toSite, "examples", page[1] ?? "examples", docsMenu);
}

/** `part` is the part of the site the page is in, and `current` its own name in the menu */
function withBar(
  html: string,
  toSite: string,
  part: SiteBarOptions["current"],
  current: string,
  docsMenu: (toSite: string) => string,
): string {
  const menu = siteMenu({ toSite, current, docs: docsMenu(toSite) });
  return html
    .replace(
      "</head>",
      `  ${TEXT_SCALE}\n    <link rel="stylesheet" href="${toSite}site-bar.css" />\n  </head>`,
    )
    .replace(
      "<body>",
      `<body>\n    ${siteBar({ toSite, current: part, banner: false })}\n    ${menu}`,
    );
}

/** Puts the bar and the menu on the pages of the examples and the demo, when Vite serves them and when it builds them */
export function siteBarPlugin(docsMenu: (toSite: string) => string): Plugin {
  return {
    name: "path2draw-site-bar",
    transformIndexHtml: {
      order: "pre",
      handler: (html, context) =>
        withSiteBar(html, context.filename.replaceAll("\\", "/"), docsMenu),
    },
  };
}
