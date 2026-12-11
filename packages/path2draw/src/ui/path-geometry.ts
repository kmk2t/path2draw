export type Cmd = readonly [letter: string, ...numbers: number[]];

export interface BoxShape {
  readonly kind: "rect" | "roundRect" | "ellipse";
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

const COUNT: Readonly<Record<string, number>> = { M: 2, L: 2, Q: 4, C: 6, A: 7, Z: 0 };
const KINDS: Readonly<Record<string, BoxShape["kind"]>> = {
  MLLLZ: "rect",
  MLALALALAZ: "roundRect",
  MAAZ: "ellipse",
};
const SAME_WITHIN = 0.02;

const near = (a: number, b: number) => Math.abs(a - b) < SAME_WITHIN;

export function parsePath(d: string): Cmd[] | null {
  const list: Cmd[] = [];
  for (const [, letter = "", rest = ""] of d.matchAll(/([MLQCAZ])([^MLQCAZ]*)/g)) {
    const numbers = rest
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (numbers.length !== COUNT[letter] || !numbers.every(Number.isFinite)) return null;
    list.push([letter, ...numbers]);
  }
  return list.length ? list : null;
}

const round = (n: number) => Number(n.toFixed(2)) || 0;

export function serializePath(commands: readonly Cmd[]): string {
  return commands.map(([letter, ...numbers]) => letter + numbers.map(round).join(" ")).join("");
}

export function detectBoxShape(commands: readonly Cmd[]): BoxShape | null {
  const kind = KINDS[commands.map(([letter]) => letter).join("")];
  if (!kind) return null;
  const ends = commands.flatMap(([letter, ...n]) => (letter === "Z" ? [] : [n.slice(-2)]));
  const xs = ends.map(([x = 0]) => x);
  const ys = ends.map(([, y = 0]) => y);
  const [, rx = 0, ry = 0] = commands.find(([letter]) => letter === "A") ?? [];
  const x = Math.min(...xs);
  const width = Math.max(...xs) - x;
  const y = kind === "ellipse" ? (ys[0] ?? 0) - ry : Math.min(...ys);
  const height = kind === "ellipse" ? 2 * ry : Math.max(...ys) - y;
  const radius = kind === "roundRect" ? rx : 0;
  const again = buildBoxPath(kind, x, y, width, height, radius);
  const fits =
    width > SAME_WITHIN &&
    height > SAME_WITHIN &&
    (kind === "rect" || rx >= SAME_WITHIN) &&
    again.length === commands.length &&
    again.every((cmd, i) =>
      cmd.every((v, j) =>
        j ? near(v as number, commands[i]?.[j] as number) : v === commands[i]?.[0],
      ),
    );
  return fits ? { kind, x, y, width, height, radius } : null;
}

export function buildBoxPath(
  kind: BoxShape["kind"],
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 0,
): Cmd[] {
  const [right, bottom] = [x + w, y + h];
  if (kind === "ellipse") {
    const arc = (to: number) => ["A", w / 2, h / 2, 0, 0, 1, to, y + h / 2] as const;
    return [["M", right, y + h / 2], arc(x), arc(right), ["Z"]];
  }
  if (kind === "rect" || radius <= 0) {
    return [["M", x, y], ["L", right, y], ["L", right, bottom], ["L", x, bottom], ["Z"]];
  }
  const r = Math.min(radius, w / 2, h / 2);
  const arc = (px: number, py: number) => ["A", r, r, 0, 0, 1, px, py] as const;
  return [
    ["M", x + r, y],
    ["L", right - r, y],
    arc(right, y + r),
    ["L", right, bottom - r],
    arc(right - r, bottom),
    ["L", x + r, bottom],
    arc(x, bottom - r),
    ["L", x, y + r],
    arc(x + r, y),
    ["Z"],
  ];
}

export function scalePath(
  commands: readonly Cmd[],
  ox: number,
  oy: number,
  sx: number,
  sy: number,
): Cmd[] {
  const px = (x: number) => ox + (x - ox) * sx;
  const py = (y: number) => oy + (y - oy) * sy;
  return commands.map(([letter, ...n]): Cmd => {
    if (letter !== "A") return [letter, ...n.map((v, i) => (i % 2 ? py(v) : px(v)))];
    const [rx = 0, ry = 0, turn = 0, large = 0, sweep = 0, x = 0, y = 0] = n;
    const cos = Math.cos((turn * Math.PI) / 180);
    const sin = Math.sin((turn * Math.PI) / 180);
    const [p, q, r, s] = [sx * rx * cos, -sx * ry * sin, sy * rx * sin, sy * ry * cos];
    const a = p * p + q * q;
    const b = p * r + q * s;
    const c = r * r + s * s;
    const root = Math.hypot(a - c, 2 * b);
    const [big, small] = [(a + c + root) / 2, Math.max((a + c - root) / 2, 0)];
    if (small <= big * 1e-24) return ["L", px(x), py(y)];
    return [
      "A",
      Math.sqrt(big),
      Math.sqrt(small),
      (Math.atan2(2 * b, a - c) * 90) / Math.PI,
      large,
      sweep,
      px(x),
      py(y),
    ];
  });
}

export function canToggleClosed(commands: readonly Cmd[]): boolean {
  const body = commands
    .map(([letter]) => letter)
    .join("")
    .replace(/Z$/, "");
  return (
    /^M[LQC]+$/.test(body) && (body.length > 2 || /[QC]/.test(body)) && !detectBoxShape(commands)
  );
}

export function toggleClosedPath(commands: readonly Cmd[]): Cmd[] | null {
  if (!canToggleClosed(commands)) return null;
  return commands.at(-1)?.[0] === "Z" ? commands.slice(0, -1) : [...commands, ["Z"]];
}

const shift = (cmd: Cmd, at: number, dx: number, dy: number): Cmd =>
  cmd.map((v, i) =>
    i === at ? (v as number) + dx : i === at + 1 ? (v as number) + dy : v,
  ) as unknown as Cmd;

export function moveAnchor(
  commands: readonly Cmd[],
  index: number,
  x: number,
  y: number,
): Cmd[] | null {
  const here = commands[index];
  if (!here || !"MLQCA".includes(here[0])) return null;
  const [dx, dy] = [x - (here.at(-2) as number), y - (here.at(-1) as number)];
  let start = index;
  while (start > 0 && commands[start]?.[0] !== "M") start--;
  let end = index;
  while (commands[end + 1] && !"MZ".includes((commands[end + 1] as Cmd)[0])) end++;
  const [sx, sy, ex, ey] = [commands[start], commands[end]].flatMap(
    (c) => c?.slice(-2) as number[],
  );
  const joined =
    commands[end + 1]?.[0] === "Z" &&
    end > start &&
    near(sx as number, ex as number) &&
    near(sy as number, ey as number);
  const moved = new Set(joined && (index === start || index === end) ? [start, end] : [index]);
  return commands.map((cmd, i): Cmd => {
    const curve = cmd[0] === "C";
    let next = moved.has(i) ? shift(cmd, cmd.length - 2, dx, dy) : cmd;
    if (curve && moved.has(i)) next = shift(next, 3, dx, dy);
    if (curve && moved.has(i - 1)) next = shift(next, 1, dx, dy);
    return next;
  });
}

export function moveControl(
  commands: readonly Cmd[],
  index: number,
  control: 1 | 2,
  x: number,
  y: number,
): Cmd[] | null {
  const cmd = commands[index];
  const letter = cmd?.[0];
  const at =
    letter === "C" ? control * 2 - 1 : control === 1 && (letter === "Q" || letter === "A") ? 1 : 0;
  if (!cmd || !at || (letter === "A" && !(x > 0 && y > 0))) return null;
  return commands.map(
    (c, i): Cmd =>
      i === index ? (c.map((v, j) => (j === at ? x : j === at + 1 ? y : v)) as unknown as Cmd) : c,
  );
}
