export type AbsoluteCommand = readonly [
  letter: "M" | "L" | "Q" | "C" | "A" | "Z",
  ...numbers: number[],
];

const ARITY: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

function tokens(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  let letter = "";
  let argument = 0;
  let i = 0;
  while (i < d.length) {
    const ch = d[i] as string;
    if (/[\s,]/.test(ch)) {
      i++;
    } else if (ch.toUpperCase() in ARITY) {
      out.push(ch);
      letter = ch.toUpperCase();
      argument = 0;
      i++;
    } else if (letter === "A" && (argument % 7 === 3 || argument % 7 === 4)) {
      // A flag is one character, so two flags and a number can be written together ("a1 1 0 00.5.5")
      if (ch !== "0" && ch !== "1") throw new SyntaxError(`a flag of A is 0 or 1: ${d}`);
      out.push(Number(ch));
      argument++;
      i++;
    } else {
      NUMBER.lastIndex = i;
      const number = NUMBER.exec(d)?.[0];
      if (number === undefined) throw new SyntaxError(`not path data at ${i}: ${d}`);
      out.push(Number(number));
      argument++;
      i += number.length;
    }
  }
  return out;
}

export function readD(d: string): AbsoluteCommand[] {
  const list = tokens(d);
  const out: AbsoluteCommand[] = [];
  const add = (cmd: AbsoluteCommand) => {
    const last = out.at(-1);
    if (cmd[0] === "M" && last?.[0] === "M") out[out.length - 1] = cmd;
    else if (!(cmd[0] === "Z" && (last === undefined || last[0] === "Z"))) out.push(cmd);
  };
  let [x, y, startX, startY] = [0, 0, 0, 0];
  let lastC: [number, number] | null = null;
  let lastQ: [number, number] | null = null;
  let i = 0;
  while (i < list.length) {
    const given = list[i++];
    if (typeof given !== "string" || (out.length === 0 && given.toUpperCase() !== "M")) {
      throw new SyntaxError(`a command letter is missing: ${d}`);
    }
    const upper = given.toUpperCase();
    const arity = ARITY[upper] as number;
    if (arity === 0) {
      add(["Z"]);
      [x, y] = [startX, startY];
      lastC = lastQ = null;
      continue;
    }
    let first = true;
    do {
      const v = list.slice(i, i + arity);
      if (v.length < arity || v.some((n) => typeof n !== "number")) {
        throw new SyntaxError(`${given} takes ${arity} numbers: ${d}`);
      }
      i += arity;
      const n = (k: number) => v[k] as number;
      const [ox, oy] = given === upper ? [0, 0] : [x, y];
      const at = (k: number): [number, number] => [ox + n(k), oy + n(k + 1)];
      let next: [number, number];
      let c: [number, number] | null = null;
      let q: [number, number] | null = null;
      switch (upper) {
        case "M":
          next = at(0);
          add([first ? "M" : "L", ...next]);
          if (first) [startX, startY] = next;
          break;
        case "L":
          next = at(0);
          add(["L", ...next]);
          break;
        case "H":
          next = [ox + n(0), y];
          add(["L", ...next]);
          break;
        case "V":
          next = [x, oy + n(0)];
          add(["L", ...next]);
          break;
        case "C":
        case "S": {
          const c1: [number, number] =
            upper === "C" ? at(0) : lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
          const k = upper === "C" ? 2 : 0;
          c = at(k);
          next = at(k + 2);
          add(["C", ...c1, ...c, ...next]);
          break;
        }
        case "Q":
        case "T":
          q = upper === "Q" ? at(0) : lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y];
          next = at(upper === "Q" ? 2 : 0);
          add(["Q", ...q, ...next]);
          break;
        default: {
          next = at(5);
          const [rx, ry] = [Math.abs(n(0)), Math.abs(n(1))];
          if (next[0] !== x || next[1] !== y) {
            if (rx === 0 || ry === 0) add(["L", ...next]);
            else add(["A", rx, ry, n(2), n(3), n(4), ...next]);
          }
        }
      }
      [x, y] = next;
      lastC = c;
      lastQ = q;
      first = false;
    } while (typeof list[i] === "number");
  }
  return out;
}

const format = (n: number, decimals: number): string => {
  const r = Number(n.toFixed(decimals));
  return r === 0 ? "0" : String(r);
};

export function absoluteD(d: string | undefined): string {
  return readD(d ?? "")
    .map(([letter, ...n]) => letter + n.map((v) => format(v, 3)).join(" "))
    .join("");
}

export function nodesOf(d: string | undefined): number[] {
  return readD(d ?? "").flatMap(([, ...n]) => n.slice(-2));
}
