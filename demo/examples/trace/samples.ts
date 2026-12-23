type Ctx = CanvasRenderingContext2D;

const WIDTH = 2000;
const HEIGHT = 1500;

function newCanvas(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return [canvas, canvas.getContext("2d", { willReadFrequently: true })!];
}

function seededRandom(seed: number): () => number {
  const state = Uint32Array.of(seed);
  return () => {
    state[0] = state[0]! * 1664525 + 1013904223;
    return state[0] / 2 ** 32;
  };
}

const PEN_LINES: readonly (readonly [width: number, d: string])[] = [
  [11, "M300 1130C500 1090 700 1150 900 1115S1300 1140 1700 1105"],
  [11, "M560 1110C552 980 566 860 556 740"],
  [11, "M556 742C680 736 860 748 1000 738C1008 860 998 990 1006 1112"],
  [12, "M510 760C600 660 690 570 780 480C870 570 960 660 1052 756"],
  [10, "M720 1112C716 1040 722 960 718 900C760 890 800 890 838 902C842 970 836 1040 840 1110"],
  [8, "M640 800C680 796 684 850 680 868C650 872 620 868 610 864C608 830 612 806 640 800"],
  [
    8,
    "M892 800C930 798 940 806 944 830C946 850 942 862 936 868C910 872 884 868 880 860C876 830 878 806 892 800",
  ],
  [9, "M900 590C898 540 902 500 900 470C920 466 944 468 956 472C958 520 954 580 958 648"],
  [7, "M930 440C900 410 960 390 930 350C905 320 970 300 940 262"],
  [10, "M1330 1110C1338 1010 1322 920 1334 820"],
  [
    10,
    "M1334 830C1230 850 1180 760 1240 700C1210 610 1300 550 1360 590C1430 540 1520 610 1490 690C1550 750 1500 850 1400 826C1376 838 1350 838 1334 830",
  ],
  [8, "M1330 940C1360 910 1390 900 1420 896"],
  [
    10,
    "M420 330C420 280 460 250 500 252C550 254 580 290 578 332C576 380 540 408 498 406C452 404 420 372 420 330Z",
  ],
  [
    8,
    "M500 205C498 185 502 165 500 150M610 250C625 236 640 226 652 214M640 340C660 342 684 338 704 342M385 245C372 232 358 222 346 210M362 340C340 342 318 338 300 342M400 430C386 444 372 456 360 470M600 425C614 440 628 452 640 466",
  ],
  [
    7,
    "M1250 330C1280 296 1306 300 1322 332C1340 300 1368 298 1392 326M1480 250C1504 222 1524 226 1538 252C1554 226 1578 224 1598 248",
  ],
  [
    9,
    "M340 1330C330 1270 344 1220 336 1190M336 1262C366 1250 392 1262 390 1330M450 1290C480 1288 498 1270 474 1256C446 1246 430 1290 446 1318C462 1336 490 1330 504 1316M560 1190C556 1240 562 1290 558 1330M618 1190C614 1240 620 1290 616 1330M700 1256C668 1256 660 1330 700 1332C742 1330 736 1254 700 1256",
  ],
];
const FILLED =
  "M1560 1010C1600 960 1690 960 1720 1010C1740 1060 1690 1100 1640 1098C1580 1098 1540 1060 1560 1010Z";

const BLUE_PEN = "#1c5fd0";
const GREEN_PEN = "#2b8a3e";
const RED_PEN = "#d9342b";
const BLACK_PEN = "#262626";

const HOUSE_LINES = 9;
const TREE_LINES = 3;
const SUN_LINES = 2;

function penOfLine(n: number): string {
  if (n < HOUSE_LINES) return BLUE_PEN;
  if (n < HOUSE_LINES + TREE_LINES) return GREEN_PEN;
  return n < HOUSE_LINES + TREE_LINES + SUN_LINES ? RED_PEN : BLACK_PEN;
}

export function inkOfPaperDrawing(colorOfLine?: (n: number) => string): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(WIDTH, HEIGHT);
  ctx.translate(WIDTH / 2, HEIGHT / 2);
  ctx.rotate(-0.045);
  ctx.translate(-WIDTH / 2, -HEIGHT / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  PEN_LINES.forEach(([width, d], n) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = colorOfLine?.(n) ?? "#000";
    ctx.stroke(new Path2D(d));
  });
  ctx.fillStyle = colorOfLine ? RED_PEN : "#000";
  ctx.fill(new Path2D(FILLED));
  return canvas;
}

