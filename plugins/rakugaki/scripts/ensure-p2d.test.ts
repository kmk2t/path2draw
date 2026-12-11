import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const plugin = new URL("../", import.meta.url).pathname;
const script = new URL("./ensure-p2d.sh", import.meta.url).pathname;
const PINNED = "1.2.3";
const LATEST = "4.5.6";
const TOOLS = [
  "bash",
  "cat",
  "chmod",
  "date",
  "dirname",
  "env",
  "find",
  "grep",
  "head",
  "mkdir",
  "rmdir",
  "sed",
  "sleep",
  "tail",
  "touch",
];

let dir: string;
let bin: string;
let data: string;
let pinnedRoot: string;

function which(name: string): string {
  const found = spawnSync("/bin/sh", ["-c", `command -v ${name}`], { encoding: "utf8" });
  const path = found.stdout.trim();
  if (!path.startsWith("/")) throw new Error(`${name} is not on PATH`);
  return path;
}

function fake(name: string, body: string) {
  const path = join(bin, name);
  writeFileSync(path, `#!${which("bash")}\n${body}\n`);
  chmodSync(path, 0o755);
}

function fakeP2d(v: string) {
  fake("p2d", `echo ${v}`);
}

interface FakePmOptions {
  exitCode?: number;
  sleepSeconds?: number;
  globalBin?: string;
  latest?: string;
}

function fakePm(
  name: "pnpm" | "npm",
  { exitCode = 0, sleepSeconds = 0, globalBin = bin, latest = LATEST }: FakePmOptions = {},
) {
  fake(
    name,
    `if [ "$1 $2" = "bin -g" ]; then echo "${globalBin}"; exit 0; fi
if [ "$1" = view ]; then
  printf '%s\\n' "$@" > "${dir}/${name}-view-args"
  if env | grep -q '^npm_config_registry=https://registry.npmjs.org/$'; then echo yes > "${dir}/${name}-view-registry"; fi
  echo "${latest}"
  exit 0
fi
printf '%s\\n' "$@" > "${dir}/${name}-args"
pwd > "${dir}/${name}-cwd"
if env | grep -q '^npm_config_registry=https://registry.npmjs.org/$'; then echo yes > "${dir}/${name}-registry"; fi
echo "${name} output"
sleep ${sleepSeconds}
[ ${exitCode} = 0 ] || exit ${exitCode}
for a in "$@"; do
  case "$a" in path2draw@*) v=\${a#path2draw@} ;; esac
done
printf '#!/bin/sh\\necho %s\\n' "$v" > "${bin}/p2d"
chmod +x "${bin}/p2d"`,
  );
}

function runHook(root = pinnedRoot) {
  const started = Date.now();
  const result = spawnSync(join(dir, "tools/bash"), [script], {
    encoding: "utf8",
    timeout: 10_000,
    env: {
      PATH: `${bin}:${join(dir, "tools")}`,
      HOME: dir,
      CLAUDE_PLUGIN_ROOT: root,
      CLAUDE_PLUGIN_DATA: data,
    },
  });
  return { ...result, ms: Date.now() - started };
}

const log = () =>
  existsSync(join(data, "ensure-p2d.log"))
    ? readFileSync(join(data, "ensure-p2d.log"), "utf8")
    : "";

async function waitForEnd() {
  const end = /installed;|not installed|failed with exit code/;
  for (let i = 0; i < 200; i++) {
    if (end.test(log()) && !existsSync(join(data, "ensure-p2d.lock"))) return log();
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`the install did not end:\n${log()}`);
}

const read = (name: string) =>
  existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : undefined;

