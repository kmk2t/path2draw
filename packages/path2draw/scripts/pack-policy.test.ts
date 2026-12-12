import { describe, expect, it } from "vitest";
import {
  checkPackageLicense,
  checkPublishedManifest,
  checkTarballBinaries,
  checkTarballTests,
  checkThirdPartyLicenses,
  publishedManifest,
} from "./pack-policy.mjs";

const encode = (text: string) => new TextEncoder().encode(text);

const section = (name: string, body: string) =>
  `This package bundles the following software.\n\n${"=".repeat(60)}\n${name}\n${"=".repeat(60)}\n\n${body}\n`;

describe("checkTarballBinaries", () => {
  it("passes text files in the tarball", () => {
    expect(
      checkTarballBinaries([
        { path: "package/dist/index.js", bytes: encode("export const x = 1;\n") },
        { path: "package/dist/p2d/cli.js", bytes: encode("#!/usr/bin/env node\n") },
        { path: "package/dist/p2d/index.html", bytes: encode("<!doctype html>") },
        { path: "package/dist/p2d/THIRD-PARTY-LICENSES", bytes: encode("MIT") },
      ]),
    ).toEqual([]);
  });

  it.each([
    "package/dist/p2d/resvg.wasm",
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

describe("checkThirdPartyLicenses", () => {
  it.each([
    ["path2draw (MIT)", "MIT License\nPermission is hereby granted..."],
    ["foo (Apache-2.0)", "Apache License, Version 2.0"],
    ["bar (BSD-2-Clause)", "Redistribution and use in source and binary forms..."],
    ["baz (BSD-3-Clause)", "Redistribution and use in source and binary forms..."],
    ["qux (BSD)", "BSD License"],
    ["isc-pkg (ISC)", "ISC License"],
  ])("allows permissive license section: %s", (header, body) => {
    expect(checkThirdPartyLicenses(section(header, body))).toEqual([]);
  });

  it.each([
    ["@resvg/resvg-wasm (MPL-2.0)", "Licensed under the Mozilla Public License 2.0."],
    ["gpl-pkg (GPL-3.0)", "GNU General Public License v3"],
    ["lgpl-pkg (LGPL-2.1)", "GNU Lesser General Public License"],
    ["agpl-pkg (AGPL-3.0)", "GNU Affero General Public License"],
  ])("rejects copyleft license: %s", (header, body) => {
    const errors = checkThirdPartyLicenses(section(header, body));
    expect(errors.length).toBeGreaterThanOrEqual(1);
  });

  it("rejects copyleft text hidden inside a section labeled MIT", () => {
    const errors = checkThirdPartyLicenses(
      section("sneaky (MIT)", "Portions are licensed under MPL-2.0."),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("disallowed copyleft license");
  });

  it("rejects unknown or unapproved license headers", () => {
    expect(checkThirdPartyLicenses(section("other (Proprietary)", "All rights reserved"))).toEqual([
      "disallowed license in THIRD-PARTY-LICENSES section: other (Proprietary)",
    ]);
    expect(checkThirdPartyLicenses(section("no-paren", "MIT License"))).toEqual([
      "disallowed license in THIRD-PARTY-LICENSES section: no-paren",
    ]);
    expect(checkThirdPartyLicenses("empty file")).toEqual([
      "THIRD-PARTY-LICENSES has no package license sections",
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
          "package/dist/p2d/cli.js",
          "package/dist/p2d/index.html",
          "package/bin/p2d.js",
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
    bin: { p2d: "bin/p2d.js" },
    scripts: { prepack: "node scripts/p2d-assemble.mjs --check" },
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