function unevenness(random: () => number, columns: number, rows: number): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(columns, rows);
  const image = ctx.createImageData(columns, rows);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data.fill(random() * 255, i, i + 3);
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export const inkOfColoredPens = (): HTMLCanvasElement => inkOfPaperDrawing(penOfLine);

export const photoOfPaper = (): HTMLCanvasElement => photographed(inkOfPaperDrawing(), "#23262e");

export const photoOfColoredPens = (): HTMLCanvasElement => photographed(inkOfColoredPens());

function photographed(drawn: HTMLCanvasElement, onlyColor?: string): HTMLCanvasElement {
  const random = seededRandom(74);
  const [canvas, ctx] = newCanvas(WIDTH, HEIGHT);
  ctx.fillStyle = "#e9e4d8";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = 0.05;
  for (const [columns, rows] of [
    [16, 12],
    [250, 190],
  ] as const) {
    ctx.drawImage(unevenness(random, columns, rows), 0, 0, WIDTH, HEIGHT);
  }

  const [ink, inkCtx] = newCanvas(WIDTH, HEIGHT);
  inkCtx.drawImage(drawn, 0, 0);
  if (onlyColor) {
    inkCtx.globalCompositeOperation = "source-in";
    inkCtx.fillStyle = onlyColor;
    inkCtx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  ctx.globalAlpha = 0.93;
  ctx.drawImage(ink, 0, 0);
  ctx.globalAlpha = 1;

  ctx.globalCompositeOperation = "multiply";
  const light = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(0.55, "#d2cfc9");
  light.addColorStop(1, "#8d8a88");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const [shadow, shadowCtx] = newCanvas(WIDTH / 10, HEIGHT / 10);
  shadowCtx.fillStyle = "#fff";
  shadowCtx.fillRect(0, 0, WIDTH / 10, HEIGHT / 10);
  shadowCtx.shadowColor = "#77757c";
  shadowCtx.shadowBlur = 14;
  shadowCtx.shadowOffsetX = 400;
  shadowCtx.fill(
    new Path2D("M-280 90C-300 60 -340 40 -400 45V150H-250C-255 130 -265 108 -280 90Z"),
  );
  ctx.drawImage(shadow, 0, 0, WIDTH, HEIGHT);
  ctx.globalCompositeOperation = "source-over";

  addGrain(ctx, random);
  return canvas;
}

function addGrain(ctx: Ctx, random: () => number): void {
  const image = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() + random() + random() - 1.5) * 12;
    for (let c = i; c < i + 3; c++) image.data[c]! += grain + (random() - 0.5) * 6;
  }
  ctx.putImageData(image, 0, 0);
}

export function photoOfFruit(): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(WIDTH, HEIGHT);
  const shade = (gradient: CanvasGradient, colors: readonly string[]) => {
    colors.forEach((color, n) => {
      gradient.addColorStop(n / (colors.length - 1), color);
    });
    return gradient;
  };
  ctx.fillStyle = shade(ctx.createLinearGradient(0, 0, WIDTH, 900), ["#8fb8c9", "#3f6f86"]);
  ctx.fillRect(0, 0, WIDTH, 900);
  ctx.fillStyle = shade(ctx.createLinearGradient(0, 900, 0, HEIGHT), ["#8a5a3a", "#d9a878"]);
  ctx.fillRect(0, 900, WIDTH, HEIGHT - 900);
  for (const [x, y, r, colors] of [
    [560, 860, 330, ["#ffd9c2", "#e2402c", "#a81a1c", "#4d0d14"]],
    [1420, 900, 280, ["#fff0b8", "#f5a623", "#cf6a12", "#6b2f0a"]],
    [1010, 1060, 230, ["#eef7b0", "#93c13c", "#4f8425", "#1f3f12"]],
  ] as const) {
    ctx.fillStyle = shade(
      ctx.createRadialGradient(x + r * 0.2, y + r, 0, x + r * 0.2, y + r, r * 1.2),
      ["#2a1508d0", "#2a150800"],
    );
    ctx.save();
    ctx.translate(0, (y + r) * 0.7);
    ctx.scale(1, 0.3);
    ctx.fillRect(x - r * 2, y - r, r * 4, r * 4);
    ctx.restore();
    ctx.fillStyle = shade(
      ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.05),
      colors,
    );
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.lineCap = "round";
  ctx.lineWidth = 26;
  ctx.strokeStyle = "#3b2414";
  ctx.stroke(new Path2D("M560 560C560 480 590 420 640 380"));
  ctx.fillStyle = shade(ctx.createLinearGradient(640, 380, 900, 480), ["#9ccc4a", "#2f6420"]);
  ctx.fill(new Path2D("M590 480C660 360 800 340 920 420C840 520 700 540 590 480Z"));
  addGrain(ctx, seededRandom(75));
  return canvas;
}

