import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { type Format, savePathProblem } from "./args.ts";

export interface Written {
  png?: string;
  svg?: string;
}

export async function writeOutputs(
  svg: string,
  png: Uint8Array | undefined,
  save: string,
  format: Format,
): Promise<Written> {
  const problem = savePathProblem(save);
  if (problem !== undefined) throw new Error(`The save path ${problem}`);
  const base = resolve(save);
  const paths: Written = {};
  if (format !== "svg") paths.png = `${base}.png`;
  if (format !== "png") paths.svg = `${base}.svg`;
  if (paths.png !== undefined && png === undefined) {
    throw new Error("PNG data is required");
  }
  await mkdir(dirname(base), { recursive: true });
  if (paths.png !== undefined && png !== undefined) await writeFile(paths.png, png);
  if (paths.svg !== undefined) await writeFile(paths.svg, svg);
  return paths;
}
