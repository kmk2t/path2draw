import { describe, expect, it } from "vitest";
import { addressOf, sitemap, withShareTags } from "./share.ts";

const page = (head: string) => `<html><head>${head}</head><body></body></html>`;
const titled = page('<title>A &amp; b</title><meta name="description" content="What it is" />');

describe("the tags of a shared link", () => {
  it("say the address, the title, the description and the picture of the site", () => {
    const html = withShareTags(titled, "index.html");
    expect(html).toContain('<link rel="canonical" href="https://kmk2t.github.io/path2draw/" />');
    expect(html).toContain('<meta property="og:title" content="A &amp; b" />');
    expect(html).toContain('<meta property="og:description" content="What it is" />');
    expect(html).toContain('content="https://kmk2t.github.io/path2draw/share.png"');
  });

  it("show the picture of the example on the page of an example", () => {
    expect(withShareTags(titled, "examples/sign-and-send/index.html")).toContain(
      '<meta property="og:image" content="https://kmk2t.github.io/path2draw/examples/sign-and-send/preview.webp" />',
    );
  });

  it("show the picture of the README heading maker on its page", () => {
    expect(withShareTags(titled, "readme/index.html")).toContain(
      '<meta property="og:image" content="https://kmk2t.github.io/path2draw/readme/preview.webp" />',
    );
  });

  it("are not put on a page that only sends an old address on", () => {
    const old = page('<title>Old</title><meta http-equiv="refresh" content="0; url=./new/" />');
    expect(withShareTags(old, "examples.html")).toBe(old);
  });
});

describe("the list of the pages for search engines", () => {
  it("has each address once: the first page of the docs is the guide to get started", () => {
    expect(addressOf("docs/index.html")).toBe(addressOf("docs/getting-started.html"));
    const list = sitemap(["index.html", "docs/index.html", "docs/getting-started.html"]);
    expect([...list.matchAll(/<loc>([^<]*)<\/loc>/g)].map((loc) => loc[1])).toEqual([
      "https://kmk2t.github.io/path2draw/",
      "https://kmk2t.github.io/path2draw/docs/getting-started.html",
    ]);
  });
});
