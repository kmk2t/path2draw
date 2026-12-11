export const MAX_MESSAGE_LENGTH = 200;
export const MAX_NAME_LENGTH = 100;
export const DEFAULT_NAME = "drawing";
export const MIN_SIZE = 100;
export const MAX_SIZE = 4000;
export const MAX_COLORS = 8;
export const DEFAULT_TIMEOUT_SEC = 600;
export const MAX_TIMEOUT_SEC = 86_400;

export interface ReadmeCell {
  en: string;
  ja: string;
}

export interface OptionText {
  names: readonly string[];
  value?: string;
  helpLines: readonly string[];
  readme: ReadmeCell;
}

export const flagsOf = ({ names, value }: OptionText): string =>
  value === undefined ? names.join(", ") : `${names.join(", ")} ${value}`;

export const OPTIONS: readonly OptionText[] = [
  {
    names: ["--description"],
    value: "<text>",
    helpLines: [
      `Text shown at the top of the screen, such as what to draw (up to ${MAX_MESSAGE_LENGTH} characters).`,
      "The older name --message still works",
    ],
    readme: {
      en: `Text shown at the top of the drawing page, such as what to draw (up to ${MAX_MESSAGE_LENGTH} characters; longer text is rejected with exit code 2). The older name \`--message\` still works.`,
      ja: `描画ページの上に出す文章（描いてほしいものなど。${MAX_MESSAGE_LENGTH} 文字まで。超えると終了コード 2）。古い名前の \`--message\` も使えます。`,
    },
  },
  {
    names: ["--image"],
    value: "<file>",
    helpLines: [
      "PNG or JPEG: the base picture to draw on. The drawing gets its size;",
      "png= has the picture under the marks",
    ],
    readme: {
      en: "A PNG or JPEG to draw on, such as a screenshot. The drawing gets its size, and `png=` has the picture under the marks. Not with `--size` (exit code 2).",
      ja: "描く下地にする PNG か JPEG（スクショなど）。絵は画像の大きさになり、`png=` は画像に書き込みを重ねたもの。`--size` とは使えない（終了コード 2）。",
    },
  },
  {
    names: ["--size"],
    value: "<WxH>",
    helpLines: [
      `Size of the drawing, such as 1280x960, from ${MIN_SIZE} to ${MAX_SIZE} on each side`,
      "(not with --image). Without it, the paper starts at 1280x960 and the person can",
      "swap its sides or type another size on the page; png= has the size they chose.",
      "A size bigger than 1280x960 (960x1280 when it is taller than wide)",
      "is not shrunk to fit: it scrolls, up and down and sideways.",
    ],
    readme: {
      en: `Fixes the size: ${MIN_SIZE}–${MAX_SIZE} per side, such as \`1280x960\`. Otherwise the person can change it on the page. Lines and erasers scale to it. Above 1280x960 (960x1280 if taller), the page scrolls both ways.`,
      ja: `絵の大きさを固定する。\`1280x960\` のように指定し、各辺 ${MIN_SIZE}〜${MAX_SIZE}。指定しないと紙は 1280x960 で始まり、描く人が画面で変えられる。線と消しゴムはこの大きさに合わせて拡大縮小される（上限は基準の紙の大きさ）。1280x960（縦長なら 960x1280）より大きいと、縮めずに縦横にスクロールする。`,
    },
  },
  {
    names: ["--colors"],
    value: "<list>",
    helpLines: [
      "The colors to pick from, as #rgb or #rrggbb with commas between them, such as",
      `"#111111,#c81e1e,#1d4ed8" (1 to ${MAX_COLORS} colors). Lines start in the first one.`,
      "(default: black, red, blue and green; red at the start with --image)",
    ],
    readme: {
      en: `The colors to pick from (1 to ${MAX_COLORS}), as \`#rgb\` or \`#rrggbb\` with commas between them: \`"#111111,#c81e1e,#1d4ed8"\`. Lines start in the first. Default: black, red, blue, green (red first with \`--image\`).`,
      ja: `選べる色。\`#rgb\` か \`#rrggbb\` をカンマで区切る（\`"#111111,#c81e1e,#1d4ed8"\` のように 1〜${MAX_COLORS} 色）。線は先頭の色で始まる。既定: 黒・赤・青・緑（\`--image\` のときは赤で始まる）。`,
    },
  },
  {
    names: ["--format"],
    value: "<f>",
    helpLines: ["png (default), svg or both: which files to write"],
    readme: {
      en: "`png` (the default), `svg` or `both`: which files to write. Standard output lists the files that were written.",
      ja: "`png`（既定）、`svg`、`both`: 書くファイル。標準出力には、書いたファイルが並ぶ。",
    },
  },
  {
    names: ["--save"],
    value: "<path>",
    helpLines: [
      "Where to write, folder and file name in one, without the extension:",
      "--save ./out/login writes ./out/login.png (and login.svg)",
      `(default: $TMPDIR/p2d/<yyyyMMdd-HHmmss>/${DEFAULT_NAME})`,
    ],
    readme: {
      en: `Where to write: the folder and the file name in one, without the extension (\`--save ./out/login\` writes \`./out/login.png\`). The folders are made. Default: \`$TMPDIR/p2d/<yyyyMMdd-HHmmss>/${DEFAULT_NAME}\`.`,
      ja: `書き込む先。フォルダとファイル名を 1 つにしたもので、拡張子はなし。\`--save ./out/login\` は \`./out/login.png\`（と \`./out/login.svg\`）を書く。フォルダは作られる。既定: \`$TMPDIR/p2d/<yyyyMMdd-HHmmss>/${DEFAULT_NAME}\`。`,
    },
  },
  {
    names: ["--open"],
    helpLines: ["Open the URL in this computer's default browser"],
    readme: {
      en: "Open the page in this computer's default browser.",
      ja: "この PC の既定のブラウザでページを開く。",
    },
  },
  {
    names: ["--port"],
    value: "<n>",
    helpLines: ["Port (default: a free port)"],
    readme: {
      en: "The port to listen on (default: any free port).",
      ja: "待ち受けるポート（既定: 空いているポート）。",
    },
  },
  {
    names: ["--timeout"],
    value: "<sec>",
    helpLines: [
      `How long to wait (default ${DEFAULT_TIMEOUT_SEC}, max ${MAX_TIMEOUT_SEC}). Exit code 124 when it runs out`,
    ],
    readme: {
      en: `How long to wait for the drawing (default ${DEFAULT_TIMEOUT_SEC}, maximum ${MAX_TIMEOUT_SEC}). Exits with code 124 when time runs out.`,
      ja: `絵を待つ時間（既定 ${DEFAULT_TIMEOUT_SEC}、最大 ${MAX_TIMEOUT_SEC}）。時間切れは終了コード 124。`,
    },
  },
  {
    names: ["-h", "--help"],
    helpLines: ["Show this help"],
    readme: {
      en: "Show the help.",
      ja: "ヘルプを出す。",
    },
  },
  {
    names: ["-v", "--version"],
    helpLines: ["Show the version"],
    readme: {
      en: "Show the version.",
      ja: "版を出す。",
    },
  },
];