const p2dVersion = () =>
  spawnSync(join(bin, "p2d"), ["--version"], { encoding: "utf8" }).stdout.trim();

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "ensure-p2d-"));
  bin = join(dir, "bin");
  data = join(dir, "data");
  pinnedRoot = join(dir, "pinned-plugin");
  mkdirSync(bin);
  mkdirSync(join(dir, "tools"));
  mkdirSync(join(pinnedRoot, ".claude-plugin"), { recursive: true });
  writeFileSync(
    join(pinnedRoot, ".claude-plugin/plugin.json"),
    `{\n  "name": "rakugaki",\n  "version": "${PINNED}"\n}\n`,
  );
  for (const tool of TOOLS) symlinkSync(which(tool), join(dir, "tools", tool));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("with a version in plugin.json", () => {
  it("does nothing when p2d is already at the version of the plugin", () => {
    fakeP2d(PINNED);
    fakePm("pnpm");
    const r = runHook();
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toBe("");
    expect(read("pnpm-args")).toBeUndefined();
    expect(log()).toBe("");
  });

  it.each([
    ["missing", undefined],
    ["at another version", "0.0.1"],
  ])("installs the version of the plugin with pnpm when p2d is %s", async (_, had) => {
    if (had) fakeP2d(had);
    fakePm("pnpm");
    fakePm("npm");
    const r = runHook();
    expect(r.status).toBe(0);
    const text = await waitForEnd();
    expect(read("pnpm-args")).toBe(`add\n-g\npath2draw@${PINNED}\n--ignore-scripts\n`);
    expect(read("pnpm-view-args")).toBeUndefined();
    expect(read("pnpm-registry")).toBe("yes\n");
    expect(read("pnpm-cwd")).toBe(`${data}\n`);
    expect(read("npm-args")).toBeUndefined();
    expect(p2dVersion()).toBe(PINNED);
    expect(text).toContain(`installed; p2d --version: ${PINNED}`);
    expect(text).toContain("pnpm output");
  });

  it("uses npm when there is no pnpm", async () => {
    fakePm("npm");
    expect(runHook().status).toBe(0);
    await waitForEnd();
    expect(read("npm-args")).toBe(`install\n-g\npath2draw@${PINNED}\n--ignore-scripts\n`);
    expect(read("npm-registry")).toBe("yes\n");
    expect(p2dVersion()).toBe(PINNED);
  });

  it("uses npm when the global bin folder of pnpm is not on PATH", async () => {
    fakePm("pnpm", { globalBin: join(dir, "pnpm-global") });
    fakePm("npm");
    expect(runHook().status).toBe(0);
    await waitForEnd();
    expect(read("pnpm-args")).toBeUndefined();
    expect(read("npm-args")).toBe(`install\n-g\npath2draw@${PINNED}\n--ignore-scripts\n`);
  });

  it("returns at once while the install runs in the background", async () => {
    fakePm("pnpm", { sleepSeconds: 2 });
    const r = runHook();
    expect(r.status).toBe(0);
    expect(r.ms).toBeLessThan(1500);
    await waitForEnd();
    expect(p2dVersion()).toBe(PINNED);
  });

  it("returns 0 and frees the lock when the install fails", async () => {
    fakePm("pnpm", { exitCode: 1 });
    expect(runHook().status).toBe(0);
    expect(await waitForEnd()).toContain("failed with exit code 1");
    expect(existsSync(join(bin, "p2d"))).toBe(false);
    expect(existsSync(join(data, "ensure-p2d.lock"))).toBe(false);
  });

  it("installs nothing when there is neither pnpm nor npm", async () => {
    expect(runHook().status).toBe(0);
    expect(await waitForEnd()).toContain(
      "neither pnpm (with its global bin folder on PATH) nor npm",
    );
  });

  it("needs no gh and no token", async () => {
    fake("gh", `touch "${dir}/gh-ran"; exit 1`);
    fakePm("npm");
    expect(runHook().status).toBe(0);
    await waitForEnd();
    expect(read("gh-ran")).toBeUndefined();
    expect(p2dVersion()).toBe(PINNED);
  });

  it("skips while another install holds the lock", () => {
    fakePm("pnpm");
    mkdirSync(join(data, "ensure-p2d.lock"), { recursive: true });
    expect(runHook().status).toBe(0);
    expect(log()).toContain("another install is running");
    expect(read("pnpm-args")).toBeUndefined();
  });
});

describe("the plugin on main, with no version in plugin.json", () => {
  it("has no version: a release's version comes from its tag", () => {
    const json = JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json"), "utf8"));
    expect(json.version).toBeUndefined();
  });

  it.each([
    ["missing", undefined],
    ["at an older version", "0.0.1"],
  ])("installs the latest version when p2d is %s", async (_, had) => {
    if (had) fakeP2d(had);
    fakePm("pnpm");
    const r = runHook(plugin);
    expect(r.status).toBe(0);
    const text = await waitForEnd();
    expect(read("pnpm-view-args")).toBe("view\npath2draw\nversion\n");
    expect(read("pnpm-view-registry")).toBe("yes\n");
    expect(read("pnpm-args")).toBe(`add\n-g\npath2draw@${LATEST}\n--ignore-scripts\n`);
    expect(p2dVersion()).toBe(LATEST);
    expect(text).toContain(`installed; p2d --version: ${LATEST}`);
  });

  it("does not install again when p2d is at the latest version, and does not look again within the hour", async () => {
    fakeP2d(LATEST);
    fakePm("npm");
    expect(runHook(plugin).status).toBe(0);
    expect(await waitForEnd()).toContain(
      `p2d ${LATEST} is the latest version; not installed again`,
    );
    expect(read("npm-args")).toBeUndefined();

    fakePm("npm", { latest: "9.9.9" });
    expect(runHook(plugin).status).toBe(0);
    await new Promise((r) => setTimeout(r, 300));
    expect(read("npm-args")).toBeUndefined();
    expect(log().match(/is the latest version/g)).toHaveLength(1);

    const hourAgo = new Date(Date.now() - 61 * 60_000);
    utimesSync(join(data, "ensure-p2d.checked"), hourAgo, hourAgo);
    expect(runHook(plugin).status).toBe(0);
    for (let i = 0; i < 200 && !/installed; p2d --version: 9\.9\.9/.test(log()); i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(read("npm-args")).toBe("install\n-g\npath2draw@9.9.9\n--ignore-scripts\n");
  });

  it("installs nothing when the latest version cannot be read", async () => {
    fakePm("pnpm", { latest: "" });
    expect(runHook(plugin).status).toBe(0);
    expect(await waitForEnd()).toContain("could not read the latest version");
    expect(read("pnpm-args")).toBeUndefined();
    expect(existsSync(join(data, "ensure-p2d.checked"))).toBe(false);
  });
});
