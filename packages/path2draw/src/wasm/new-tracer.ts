import { bytesOf } from "./from-text.ts";
import TEXT from "./trace-bytes.ts";
import {
  type Cutout,
  cutOutInModule,
  type Pixels,
  type TracedShape,
  type TracerOptions,
  traceInModule,
} from "./trace-module.ts";

let compiled: Promise<WebAssembly.Module> | undefined;

function code(): Promise<WebAssembly.Module> {
  compiled ??= WebAssembly.compile(bytesOf(TEXT));
  return compiled;
}

export const traceShapes = async (
  pixels: Pixels,
  options: TracerOptions,
  signal?: AbortSignal,
): Promise<TracedShape[]> => traceInModule(await code(), pixels, options, signal);

/** The drawings on a sheet without the paper, from the main one */
export const cutOut = async (pixels: Pixels, signal?: AbortSignal): Promise<Cutout[]> =>
  cutOutInModule(await code(), pixels, signal);
