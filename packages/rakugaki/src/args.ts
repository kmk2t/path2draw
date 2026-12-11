import {
  DEFAULT_NAME,
  DEFAULT_TIMEOUT_SEC,
  MAX_COLORS,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SIZE,
  MAX_TIMEOUT_SEC,
  MIN_SIZE,
} from "./options.ts";

export type Format = "png" | "svg" | "both";

export interface Options {
  timeoutSec: number;
  save: string | undefined;
  format: Format;
  size: { width: number; height: number } | undefined;
  colors: string[] | undefined;
  open: boolean;
  description: string | undefined;
  image: string | undefined;
  port: number;
  help: boolean;
  version: boolean;
}

export type ParseResult = { ok: true; options: Options } | { ok: false; message: string };

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function parseColors(value: string | undefined): string[] | undefined {
  const colors = (value ?? "").split(",").map((color) => color.trim().toLowerCase());
  const valid =
    colors.length <= MAX_COLORS &&
    colors.every((color) => HEX_COLOR.test(color)) &&
    new Set(colors).size === colors.length;
  return valid ? colors : undefined;
}

export const FORMATS: readonly Format[] = ["png", "svg", "both"];

const isFormat = (value: string | undefined): value is Format =>
  value !== undefined && (FORMATS as readonly string[]).includes(value);

export const REMOVED: Readonly<Record<string, string>> = {
  "--lan":
    "--lan was removed: p2d always listens on the local network and prints one url= that this computer and a phone can open. Drop --lan",
  "--host":
    "--host was removed: p2d prints the first local network address it finds in url=. Drop --host",
  "--out":
    "--out was removed: use --save <folder>/drawing, which is the folder and the file name in one (for example --out ./out is now --save ./out/drawing)",
  "--name":
    "--name was removed: use --save <folder>/<name>, which is the folder and the file name in one (for example --save ./out/login)",
};

// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it rejects
const CONTROL = /[\u0000-\u001f\u007f]/;

export function savePathProblem(path: string): string | undefined {
  if (path.trim() === "") return "needs a path";
  if (CONTROL.test(path)) return "must not have a control character";
  if (/[\\/]$/.test(path)) {
    return `ends with a folder separator, so it has no file name (for example ${path}${DEFAULT_NAME})`;
  }
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  if (name === "." || name === "..") return `ends with "${name}", which is not a file name`;
  if (name.startsWith(".")) return 'has a file name that starts with "." (it would be hidden)';
  if (name !== name.trim() || name.endsWith(".")) {
    return "has a file name that starts or ends with a space, or ends with a dot";
  }
  if ([...name].length > MAX_NAME_LENGTH) {
    return `has a file name of more than ${MAX_NAME_LENGTH} characters`;
  }
  if (/\.(png|svg)$/i.test(name)) {
    return "must not have the extension: give the name without .png or .svg (p2d adds it)";
  }
  return undefined;
}

export function parseArgs(argv: readonly string[]): ParseResult {
  const options: Options = {
    timeoutSec: DEFAULT_TIMEOUT_SEC,
    save: undefined,
    format: "png",
    size: undefined,
    colors: undefined,
    open: false,
    description: undefined,
    image: undefined,
    port: 0,
    help: false,
    version: false,
  };
  const args = [...argv];
  while (args.length > 0) {
    const arg = args.shift() as string;
    switch (arg) {
      case "-h":
      case "--help":
        options.help = true;
        break;
      case "-v":
      case "--version":
        options.version = true;
        break;
      case "--open":
        options.open = true;
        break;
      case "--description":
      case "--message": {
        const value = args.shift();
        if (value === undefined || value.trim() === "") {
          return { ok: false, message: `${arg} needs some text` };
        }
        if ([...value].length > MAX_MESSAGE_LENGTH) {
          return {
            ok: false,
            message: `${arg} must be ${MAX_MESSAGE_LENGTH} characters or fewer`,
          };
        }
        options.description = value;
        break;
      }
      case "--save": {
        const value = args.shift();
        if (value === undefined) return { ok: false, message: "--save needs a path" };
        const problem = savePathProblem(value);
        if (problem !== undefined) return { ok: false, message: `--save ${problem}` };
        options.save = value;
        break;
      }
      case "--format": {
        const value = args.shift();
        if (!isFormat(value)) {
          return { ok: false, message: "--format must be png, svg or both" };
        }
        options.format = value;
        break;
      }
      case "--size": {
        const value = args.shift();
        const m = value === undefined ? null : /^(\d+)x(\d+)$/.exec(value);
        const width = Number(m?.[1]);
        const height = Number(m?.[2]);
        if (
          !m ||
          !(width >= MIN_SIZE && width <= MAX_SIZE && height >= MIN_SIZE && height <= MAX_SIZE)
        ) {
          return {
            ok: false,
            message: `--size must be <width>x<height>, such as 1280x960, with each from ${MIN_SIZE} to ${MAX_SIZE}`,
          };
        }
        options.size = { width, height };
        break;
      }
      case "--colors": {
        const colors = parseColors(args.shift());
        if (!colors) {
          return {
            ok: false,
            message: `--colors must be 1 to ${MAX_COLORS} different colors as #rgb or #rrggbb with commas between them, such as "#111111,#c81e1e,#1d4ed8"`,
          };
        }
        options.colors = colors;
        break;
      }
      case "--port": {
        const value = args.shift();
        const n = value === undefined || !/^\d+$/.test(value) ? Number.NaN : Number(value);
        if (!(n >= 1 && n <= 65_535)) {
          return { ok: false, message: "--port must be between 1 and 65535" };
        }
        options.port = n;
        break;
      }
      case "--timeout": {
        const value = args.shift();
        if (value === undefined || !/^\d+(\.\d+)?$/.test(value)) {
          return { ok: false, message: "--timeout needs a number of seconds" };
        }
        const n = Number(value);
        if (!(n >= 1 && n <= MAX_TIMEOUT_SEC)) {
          return { ok: false, message: `--timeout must be between 1 and ${MAX_TIMEOUT_SEC}` };
        }
        options.timeoutSec = n;
        break;
      }
      case "--image": {
        const value = args.shift();
        if (!value) return { ok: false, message: "--image needs a file" };
        options.image = value;
        break;
      }
      default: {
        const removed = Object.hasOwn(REMOVED, arg) ? REMOVED[arg] : undefined;
        if (removed !== undefined) return { ok: false, message: removed };
        return {
          ok: false,
          message: arg.startsWith("-") ? `Unknown option: ${arg}` : `Unexpected argument: ${arg}`,
        };
      }
    }
  }
  if (options.image !== undefined && options.size !== undefined) {
    return {
      ok: false,
      message: "--size and --image cannot be used together: the drawing gets the picture's size",
    };
  }
  return { ok: true, options };
}