export function logo(): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(900, 600);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 900, 600);
  ctx.fillStyle = "#111";
  ctx.fill(new Path2D("M60 90H400V510H60ZM120 150V450H340V150Z"), "evenodd");
  ctx.fill(new Path2D("M160 410L230 190L300 410Z"));
  ctx.fill(
    new Path2D("M660 120A150 150 0 1 1 659.9 120ZM660 200A70 70 0 1 0 660.1 200Z"),
    "evenodd",
  );
  ctx.fill(new Path2D("M480 460H840L810 510H510Z"));
  return canvas;
}

export function coloredLogo(): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(900, 600);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 900, 600);
  for (const [color, d] of [
    ["#e03131", "M70 80H520Q560 80 560 120V440Q560 480 520 480H70Q30 480 30 440V120Q30 80 70 80Z"],
    ["#1971c2", "M560 130A160 160 0 1 1 559.9 130Z"],
    ["#fab005", "M150 420L300 160L450 420Z"],
    ["#212529", "M560 480H860V540H560Z"],
  ] as const) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  }
  return canvas;
}

const SHEET = 900;

function hatched(
  ctx: Ctx,
  random: () => number,
  color: string,
  lineWidth: number,
  step: number,
  outline: Path2D,
): void {
  ctx.save();
  ctx.clip(outline);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.9;
  ctx.lineCap = "round";
  for (let at = -SHEET; at < 2 * SHEET; at += step * (0.6 + random() * 0.6)) {
    ctx.lineWidth = lineWidth * (0.7 + random() * 0.6);
    ctx.stroke(new Path2D(`M${at} 0L${at + 500 + random() * 20} ${SHEET}`));
  }
  ctx.restore();
}

function newSheet(size: number): [HTMLCanvasElement, Ctx] {
  const [canvas, ctx] = newCanvas(size, size);
  ctx.scale(size / SHEET, size / SHEET);
  return [canvas, ctx];
}

function drawDesk(ctx: Ctx, random: () => number): void {
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(0, 0, SHEET, SHEET);
  for (let y = 0; y < SHEET; y += 7) {
    ctx.fillStyle = `rgba(30,15,5,${0.1 + random() * 0.25})`;
    ctx.fillRect(0, y, SHEET, 2 + random() * 3);
  }
}

function turnSheet(ctx: Ctx): void {
  ctx.translate(SHEET / 2, SHEET / 2);
  ctx.rotate(-0.03);
  ctx.translate(-SHEET / 2, -SHEET / 2);
}

function drawInCrayons(ctx: Ctx, random: () => number): void {
  for (const d of [
    "M450 120L560 330H340Z",
    "M150 600L360 470L380 640Z",
    "M760 610L540 470L520 640Z",
  ]) {
    hatched(ctx, random, "#f2d21c", 9, 12, new Path2D(d));
  }
  hatched(ctx, random, "#1f63c4", 10, 13, new Path2D("M620 470A170 170 0 1 1 620 469.9Z"));
  ctx.strokeStyle = "#2b2b2e";
  ctx.fillStyle = "#2b2b2e";
  ctx.lineWidth = 5;
  ctx.stroke(new Path2D("M622 470A172 172 0 1 1 622 469.9Z"));
  ctx.beginPath();
  ctx.ellipse(395, 430, 9, 22, 0, 0, 7);
  ctx.ellipse(505, 430, 9, 22, 0, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(450, 560, 45, Math.PI * 1.2, Math.PI * 1.8);
  ctx.stroke();
  ctx.font = "64px sans-serif";
  ctx.fillText("ABC", 70, 130);
}

export function inkOfCrayons(): HTMLCanvasElement {
  const random = seededRandom(76);
  const [canvas, ctx] = newSheet(SHEET);
  drawDesk(ctx, random);
  ctx.clearRect(0, 0, SHEET, SHEET);
  turnSheet(ctx);
  drawInCrayons(ctx, random);
  return canvas;
}

function addEvenGrain(ctx: Ctx, random: () => number): void {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - 0.5) * 16;
    for (let c = i; c < i + 3; c++) image.data[c]! += grain;
  }
  ctx.putImageData(image, 0, 0);
}

