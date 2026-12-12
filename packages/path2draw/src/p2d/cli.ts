import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "./args.ts";
import { createHandler, MAX_BODY_BYTES, MAX_IMAGE_BODY_BYTES, newToken } from "./handler.ts";
import { startServer } from "./http.ts";
import { ImageError, type ImageFile, readImage } from "./image.ts";
import { DEFAULT_NAME, USAGE } from "./options.ts";
import { type Written, writeOutputs } from "./output.ts";

export interface CliIO {
  stdout(text: string): void;
  stderr(text: string): void;
  version: string;
  loadHtml(): Promise<string>;
  lanAddresses?(): string[];
  /** Opens the URL in the default browser. Gets the URL and nothing else */
  openUrl?(url: string): Promise<void>;
  onInterrupt?(listener: () => void): () => void;
  now?(): Date;
}

type Outcome =
  | { written: Written; strokes: number }
  | Error
  | "timeout"
  | "interrupted"
  | "cancelled";

const pad = (n: number) => String(n).padStart(2, "0");

export function stamp(d: Date): string {
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

export function lanAddresses(): string[] {
  const found: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")) {
        found.push(a.address);
      }
    }
  }
  const isPrivate = (a: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
  return [...found.filter(isPrivate), ...found.filter((a) => !isPrivate(a))];
}

/** 0 received, 1 failed, 2 bad arguments, 3 cancelled, 124 timed out, 130 interrupted */
export async function main(argv: readonly string[], io: CliIO): Promise<number> {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    io.stderr(`${parsed.message}\n\n${USAGE}`);
    return 2;
  }
  const { options } = parsed;
  if (options.help) {
    io.stdout(USAGE);
    return 0;
  }
  if (options.version) {
    io.stdout(`${io.version}\n`);
    return 0;
  }

  let image: ImageFile | undefined;
  if (options.image !== undefined) {
    try {
      image = await readImage(options.image);
    } catch (e) {
      if (!(e instanceof ImageError)) throw e;
      io.stderr(`${e.message}\n`);
      return 2;
    }
  }

  const save =
    options.save ?? join(tmpdir(), "p2d", stamp((io.now ?? (() => new Date()))()), DEFAULT_NAME);

  try {
    const html = await io.loadHtml();
    const token = newToken();

    let finish: (outcome: Outcome) => void = () => {};
    const result = new Promise<Outcome>((resolve) => {
      finish = resolve;
    });

    const offInterrupt = io.onInterrupt?.(() => finish("interrupted"));
    const lan = (io.lanAddresses ?? lanAddresses)();
    const lanHost = lan[0];
    const hosts = ["localhost", "127.0.0.1", ...lan];

    const server = await startServer(
      {
        bind: lanHost === undefined ? "127.0.0.1" : "0.0.0.0",
        port: options.port,
        maxBodyBytes: image ? MAX_IMAGE_BODY_BYTES : MAX_BODY_BYTES,
      },
      (port) =>
        createHandler({
          token,
          html,
          allowedHosts: hosts.map((h) => `${h}:${port}`),
          message: options.description,
          image,
          size: options.size,
          colors: options.colors,
          lanUrl: lanHost === undefined ? undefined : `http://${lanHost}:${port}/?t=${token}`,
          requirePng: options.format !== "svg",
          cancel: () => finish("cancelled"),
          async accept(svg, strokes, png) {
            try {
              finish({ written: await writeOutputs(svg, png, save, options.format), strokes });
            } catch (e) {
              finish(e instanceof Error ? e : new Error(String(e)));
              throw e;
            }
          },
        }),
    );

    const localUrl = `http://127.0.0.1:${server.port}/?t=${token}`;
    const url = lanHost === undefined ? localUrl : `http://${lanHost}:${server.port}/?t=${token}`;
    io.stderr(`url=${url}\n`);
    if (lanHost === undefined) {
      io.stderr(
        "Note: no network address found, so only this computer can open url= (it listens on 127.0.0.1).\n",
      );
    } else {
      io.stderr(
        "Note: p2d listens on the local network, without encryption. Anyone on the same network who knows this URL can open it until the drawing is sent.\n",
      );
      if (image) io.stderr("Note: the picture from --image is served to that URL as well.\n");
    }
    io.stderr(
      `Open the URL in a browser, draw, and press Done. Exits after ${options.timeoutSec} seconds (exit code 124).\n`,
    );

    if (options.open) {
      try {
        if (!io.openUrl) throw new Error("not supported here");
        await io.openUrl(localUrl);
      } catch (e) {
        io.stderr(
          `Could not open the browser (${e instanceof Error ? e.message : String(e)}). Open the URL above by hand\n`,
        );
      }
    }

    const timer = setTimeout(() => finish("timeout"), options.timeoutSec * 1000);
    const outcome = await result;
    clearTimeout(timer);
    offInterrupt?.();
    // let the "ok" response reach the browser before closing
    await new Promise((r) => setTimeout(r, 50));
    await server.close();

    if (outcome === "timeout") {
      io.stderr(`Waited ${options.timeoutSec} seconds; nothing was sent\n`);
      return 124;
    }
    if (outcome === "cancelled") {
      io.stderr("Cancelled by the user\n");
      return 3;
    }
    if (outcome === "interrupted") {
      io.stderr("Interrupted\n");
      return 130;
    }
    if (outcome instanceof Error) {
      io.stderr(`Failed: ${outcome.message}\n`);
      return 1;
    }
    const { png, svg } = outcome.written;
    io.stdout(
      `${png === undefined ? "" : `png=${png}\n`}${svg === undefined ? "" : `svg=${svg}\n`}strokes=${outcome.strokes}\n`,
    );
    return 0;
  } catch (e) {
    io.stderr(`Failed: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
}