export interface ExitCodeText {
  code: number;
  help: string;
  readme: ReadmeCell;
}

export const EXIT_CODES: readonly ExitCodeText[] = [
  { code: 0, help: "received", readme: { en: "A drawing was received.", ja: "絵を受け取った。" } },
  {
    code: 1,
    help: "failed (port in use, cannot write, invalid SVG, ...)",
    readme: {
      en: "Failed (port in use, cannot write, invalid SVG, ...).",
      ja: "失敗（ポートが使えない・書き込めない・SVG が不正など）。",
    },
  },
  { code: 2, help: "bad arguments", readme: { en: "Bad arguments.", ja: "引数の誤り。" } },
  {
    code: 3,
    help: "the user pressed Cancel",
    readme: {
      en: "The user pressed **Cancel**.",
      ja: "ユーザーが **Cancel** を押した。",
    },
  },
  {
    code: 124,
    help: "timed out",
    readme: {
      en: "Timed out; nothing was saved.",
      ja: "時間切れ。何も保存していない。",
    },
  },
  {
    code: 130,
    help: "interrupted (SIGINT, SIGTERM)",
    readme: {
      en: "Interrupted (SIGINT or SIGTERM).",
      ja: "中断（SIGINT・SIGTERM）。",
    },
  },
];

const INTRO = `  Asks a person for a drawing. Prints a URL to stderr, waits until they draw and press Done,
  then writes the drawing (${DEFAULT_NAME}.png by default) and prints png=, svg= and strokes= to stdout
  (only the files that were written, and strokes=).

  The URL works on this computer and on a phone on the same network: p2d always listens on the
  local network (on 127.0.0.1 only when it finds no network address). It is not encrypted, and
  anyone on the same network who knows the URL can open it until the drawing is sent.`;

const FLAGS_WIDTH = 15;
const TEXT_INDENT = " ".repeat(2 + FLAGS_WIDTH + 2);

function optionLines(option: OptionText): string[] {
  const flags = flagsOf(option);
  const [first = "", ...rest] = option.helpLines;
  const head =
    flags.length > FLAGS_WIDTH
      ? [`  ${flags}`, `${TEXT_INDENT}${first}`]
      : [`  ${flags.padEnd(FLAGS_WIDTH)}  ${first}`];
  return [...head, ...rest.map((line) => `${TEXT_INDENT}${line}`)];
}

export const USAGE = `Usage: p2d [options]

${INTRO}

${OPTIONS.flatMap(optionLines).join("\n")}

Exit codes:
${EXIT_CODES.map(({ code, help }) => `  ${String(code).padEnd(5)}${help}`).join("\n")}
`;
