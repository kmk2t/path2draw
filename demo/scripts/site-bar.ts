// The bar at the top of every page of the site: the demo, the examples and the docs. One place makes
// it, so that the pages cannot differ: the name (to the demo), Docs, Examples, and GitHub as an icon.
import type { Plugin } from "vite";

const GITHUB = "https://github.com/kmk2t/path2draw";

/** The line of the icon of the page, on the paper */
const MARK =
  '<svg class="site-mark" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect width="24" height="24" rx="6" /><path d="M5 17c3-9 5-9 7-3s4 6 7-3" /></svg>';

const GITHUB_ICON =
  '<svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>';

export type SiteBarOptions = {
  /** The relative address of the demo from the page: `./`, `../` or `../../` */
  toSite: string;
  /** The part of the site the page is in */
  current: "demo" | "docs" | "examples";
  /** More controls of the page, after the links (the colors of the demo, the contents of the docs) */
  extra?: string;
};

/** The HTML of the bar, on one line */
export function siteBar({ toSite, current, extra = "" }: SiteBarOptions): string {
  const here = (part: SiteBarOptions["current"]) =>
    part === current ? ' aria-current="page"' : "";
  // On the demo the name is the heading of the page; elsewhere it is the way back to the demo
  const name =
    current === "demo"
      ? `<h1 class="site-name">${MARK}path2draw</h1>`
      : `<a class="site-name" href="${toSite}">${MARK}path2draw</a>`;
  return (
    `<header class="site-bar">${name}<nav aria-label="Site">` +
    `<a href="${toSite}docs/"${here("docs")}>Docs</a>` +
    `<a href="${toSite}examples/"${here("examples")}>Examples</a>` +
    `<a class="site-github" href="${GITHUB}" title="GitHub">${GITHUB_ICON}<span>GitHub</span></a>` +
    `${extra}</nav></header>`
  );
}

/** What the demo adds to its bar: the button of the colors, which main.ts fills in and shows */
export const DEMO_EXTRA = '<button type="button" class="theme" hidden></button>';

const EXAMPLE_PAGE = /\/examples\/(?:([^/]+)\/)?index\.html$/;

/** The bar and its styles for a page of the examples; `undefined` for any other page */
export function withSiteBar(html: string, path: string): string | undefined {
  const page = EXAMPLE_PAGE.exec(path);
  // A page that only sends an old address on has no page to put a bar on
  if (!page || !html.includes('<div class="page">')) return undefined;
  const toSite = page[1] === undefined ? "../" : "../../";
  return html
    .replace("</head>", `  <link rel="stylesheet" href="${toSite}site-bar.css" />\n  </head>`)
    .replace("<body>", `<body>\n    ${siteBar({ toSite, current: "examples" })}`);
}

/** Puts the bar on the pages of the examples, when Vite serves them and when it builds them */
export function siteBarPlugin(): Plugin {
  return {
    name: "path2draw-site-bar",
    transformIndexHtml: {
      order: "pre",
      handler: (html, context) => withSiteBar(html, context.filename.replaceAll("\\", "/")),
    },
  };
}
