interface Point {
  x: number;
  y: number;
}

let seed = 12345;
const rnd = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const gauss = (): number => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

function catmull(pts: readonly Point[], samples: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)] as Point;
    const p1 = pts[i] as Point;
    const p2 = pts[i + 1] as Point;
    const p3 = pts[Math.min(pts.length - 1, i + 2)] as Point;
    for (let s = 0; s < samples; s++) {
      const t = s / samples;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push(pts.at(-1) as Point);
  return out;
}

function lerp(pts: readonly Point[], samples: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i] as Point;
    const b = pts[i + 1] as Point;
    for (let s = 0; s < samples; s++) {
      out.push({ x: a.x + ((b.x - a.x) * s) / samples, y: a.y + ((b.y - a.y) * s) / samples });
    }
  }
  out.push(pts.at(-1) as Point);
  return out;
}

function resample(curve: readonly Point[], noise: number): number[] {
  const out: number[] = [];
  let last: Point | null = null;
  let i = 0;
  let carry = 0;
  const seg: number[] = [0];
  for (let k = 1; k < curve.length; k++) {
    const a = curve[k - 1] as Point;
    const b = curve[k] as Point;
    seg.push((seg[k - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = seg.at(-1) as number;
  let target = 0;
  let step = 1 + rnd() * 5;
  while (target <= total) {
    while (i < seg.length - 2 && (seg[i + 1] as number) < target) i++;
    const a = curve[i] as Point;
    const b = curve[i + 1] as Point;
    const length = (seg[i + 1] as number) - (seg[i] as number) || 1;
    const u = (target - (seg[i] as number)) / length;
    const p = {
      x: a.x + (b.x - a.x) * u + gauss() * noise,
      y: a.y + (b.y - a.y) * u + gauss() * noise,
    };
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 0.75) {
      out.push(+p.x.toFixed(2), +p.y.toFixed(2));
      last = p;
    }
    target += step;
    carry++;
    if (carry % 7 === 0) step = 1 + rnd() * 5;
  }
  const end = curve.at(-1) as Point;
  out.push(+end.x.toFixed(2), +end.y.toFixed(2));
  return out;
}

const points = (list: readonly (readonly [number, number])[]): Point[] =>
  list.map(([x, y]) => ({ x, y }));

export const handDrawn: Record<string, number[]> = {
  wave: resample(
    catmull(
      points([
        [40, 120],
        [70, 40],
        [100, 120],
        [130, 60],
        [150, 130],
        [185, 50],
        [210, 125],
        [250, 70],
        [280, 125],
      ]),
      40,
    ),
    0.35,
  ),
  circle: resample(
    catmull(
      Array.from({ length: 13 }, (_, k) => ({
        x: 150 + 70 * Math.cos((k / 12) * Math.PI * 2),
        y: 130 + 70 * Math.sin((k / 12) * Math.PI * 2),
      })),
      40,
    ),
    0.35,
  ),
  star: resample(
    lerp(
      Array.from({ length: 6 }, (_, k) => {
        const a = -Math.PI / 2 + ((k * 2) % 5) * ((Math.PI * 2) / 5);
        return { x: 150 + 80 * Math.cos(a), y: 130 + 80 * Math.sin(a) };
      }),
      60,
    ),
    0.35,
  ),
  zigzag: resample(
    lerp(
      [20, 60, 100, 140, 180, 220, 260].map((x, k) => ({ x, y: k % 2 ? 60 : 160 })),
      60,
    ),
    0.35,
  ),
  signature: resample(
    catmull(
      Array.from({ length: 40 }, (_, k) => ({
        x: 20 + k * 9 + 12 * Math.sin(k * 1.7),
        y: 120 + 45 * Math.sin(k * 0.9) * Math.cos(k * 0.31),
      })),
      30,
    ),
    0.3,
  ),
};
