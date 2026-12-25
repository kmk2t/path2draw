import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const docs = join(root, "packages/path2draw/docs");
const out = join(root, "demo/.doc-code");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let count = 0;
for (const name of readdirSync(docs).filter((file) => file.endsWith(".md"))) {
  const text = readFileSync(join(docs, name), "utf8");
  for (const [, code] of text.matchAll(/^ *```ts\n([\s\S]*?)^ *```$/gm)) {
    count += 1;
    writeFileSync(join(out, `${name.slice(0, -3)}-${count}.ts`), code ?? "");
  }
}
if (count === 0) throw new Error(`no ts block in ${docs}`);

writeFileSync(
  join(out, "anthropic-sdk-stub.d.ts"),
  `declare module "@anthropic-ai/sdk" {
  export default class Anthropic {
    beta: { messages: { create(body: Record<string, unknown>): Promise<unknown> } };
  }
}
`,
);
writeFileSync(
  join(out, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      target: "ES2023",
      lib: ["ES2023", "DOM"],
      module: "ESNext",
      moduleDetection: "force",
      moduleResolution: "Bundler",
      strict: true,
      noUncheckedIndexedAccess: true,
      skipLibCheck: true,
      noEmit: true,
      types: [],
      // The validator of the example of format.md, installed for the tests of the package
      paths: {
        "ajv/dist/2020.js": [join(root, "packages/path2draw/node_modules/ajv/dist/2020.d.ts")],
      },
    },
    include: ["*.ts"],
  }),
);

try {
  execFileSync(join(root, "node_modules/.bin/tsc"), ["-p", out], { stdio: "inherit" });
} catch {
  console.error("A code block of a guide does not type-check (the file name says which guide).");
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
console.log(`${count} code blocks of the guides type-check.`);
