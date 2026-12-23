type Ctx = CanvasRenderingContext2D;

const WIDTH = 2000;
const HEIGHT = 1500;

function newCanvas(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return [canvas, canvas.getContext("2d", { willReadFrequently: true })!];
}

/** The same numbers on every visit, so that the picture is the same too. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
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

/** The lines of the drawing alone, black on transparent, turned a little as the paper is. */
export function inkOfPaperDrawing(): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(WIDTH, HEIGHT);
  ctx.translate(WIDTH / 2, HEIGHT / 2);
  ctx.rotate(-0.045);
  ctx.translate(-WIDTH / 2, -HEIGHT / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [width, d] of PEN_LINES) {
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(d));
  }
  ctx.fill(new Path2D(FILLED));
  return canvas;
}

/** A small picture of random gray, enlarged: the uneven surface of the paper. */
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

/** A drawing on paper as a phone takes it: light from one side, the shadow of a hand, grain, blur. */
export function photoOfPaper(): HTMLCanvasElement {
  const random = randomFrom(74);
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
  inkCtx.drawImage(inkOfPaperDrawing(), 0, 0);
  inkCtx.globalCompositeOperation = "source-in";
  inkCtx.fillStyle = "#23262e";
  inkCtx.fillRect(0, 0, WIDTH, HEIGHT);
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

  const image = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() + random() + random() - 1.5) * 12;
    for (let c = i; c < i + 3; c++) image.data[c]! += grain + (random() - 0.5) * 6;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A black and white logo: straight edges, corners, curves, holes and a large filled area. */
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
