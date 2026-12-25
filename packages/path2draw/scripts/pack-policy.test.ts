import { describe, expect, it } from "vitest";
import {
  checkAppLoadsTracingLater,
  checkPackageLicense,
  checkPublishedManifest,
  checkTarballBinaries,
  checkTarballImports,
  checkTarballTests,
  publishedManifest,
} from "./pack-policy.mjs";

const encode = (text: string) => new TextEncoder().encode(text);

describe("checkTarballBinaries", () => {
  it("passes text files in the tarball", () => {
    expect(
      checkTarballBinaries([
        { path: "package/dist/index.js", bytes: encode("export const x = 1;\n") },
        { path: "package/dist/ui.js", bytes: encode("export const y = 2;\n") },
        { path: "package/dist/index.d.ts", bytes: encode("export declare const x: number;\n") },
        { path: "package/README.md", bytes: encode("# path2draw\n") },
      ]),
    ).toEqual([]);
  });

  it.each([
    "package/dist/resvg.wasm",
    "package/dist/addon.node",
    "package/dist/libfoo.so",
    "package/dist/libfoo.so.1",
    "package/dist/libfoo.dylib",
    "package/dist/foo.dll",
  ])("rejects forbidden binary extension: %s", (path) => {
    const errors = checkTarballBinaries([{ path, bytes: encode("dummy") }]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("forbidden binary file");
  });

  it.each([
    ["wasm", new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])],
    ["elf", new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00])],
    ["mach-o", new Uint8Array([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x01])],
    ["pe", new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00])],
  ])("rejects %s magic bytes even with a .js extension", (kind, bytes) => {
    const errors = checkTarballBinaries([{ path: "package/dist/disguised.js", bytes }]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(`forbidden ${kind} binary content`);
  });
});

describe("checkTarballImports and checkAppLoadsTracingLater", () => {
  const tarball = (files: Record<string, string>) =>
    Object.entries(files).map(([name, code]) => ({
      path: `package/dist/${name}`,
      bytes: encode(code),
    }));
  const UI = 'import{a as t}from"./src-1.js";let l=()=>import(`./rest-1.js`);';
  const REST = {
    "src-1.js": "export{t as a};",
    "rest-1.js": 'import"./src-1.js";let l=()=>import(`./trace.js`);',
    "trace.js": 'import"./src-1.js";',
  };

  it("passes an app that loads the tracing later", () => {
    expect(checkTarballImports(tarball({ "ui.js": UI, ...REST }))).toEqual([]);
    expect(checkAppLoadsTracingLater(tarball({ "ui.js": UI, ...REST }))).toEqual([]);
  });

  it("rejects an import of a file that is not there, also with import()", () => {
    const files = tarball({
      "ui.js": `${UI}import("./convert-1.js")`,
      "rest-1.js": "",
      "trace.js": "",
    });
    expect(checkTarballImports(files)).toEqual([
      "package/dist/ui.js imports package/dist/src-1.js, which is not in tarball",
      "package/dist/ui.js imports package/dist/convert-1.js, which is not in tarball",
    ]);
  });

  it("rejects an app that loads the tracing at the start, also through another file", () => {
    const files = { "ui.js": UI, ...REST, "src-1.js": 'import{t}from"./trace.js";' };
    expect(checkAppLoadsTracingLater(tarball(files))).toEqual([
      "package/dist/ui.js loads package/dist/trace.js at the start",
    ]);
  });

  it("rejects an app that loads the tracing with the rest of the app", () => {
    const files = { "ui.js": UI, ...REST, "rest-1.js": 'import"./trace.js";import("./trace.js")' };
    expect(checkAppLoadsTracingLater(tarball(files))).toEqual([
      "package/dist/ui.js loads package/dist/trace.js with the rest of the app",
    ]);
  });

  it("rejects an app that does not load the tracing", () => {
    expect(checkAppLoadsTracingLater(tarball({ "ui.js": "", ...REST }))).toEqual([
      "package/dist/ui.js does not load package/dist/trace.js with import()",
    ]);
  });
});

describe("checkTarballTests", () => {
  it("passes the files that ship", () => {
    expect(
      checkTarballTests(
        [
          "package/dist/index.js",
          "package/dist/index.d.ts",
          "package/dist/ui.js",
          "package/dist/cli.js",
          "package/dist/index.html",
          "package/package.json",
        ].map((path) => ({ path })),
      ),
    ).toEqual([]);
  });

  it.each([
    "package/src/core/bezier.test.ts",
    "package/dist/core/bezier.test.js",
    "package/src/ui/app.browser.test.ts",
    "package/src/index.test-d.ts",
    "package/dist/index.test-d.d.ts",
  ])("rejects a test: %s", (path) => {
    expect(checkTarballTests([{ path }])).toEqual([`test file in tarball: ${path}`]);
  });

  it.each([
    "package/testing/scene.ts",
    "package/testing/fixtures/drawing-schema-1.json",
    "package/test/helpers.ts",
    "package/src/core/__fixtures__/a.json",
    "package/src/core/__golden__/a.png",
  ])("rejects a test helper or fixture: %s", (path) => {
    expect(checkTarballTests([{ path }])).toEqual([`test helper or fixture in tarball: ${path}`]);
  });
});

describe("checkPackageLicense", () => {
  it("allows MIT and rejects MPL-2.0", () => {
    expect(checkPackageLicense("MIT")).toEqual([]);
    expect(checkPackageLicense("Apache-2.0")).toEqual([]);
    expect(checkPackageLicense("MPL-2.0")).toHaveLength(1);
    expect(checkPackageLicense(undefined)).toHaveLength(1);
  });
});

describe("publishedManifest and checkPublishedManifest", () => {
  const repository = {
    name: "path2draw",
    version: "0.0.0",
    exports: { ".": "./dist/index.js" },
    bin: { draw: "bin/draw.js" },
    scripts: { build: "tsdown" },
    devDependencies: { "some-workspace-package": "workspace:*", vitest: "5.1.2" },
    devEngines: { runtime: { name: "node", version: ">=24" } },
    publishConfig: { access: "public", provenance: true },
    packageManager: "bun@1.4.5",
  };

  it("drops what only the repository uses and keeps the rest in its order", () => {
    const published = publishedManifest(repository);
    expect(Object.keys(published)).toEqual(["name", "version", "exports", "bin", "publishConfig"]);
    expect(checkPublishedManifest(published)).toEqual([]);
  });

  it("rejects the package.json of the repository", () => {
    expect(checkPublishedManifest(repository)).toEqual([
      "package.json in tarball has scripts, which only the repository uses",
      "package.json in tarball has devDependencies, which only the repository uses",
      "package.json in tarball has packageManager, which only the repository uses",
      "package.json in tarball has devEngines, which only the repository uses",
      "package.json in tarball has a workspace: version",
    ]);
  });

  it("rejects a workspace: version in any field", () => {
    expect(checkPublishedManifest({ name: "x", peerDependencies: { y: "workspace:^" } })).toEqual([
      "package.json in tarball has a workspace: version",
    ]);
  });
});