export function photoOfCrayons(size = SHEET): HTMLCanvasElement {
  const random = seededRandom(76);
  const [canvas, ctx] = newSheet(size);
  drawDesk(ctx, random);
  turnSheet(ctx);
  const sheet = new Path2D("M30 20H850V870H30Z");
  ctx.fillStyle = "#e9e7e2";
  ctx.fill(sheet);
  ctx.clip(sheet);
  drawInCrayons(ctx, random);
  ctx.beginPath();
  ctx.arc(860, 860, 60, 0, 7);
  ctx.stroke();

  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "rgba(120,115,105,0.35)";
  ctx.fillRect(30, 20, 820, 300);
  const fold = ctx.createLinearGradient(0, 312, 0, 328);
  fold.addColorStop(0, "rgba(90,90,85,0)");
  fold.addColorStop(0.5, "rgba(90,90,85,0.45)");
  fold.addColorStop(1, "rgba(90,90,85,0)");
  ctx.fillStyle = fold;
  ctx.fillRect(30, 312, 820, 16);
  const light = ctx.createRadialGradient(650, 700, 50, 650, 700, 700);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(1, "#cdcdc8");
  ctx.fillStyle = light;
  ctx.fill(sheet);
  addEvenGrain(ctx, random);
  return canvas;
}

const PERSON =
  "M420 300A120 150 0 1 1 420 299.9ZM150 330C160 200 220 140 300 138M362 362A70 70 0 0 1 238 362M228 330C226 380 250 410 290 414M300 450V640M300 500L210 540M300 500L400 480M300 640L260 760M300 640L350 760";

export function inkOfThinPens(): HTMLCanvasElement {
  const random = seededRandom(78);
  const [canvas, ctx] = newCanvas(600, 800);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#c2202f";
  ctx.lineWidth = 7;
  ctx.stroke(new Path2D(PERSON));
  const scribbled = (points: number, at: (n: number) => readonly [x: number, y: number]) => {
    ctx.beginPath();
    for (let n = 0; n < points; n++) ctx.lineTo(...at(n));
    ctx.stroke();
  };
  scribbled(26, (n) => [250 + n * 5, 150 + (n % 2 ? -22 : 6) + random() * 6]);
  scribbled(14, (n) => [250 + (n % 2 ? 22 : 0) + random() * 4, 262 + n * 2.5]);

  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = "#e07a2a";
  ctx.lineWidth = 3;
  for (let n = 0; n < 12; n++) {
    ctx.beginPath();
    ctx.moveTo(446 + n * 7, 638 + random() * 8);
    ctx.lineTo(442 + n * 7 + random() * 6, 712 - Math.abs(n - 5.5) * 12);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "#2a2a2c";
  ctx.lineWidth = 4;
  ctx.stroke(new Path2D("M430 630H540L485 740Z"));
  return canvas;
}

export function photoOfThinPens(): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(600, 800);
  const shade = ctx.createLinearGradient(0, 0, 600, 800);
  shade.addColorStop(0, "#b9b6ae");
  shade.addColorStop(1, "#e9e8e4");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = "rgba(60,60,55,0.25)";
  ctx.fillRect(0, 0, 600, 330);
  ctx.drawImage(inkOfThinPens(), 0, 0);
  addEvenGrain(ctx, seededRandom(79));
  return canvas;
}

export function mascotLogo(): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(640, 480);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 640, 480);
  ctx.fillStyle = "#f5c518";
  ctx.fill(new Path2D("M320 40L560 420H80Z"));
  const face = new Path2D("M430 290A110 110 0 1 1 430 289.9Z");
  ctx.fillStyle = "#1565c0";
  ctx.fill(face);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#111";
  ctx.stroke(face);
  ctx.fillStyle = "#111";
  ctx.fill(new Path2D("M280 250h16v40h-16ZM344 250h16v40h-16Z"));
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(320, 350, 40, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.strokeStyle = "#c62828";
  ctx.lineWidth = 5;
  ctx.stroke(new Path2D("M40 60C120 20 160 120 240 70"));
  return canvas;
}
