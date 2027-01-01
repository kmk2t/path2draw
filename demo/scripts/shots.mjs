// Takes pictures by drawing on the demo with Playwright.
//   node scripts/shots.mjs [<folder>]                  the pictures of the README (demo.webp, demo.png on a phone)
//   node scripts/shots.mjs --top <folder> [<URL>]      the demo, mountDrawingApp: every control, the layers, and a reload
//                                                      (top-390x844-first.png and top-1280x800-first.png: the first visit, with the p selected
//                                                      in -selected; top-390x844.png, top-390x844-layers.png with a finger, top-1280x800-empty.png,
//                                                      top-1280x800.png, top-1280x800-from-phone.png: the drawing of the phone on a wide screen)
// Without a URL (such as https://kmk2t.github.io/path2draw/) it serves demo/ with Vite.
// It needs Chromium: bunx playwright install chromium-headless-shell (in demo/)
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { withFixedFont } from "./fixed-font.ts";
import { HELLO } from "./hello-path.mjs";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] === "--top" ? "--top" : "readme";
const [folderArg, urlArg] = process.argv.slice(mode === "readme" ? 2 : 3);
if (mode !== "readme" && !folderArg) {
  console.error(`usage: node scripts/shots.mjs ${mode} <folder to write to> [<URL of the demo>]`);
  process.exit(2);
}
const outDir = resolve(folderArg ?? resolve(demo, "../media"));
// A finger lifted while moving starts a fling in Chromium, and the next tap only stops the fling (no click)
const STILL_BEFORE_LIFTING_MS = 150;
const FINGER_OFF_THE_SCREEN_MS = 300;
const TOP_SHOTS = [
  { name: "top-390x844", viewport: { width: 390, height: 844 }, touch: true },
  { name: "top-1280x800", viewport: { width: 1280, height: 800 }, touch: false },
];
const BOARD = "#board, .p2d-app-canvas";
const PAPER = "#board, .p2d-app-paper";
const STORAGE_KEY = "path2draw-demo";
const CONTROL = {
  tool: (id) => `.p2d-tool[data-tool="${id}"] .p2d-tool-face`,
  color: (value) => `.p2d-palette .p2d-chip:has(input[value="${value}"])`,
  width: (value) => `.p2d-widths .p2d-chip:has(input[value="${value}"])`,
};
const PAINT_BUTTON = ".p2d-paint-button";

async function pickControl(page, tap, name, value) {
  if (name === "tool") {
    if (await page.locator(CONTROL.tool(value)).first().isVisible()) {
      return tap(page.locator(CONTROL.tool(value)).first());
    }
    const slot = `.p2d-tool-slot:has(.p2d-tool[data-tool="${value}"])`;
    await tap(page.locator(`${slot} .p2d-tool:not([hidden]) .p2d-tool-face`).first());
    return tap(page.locator(`.p2d-tool-menu button[value="${value}"]`));
  }
  const paint = page.locator(PAINT_BUTTON).first();
  const behindTheButton = (await paint.count()) > 0;
  const panelIs = (expanded) =>
    paint.evaluate(
      (button, expected) => button.getAttribute("aria-expanded") === expected,
      String(expanded),
    );
  const waitForPanel = (expanded) =>
    page.waitForFunction(
      ([selector, expected]) =>
        document.querySelector(selector)?.getAttribute("aria-expanded") === expected,
      [PAINT_BUTTON, String(expanded)],
    );
  if (behindTheButton && !(await panelIs(true))) {
    await tap(paint);
    await waitForPanel(true);
  }
  await tap(page.locator(CONTROL[name](value)).first());
  if (behindTheButton) {
    await tap(paint);
    await waitForPanel(false);
  }
}

const STYLE = ".p2d-inspector";
const styleTarget = (target) => `${STYLE} .p2d-target[data-target="${target}"]`;
const STYLE_COLOR = `${STYLE} .p2d-palette .p2d-chip`;
const STYLE_COLOR_DETAILS = `${STYLE} .p2d-palette .p2d-color-more`;
const STYLE_WIDTH = `${STYLE} .p2d-widths .p2d-chip`;

const until = (page, what, test, arg) =>
  page.waitForFunction(test, arg, { timeout: 3000 }).catch((cause) => {
    throw new Error(`${what} did not happen`, { cause });
  });

async function openStyleOfSelectedShape(page, tap) {
  await tap(page.locator(PAINT_BUTTON).first());
  await until(
    page,
    "opening Style alone, with every color and width on the screen and nothing over them",
    ([button, ...groups]) => {
      const isInSight = (chip) => {
        const { left, top, right, bottom } = chip.getBoundingClientRect();
        if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) return false;
        return chip.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
      };
      return (
        document.querySelector(button).getAttribute("aria-expanded") === "false" &&
        groups.every((group) => {
          const chips = [...document.querySelectorAll(group)];
          return chips.length > 0 && chips.every(isInSight);
        })
      );
    },
    [PAINT_BUTTON, STYLE_COLOR, STYLE_WIDTH],
  );
}

async function closeStyleOfSelectedShape(page, tap) {
  const closesTheSheet = page.locator(".p2d-layers-close:visible");
  await tap((await closesTheSheet.count()) > 0 ? closesTheSheet : page.locator(".p2d-app-toggle"));
  await until(
    page,
    "closing Style",
    (style) => !document.querySelector(style).checkVisibility(),
    STYLE,
  );
}

async function pickLineColorInStyle(page, tap, color) {
  await openStyleOfSelectedShape(page, tap);
  await tap(page.locator(styleTarget("stroke")));
  await tap(page.locator(`${STYLE_COLOR}:has(input[value="${color}"])`));
  await until(
    page,
    `picking the line color ${color} in Style`,
    ([chip, want]) => document.querySelector(`${chip} input:checked`)?.value === want,
    [STYLE_COLOR, color],
  );
  await closeStyleOfSelectedShape(page, tap);
}

const WEBP_MAX_BYTES = 1_000_000;
const WEBP_QUALITY = 50;
const FRAME_MS = 40;
const LAST_FRAME_MS = 3000;
const POINTER_PIXELS_PER_FRAME = 60;
const POINTER_PIXELS_PER_FRAME_TO_A_BUTTON = 200;
const NARROWEST_PHONE = { width: 360, height: 780 };
const DESKTOP = {
  viewport: { width: 1280, height: 800 },
  layout: {
    hello: { x: 0.07, y: 0.24, scale: 1.6 },
    underline: { x: 0.08, y: 0.68, scale: 1.55 },
    house: { x: 0.76, y: 0.46, scale: 1.6 },
    frame: { x: 0.61, y: 0.18, width: 0.3, height: 0.56 },
  },
};
const PHONE_STILL = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  touch: true,
  layout: {
    hello: { x: 0.1, y: 0.1, scale: 1.1 },
    underline: { x: 0.11, y: 0.345, scale: 1.05 },
    house: { x: 0.5, y: 0.66, scale: 1.5 },
    frame: { x: 0.2, y: 0.47, width: 0.6, height: 0.37 },
  },
};

const WAVY_UNDERLINE = "M0 0C30 -9 50 9 82 0S134 -9 166 0S218 9 250 -3";
const HOUSE_WALL_X = 36;
const HOUSE_FLOOR_Y = 45;
const HOUSE_EAVES_Y = 0;
const ROOF_OVERHANG_SO_EAVES_TURN_90_DEGREES_AND_STAY_SHARP = 12;
const HOUSE_EAVES_X = HOUSE_WALL_X + ROOF_OVERHANG_SO_EAVES_TURN_90_DEGREES_AND_STAY_SHARP;
const HOUSE_ROOF_TOP = [0, HOUSE_EAVES_Y - HOUSE_EAVES_X];
const HOUSE_ROOF_TOP_PULLED_UP_TO = [0, -74];
const DOOR_X = 11;
const DOOR_TOP_Y = 14;
const HOUSE_CORNERS_IN_STROKE_ORDER = [
  [-DOOR_X, HOUSE_FLOOR_Y],
  [-HOUSE_WALL_X, HOUSE_FLOOR_Y],
  [-HOUSE_WALL_X, HOUSE_EAVES_Y],
  [-HOUSE_EAVES_X, HOUSE_EAVES_Y],
  HOUSE_ROOF_TOP,
  [HOUSE_EAVES_X, HOUSE_EAVES_Y],
  [HOUSE_WALL_X, HOUSE_EAVES_Y],
  [HOUSE_WALL_X, HOUSE_FLOOR_Y],
  [DOOR_X, HOUSE_FLOOR_Y],
  [DOOR_X, DOOR_TOP_Y],
  [-DOOR_X, DOOR_TOP_Y],
  [-DOOR_X, HOUSE_FLOOR_Y],
];
const HOUSE_IN_ONE_STROKE = `M${HOUSE_CORNERS_IN_STROKE_ORDER.map((corner) => corner.join(" ")).join("L")}`;
const HOUSE_WALL_TO_PRESS = [
  [-HOUSE_WALL_X, HOUSE_FLOOR_Y],
  [-HOUSE_WALL_X, HOUSE_EAVES_Y],
];

const RED = "#e03131";
const ORANGE = "#f08c00";
const GREEN = "#2f9e44";
const BLUE = "#1c7ed6";
const PALE_BLUE = "#a5d8ff";
const MEDIUM = "5";
const THICK = "12";

const lerp = (from, to, t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
const straightLine = (from, to) => Array.from({ length: 13 }, (_, i) => lerp(from, to, i / 12));

function pointsAlongPath(page, d, { x, y, scale }, pixelsApart = 5) {
  return page.evaluate(
    ({ d, x, y, scale, pixelsApart }) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      const length = path.getTotalLength();
      const count = Math.ceil((length * scale) / pixelsApart);
      return Array.from({ length: count + 1 }, (_, i) => {
        const p = path.getPointAtLength((length * i) / count);
        return [x + p.x * scale, y + p.y * scale];
      });
    },
    { d, x, y, scale, pixelsApart },
  );
}

function mouseInput(page, shotWhileGliding) {
  let at = [0, 0];
  const glideTo = async (point, pixelsPerFrame = POINTER_PIXELS_PER_FRAME) => {
    const steps = Math.max(
      1,
      Math.round(Math.hypot(point[0] - at[0], point[1] - at[1]) / pixelsPerFrame),
    );
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(...lerp(at, point, i / steps));
      await shotWhileGliding();
    }
    at = point;
  };
  return {
    async press(point) {
      await glideTo(point);
      await page.mouse.down();
    },
    async move(point) {
      await page.mouse.move(...point);
      at = point;
    },
    release: () => page.mouse.up(),
    async tap(locator) {
      const box = await locator.boundingBox();
      await glideTo(
        [box.x + box.width / 2, box.y + box.height / 2],
        POINTER_PIXELS_PER_FRAME_TO_A_BUTTON,
      );
      await locator.click();
    },
  };
}

async function touchInput(page) {
  // Input.dispatchTouchEvent is a command of the DevTools protocol, so this works in Chromium only
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y]) => ({ x, y })),
    });
  return {
    press: (point) => send("touchStart", [point]),
    move: (point) => send("touchMove", [point]),
    release: () => send("touchEnd", []),
    tap: (locator) => locator.tap(),
  };
}

function handOn(page, input, shot) {
  return {
    pick: (name, value) => pickControl(page, input.tap, name, value),
    pickLineColorInStyle: (color) => pickLineColorInStyle(page, input.tap, color),
    openStyleOfSelectedShape: () => openStyleOfSelectedShape(page, input.tap),
    closeStyleOfSelectedShape: () => closeStyleOfSelectedShape(page, input.tap),
    tap: (selector) => input.tap(page.locator(selector)),
    async press(point) {
      await input.press(point);
      await input.release();
      await shot(400);
    },
    async pressTwice(point) {
      await input.press(point);
      await input.release();
      await input.press(point);
      await input.release();
      await shot(400);
    },
    async drag(points, pointsPerFrame = 4) {
      await input.press(points[0]);
      for (const [i, point] of points.slice(1).entries()) {
        await input.move(point);
        if (i % pointsPerFrame === pointsPerFrame - 1) await shot();
      }
      await input.release();
      await shot(300);
    },
  };
}

async function drawHelloHouseAndFrame(page, hand, layout, frameDrawnOffTheHouseBy = 0) {
  const board = await page.locator(PAPER).boundingBox();
  const onBoard = ({ x, y, scale }) => ({
    x: board.x + x * board.width,
    y: board.y + y * board.height,
    scale,
  });

  await hand.drag(await pointsAlongPath(page, HELLO, onBoard(layout.hello)));
  await hand.pick("color", RED);
  const underline = await pointsAlongPath(page, WAVY_UNDERLINE, onBoard(layout.underline));
  await hand.drag(underline);

  const corner = onBoard(layout.frame);
  const topLeft = [corner.x + frameDrawnOffTheHouseBy, corner.y + frameDrawnOffTheHouseBy];
  const bottomRight = [
    topLeft[0] + layout.frame.width * board.width,
    topLeft[1] + layout.frame.height * board.height,
  ];
  await hand.pick("tool", "roundRect");
  await hand.pick("color", BLUE);
  await hand.pick("width", MEDIUM);
  await hand.drag(straightLine(topLeft, bottomRight), 2);
  await fillFrame(page, hand, { topLeft, bottomRight });

  await drawHouseOverFilledFrame(page, hand, onBoard(layout.house));
  return { underline, house: onBoard(layout.house), frame: { topLeft, bottomRight } };
}

async function drawHouseOverFilledFrame(page, hand, house) {
  await hand.pick("tool", "pen");
  await hand.pick("color", ORANGE);
  await hand.pick("width", THICK);
  await hand.drag(await pointsAlongPath(page, HOUSE_IN_ONE_STROKE, house));
}

async function fillFrame(page, hand, { topLeft, bottomRight }) {
  const middleOfLeftEdge = [topLeft[0], (topLeft[1] + bottomRight[1]) / 2];
  await hand.pick("tool", "select");
  await hand.press(middleOfLeftEdge);
  await hand.openStyleOfSelectedShape();
  await hand.tap(styleTarget("fill"));
  await hand.tap(`${STYLE_COLOR_DETAILS} > summary`);
  const hex = page.locator(`${STYLE_COLOR_DETAILS} input[type="text"]`);
  await hex.fill(PALE_BLUE);
  await hex.press("Enter");
  await hand.closeStyleOfSelectedShape();
}

function houseOnPage(house) {
  const onPage = ([x, y]) => [house.x + x * house.scale, house.y + y * house.scale];
  const [from, to] = HOUSE_WALL_TO_PRESS;
  return {
    middleOfAWall: onPage(lerp(from, to, 0.5)),
    roofTop: onPage(HOUSE_ROOF_TOP),
    roofTopPulledUp: onPage(HOUSE_ROOF_TOP_PULLED_UP_TO),
  };
}

async function showPointsOfHouse(hand, house) {
  await hand.pick("tool", "select");
  await hand.pressTwice(houseOnPage(house).middleOfAWall);
}

async function pullUpRoofOfHouseAndRecolorIt(hand, house) {
  const { roofTop, roofTopPulledUp } = houseOnPage(house);
  await showPointsOfHouse(hand, house);
  await hand.drag(straightLine(roofTop, roofTopPulledUp), 2);
  await hand.pickLineColorInStyle(GREEN);
}

async function moveFrameOntoHouse(hand, { topLeft, bottomRight }, by) {
  const middleOfTopEdge = [(topLeft[0] + bottomRight[0]) / 2, topLeft[1]];
  await hand.pick("tool", "select");
  await hand.drag(
    straightLine(middleOfTopEdge, [middleOfTopEdge[0] - by, middleOfTopEdge[1] - by]),
    2,
  );
}

async function erasePartOfUnderlineThenUndo(hand, underline, shot) {
  const middleFifth = underline.slice(
    Math.floor(underline.length * 0.4),
    Math.ceil(underline.length * 0.6),
  );
  await hand.pick("tool", "partEraser");
  await hand.drag(middleFifth, 2);
  await shot(500);
  await hand.tap('button[aria-label="Undo"]');
  await shot(300);
}

async function openDemo(browser, url, contextOptions) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      throw new Error(`The demo logged a ${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto(url);
  await page.waitForSelector(`:is(${BOARD}):not([hidden])`);
  return page;
}

async function startBlank(page) {
  await page.locator('.p2d-app button[aria-label="New page"]').click();
  await page.waitForFunction(() => document.querySelector(".p2d-app-hint")?.hidden === false);
}

function doodleOf(layout) {
  const doodle = JSON.parse(readFileSync(resolve(demo, `sample/doodle-${layout}.json`), "utf8"));
  const area = JSON.parse(readFileSync(resolve(demo, "sample/doodle-area.json"), "utf8"))[layout];
  return { doodle, area };
}

/** The ends of the lines and curves of path data of absolute M, L and C */
function nodesOfPath(d) {
  return d.match(/[MLC][^MLC]*/g).flatMap((command) => {
    const numbers = command.slice(1).trim().split(/\s+/).map(Number);
    const step = command[0] === "C" ? 6 : 2;
    const nodes = [];
    for (let i = step; i <= numbers.length; i += step) nodes.push(numbers.slice(i - 2, i));
    return nodes;
  });
}

/** An arrow that follows the mouse: a screenshot does not show the real pointer */
function showPointer(page) {
  return page.evaluate(() => {
    const arrow = document.createElement("div");
    arrow.style.cssText =
      "position:fixed;left:0;top:0;z-index:9;width:20px;height:24px;pointer-events:none;translate:-99px -99px;" +
      "background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 24'%3E%3Cpath d='M1.5 1.5v17l4.6-4.3 3.3 7.6 2.9-1.3-3.3-7.4h6.3z' fill='%23111' stroke='%23fff' stroke-width='1.5' stroke-linejoin='round'/%3E%3C/svg%3E\")";
    document.body.append(arrow);
    addEventListener(
      "pointermove",
      (event) => {
        arrow.style.translate = `${event.clientX}px ${event.clientY}px`;
      },
      true,
    );
  });
}

async function openPixelPage(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.evaluate(() => {
    globalThis.rgbaOf = async (png) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
      const bitmap = await createImageBitmap(blob, { colorSpaceConversion: "none" });
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    };
  });
  return { page, close: () => context.close() };
}

async function handlePixelsIn(browser, png) {
  const pixels = await openPixelPage(browser);
  try {
    return await pixels.page.evaluate(async (png) => {
      const data = await globalThis.rgbaOf(png);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 2] > 180 && data[i] < 90) count++;
      }
      return count;
    }, png.toString("base64"));
  } finally {
    await pixels.close();
  }
}

function throwUnlessCommandsAreThere() {
  const missing = [
    ["ffmpeg", "-version"],
    ["img2webp", "-version"],
  ].filter(([command, ...args]) => spawnSync(command, args).error);
  if (missing.length > 0) {
    throw new Error(
      `demo.webp is made with ffmpeg and img2webp, which are not part of this repository. Not found: ${missing.map(([command]) => command).join(", ")}. ` +
        "Install them first (brew install ffmpeg webp, or apt install ffmpeg webp)",
    );
  }
}

function run(command, args) {
  const { status, stderr } = spawnSync(command, args, { encoding: "utf8" });
  if (status !== 0) throw new Error(`${command} failed:\n${stderr}`);
}

function videoToWebp(video, { from, to, pausedSeconds }, webp) {
  const frames = mkdtempSync(join(tmpdir(), "path2draw-demo-"));
  const shrinkToPauses = pausedSeconds / (to - from);
  try {
    // -frame_pts names each frame by its number of FRAME_MS, so the gap to the next name is how long it shows
    run("ffmpeg", [
      ...["-v", "error", "-ss", String(from), "-to", String(to), "-i", video],
      ...["-vf", `setpts=${shrinkToPauses}*PTS,fps=${1000 / FRAME_MS},mpdecimate`],
      ...["-fps_mode", "passthrough", "-frame_pts", "1", join(frames, "%06d.png")],
    ]);
    const pngs = readdirSync(frames).sort();
    const shown = pngs.flatMap((png, i) => {
      const next = pngs[i + 1];
      const ms = next
        ? (Number.parseInt(next, 10) - Number.parseInt(png, 10)) * FRAME_MS
        : LAST_FRAME_MS;
      return ["-d", String(ms), join(frames, png)];
    });
    run("img2webp", [
      ...["-loop", "0", "-lossy", "-q", String(WEBP_QUALITY), "-m", "6"],
      ...shown,
      ...["-o", webp],
    ]);
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
}

function removeClearedNotice(page) {
  return page.evaluate(() => document.querySelector(".p2d-notice-box")?.remove());
}

async function recordDesktopWebp(browser, url, webp) {
  const { viewport, layout } = DESKTOP;
  const frameDrawnOffTheHouseBy = 46;
  const videos = mkdtempSync(join(tmpdir(), "path2draw-demo-video-"));
  try {
    const opened = performance.now();
    const page = await openDemo(browser, url, {
      viewport,
      recordVideo: { dir: videos, size: viewport },
    });
    await startBlank(page);
    await removeClearedNotice(page);
    await showPointer(page);
    let paused = 0;
    const pause = (ms = FRAME_MS) => {
      paused += ms;
      return page.waitForTimeout(ms);
    };
    const hand = handOn(page, mouseInput(page, pause), pause);
    const from = (performance.now() - opened) / 1000;

    await pause(700);
    const { underline, house, frame } = await drawHelloHouseAndFrame(
      page,
      hand,
      layout,
      frameDrawnOffTheHouseBy,
    );
    await moveFrameOntoHouse(hand, frame, frameDrawnOffTheHouseBy);
    await pullUpRoofOfHouseAndRecolorIt(hand, house);
    await erasePartOfUnderlineThenUndo(hand, underline, pause);
    const to = (performance.now() - opened) / 1000;

    await page.context().close();
    videoToWebp(await page.video().path(), { from, to, pausedSeconds: paused / 1000 }, webp);
  } finally {
    rmSync(videos, { recursive: true, force: true });
  }
  const bytes = statSync(webp).size;
  if (bytes > WEBP_MAX_BYTES) {
    throw new Error(`demo.webp is ${bytes} bytes, more than ${WEBP_MAX_BYTES}`);
  }
  return bytes;
}

async function throwIfButtonsReachPastScreen(page, screenWidth) {
  const rightmost = await withFixedFont(page, () =>
    page.evaluate(() =>
      Math.max(
        document.documentElement.scrollWidth,
        ...[...document.querySelectorAll("button, label")].map(
          (control) => control.getBoundingClientRect().right,
        ),
      ),
    ),
  );
  if (rightmost > screenWidth) {
    throw new Error(`The demo is ${rightmost}px wide on a screen ${screenWidth}px wide`);
  }
}

async function throwIfPhoneIsTooNarrow(browser, url) {
  const page = await openDemo(browser, url, {
    viewport: NARROWEST_PHONE,
    hasTouch: true,
    isMobile: true,
  });
  await throwIfButtonsReachPastScreen(page, NARROWEST_PHONE.width);
  await page.context().close();
}

async function shootStill(browser, url, { viewport, deviceScaleFactor, touch, layout }) {
  const page = await openDemo(browser, url, {
    viewport,
    deviceScaleFactor,
    hasTouch: touch,
    isMobile: touch,
    colorScheme: "light",
  });
  await startBlank(page);
  const noFrames = async () => {};
  const input = touch ? await touchInput(page) : mouseInput(page, noFrames);
  const hand = handOn(page, input, noFrames);
  const { house } = await drawHelloHouseAndFrame(page, hand, layout);
  await showPointsOfHouse(hand, house);
  await page.evaluate(() => new Promise((shown) => requestAnimationFrame(shown)));
  const png = await page.screenshot();
  await page.context().close();
  return png;
}

async function shootTop(browser, url, { viewport, touch }) {
  const page = await openDemo(browser, url, {
    viewport,
    deviceScaleFactor: 2,
    hasTouch: touch,
    isMobile: touch,
    colorScheme: "light",
    acceptDownloads: true,
  });
  const shots = [];
  const input = touch ? await touchInput(page) : mouseInput(page, async () => {});
  const { doodle, area } = doodleOf(touch ? "tall" : "wide");
  // The first drawing is on an infinite canvas, its area as large as the canvas lets it be, in the middle
  const room = await page.locator(".p2d-app-canvas").boundingBox();
  const scale = Math.min(room.width / area.width, room.height / area.height);
  const board = {
    x: room.x + (room.width - area.width * scale) / 2,
    y: room.y + (room.height - area.height * scale) / 2,
    width: area.width * scale,
    height: area.height * scale,
  };
  const at = (x, y) => [board.x + board.width * x, board.y + board.height * y];
  const through = (...corners) =>
    corners.slice(1).flatMap((corner, i) => straightLine(corners[i], corner).slice(1));
  const drag = async (points) => {
    await input.press(points[0]);
    for (const point of points.slice(1)) await input.move(point);
    await page.waitForTimeout(STILL_BEFORE_LIFTING_MS);
    await input.release();
    await page.waitForTimeout(FINGER_OFF_THE_SCREEN_MS);
  };
  const press = (point) => drag([point]);
  const pressTwice = async (point) => {
    await input.press(point);
    await input.release();
    await press(point);
  };
  const expect = async (what, test, arg) => {
    const ok = await page.waitForFunction(test, arg, { timeout: 3000 }).then(
      () => true,
      () => false,
    );
    if (ok) return;
    const file = resolve(outDir, `failed-top-${viewport.width}x${viewport.height}.png`);
    writeFileSync(file, await page.screenshot());
    throw new Error(`On the top page, ${what} did not happen. See ${file}`);
  };
  const shapes = (count) =>
    expect(
      `${count} shapes in the layers`,
      (n) => document.querySelectorAll(".p2d-layer-row").length === n,
      count,
    );
  const tap = async (selector) => {
    await input.tap(page.locator(selector).first());
    await page.waitForTimeout(FINGER_OFF_THE_SCREEN_MS);
  };
  const GROUP = { tool: ".p2d-toolbar", color: ".p2d-palette", width: ".p2d-widths" };
  const tapLocator = async (locator) => {
    await input.tap(locator);
    await page.waitForTimeout(FINGER_OFF_THE_SCREEN_MS);
  };
  const pick = async (name, value) => {
    await pickControl(page, tapLocator, name, value);
    await expect(
      `picking the ${name} ${value}`,
      ([group, want]) => document.querySelector(`${group} input:checked`)?.value === want,
      [GROUP[name], value],
    );
  };
  const button = (name) => `.p2d-app button[aria-label="${name}"]`;
  const row = (fromBottom) => `.p2d-layer-row:nth-last-child(${fromBottom})`;
  const colorAt = ([x, y]) =>
    page.evaluate(
      ([x, y]) => {
        const canvas = document.querySelector(".p2d-app-canvas");
        const box = canvas.getBoundingClientRect();
        const scale = canvas.width / box.width;
        // A copy for each read: reading the canvas of the app again and again makes Chromium warn
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        const ctx = copy.getContext("2d");
        ctx.drawImage(canvas, 0, 0);
        const { data } = ctx.getImageData(
          Math.round((x - box.left) * scale) - 4,
          Math.round((y - box.top) * scale) - 4,
          9,
          9,
        );
        let most = [255, 255, 255];
        for (let i = 0; i < data.length; i += 4) {
          const rgb = [data[i], data[i + 1], data[i + 2]];
          if (Math.max(...rgb) - Math.min(...rgb) > Math.max(...most) - Math.min(...most)) {
            most = rgb;
          }
        }
        return most;
      },
      [x, y],
    );
  const expectColor = async (what, point, isIt) => {
    await page.waitForTimeout(100);
    const rgb = await colorAt(point);
    if (!isIt(rgb)) throw new Error(`On the top page, ${what}: the line is rgb(${rgb})`);
  };
  const red = ([r, g, b]) => r > 150 && g < 110 && b < 110;
  const blue = ([r, , b]) => b > 150 && r < 110;

  // The underline, and the group of the letters
  await shapes(2);
  await expect(
    "hiding the hint on the first drawing",
    () => document.querySelector(".p2d-app-hint")?.hidden,
  );
  await expect(
    "a first drawing on an infinite canvas (the zoom has the button that fits everything drawn)",
    () => document.querySelectorAll(".p2d-zoom-button").length === 4,
  );
  // The letters play from the start, and only at rest are they where the data says
  await tap(button("Stop"));
  await expect(
    "stopping the motions of the first drawing",
    (play) => document.querySelector(play),
    button("Play"),
  );
  const onLetter = (id, i) => {
    const [x, y] = nodesOfPath(doodle.shapes[id].d).at(i);
    return [board.x + (x / area.width) * board.width, board.y + (y / area.height) * board.height];
  };
  const dark = (rgb) => Math.max(...rgb) < 110;
  for (const [id, isIt] of [
    ["p", dark],
    ["two", blue],
    ["w", dark],
  ]) {
    await expectColor(
      `the letter ${id} of the first drawing in the middle of the canvas`,
      onLetter(id, -1),
      isIt,
    );
  }
  // What the font of the machine does is not what this checks (a word is wider in one font than in
  // another, so the rows of a header are not the same on a Mac and on Linux): with the real font, the
  // header has its name and the three links, and nothing of it reaches past the screen
  await expect("a header of a name and three links, none of them past the screen", () => {
    const header = document.querySelector("header");
    const links = [...header.querySelectorAll("nav a")].map((a) => a.textContent.trim());
    const parts = [...header.querySelectorAll("h1, nav")];
    return (
      header.querySelector("h1").textContent.trim() === "path2draw" &&
      links.join() === "Docs,Examples,GitHub" &&
      header.scrollWidth <= header.clientWidth &&
      parts.every((part) => part.getBoundingClientRect().right <= innerWidth)
    );
  });
  await withFixedFont(page, async () => {
    await expect("a header of a name and three links, on one row", () => {
      const header = document.querySelector("header");
      const parts = [...header.querySelectorAll("h1, nav")];
      const middles = parts
        .map((part) => {
          const box = part.getBoundingClientRect();
          return box.top + box.height / 2;
        })
        .sort((a, b) => a - b);
      const rows = middles.filter((y, i) => i === 0 || y - middles[i - 1] > 12).length;
      return rows <= 1;
    });
  });
  shots.push(["-first", await page.screenshot()]);
  await pick("tool", "select");
  // Once more than a shape of its own needs: the first two go into the group, to the letter
  await pressTwice(onLetter("p", 2));
  await pressTwice(onLetter("p", 2));
  await expect(
    "selecting the p of the first drawing with the select tool",
    (want) => {
      const current = document.querySelector('.p2d-layer-row[aria-current="true"]');
      return current !== null && current === document.querySelector(want);
    },
    `.p2d-layer-children > ${row(1)}`,
  );
  const [cornerX, cornerY] = onLetter("p", 0);
  const around = { x: cornerX - 14, y: cornerY - 14, width: 28, height: 28 };
  const handlePixels = await handlePixelsIn(browser, await page.screenshot({ clip: around }));
  if (handlePixels < 10) throw new Error("The select tool shows no handle on the end of the p");
  shots.push(["-selected", await page.screenshot()]);
  await pick("tool", "pen");
  await tap(button("New page"));
  await shapes(0);

  await expect("the hint on the blank drawing", () => {
    const hint = document.querySelector(".p2d-app-hint");
    return hint && !hint.hidden;
  });
  shots.push(["-empty", await page.screenshot()]);
  await drag(through(at(0.08, 0.25), at(0.16, 0.1), at(0.24, 0.25), at(0.32, 0.1), at(0.4, 0.25)));
  await pick("tool", "rect");
  await pick("color", RED);
  await pick("width", THICK);
  await drag(straightLine(at(0.12, 0.4), at(0.5, 0.62)));
  await pick("tool", "line");
  await pick("color", BLUE);
  await pick("width", "2");
  await drag(straightLine(at(0.62, 0.15), at(0.9, 0.6)));
  await pick("tool", "pen");
  await pick("color", GREEN);
  await pick("width", MEDIUM);
  await drag(through(at(0.08, 0.88), at(0.2, 0.72), at(0.32, 0.88), at(0.44, 0.72)));
  await pick("tool", "rect");
  await pick("color", ORANGE);
  await drag(straightLine(at(0.6, 0.7), at(0.9, 0.9)));
  await shapes(5);
  await expect("hiding the hint", () => document.querySelector(".p2d-app-hint")?.hidden);

  await pick("tool", "eraser");
  await drag(straightLine(at(0.24, 0.02), at(0.24, 0.32)));
  await shapes(4);
  await tap(button("Undo"));
  await shapes(5);
  await pick("tool", "partEraser");
  await drag(straightLine(at(0.26, 0.68), at(0.26, 0.97)));
  await shapes(6);
  await tap(button("Undo"));
  await shapes(5);

  const selected = (fromBottom) =>
    expect(
      `selecting the shape ${fromBottom} from the bottom`,
      (want) => {
        const current = document.querySelector('.p2d-layer-row[aria-current="true"]');
        return current !== null && current === document.querySelector(want);
      },
      row(fromBottom),
    );
  await pick("tool", "select");
  await press(at(0.12, 0.51));
  await selected(2);
  await press(at(0.76, 0.375));
  await selected(3);
  const onTheLine = at(0.704, 0.285);
  await expectColor("before the recolor", onTheLine, blue);
  await pickLineColorInStyle(page, tapLocator, RED);
  await expectColor("after picking red with the line selected", onTheLine, red);
  await tap(button("Undo"));
  await expectColor("after Undo", onTheLine, blue);
  await tap(button("Redo"));
  await expectColor("after Redo", onTheLine, red);
  if (touch) shots.push(["", await page.screenshot()]);

  await tap(button("New page"));
  await shapes(0);
  await tap(button("Undo"));
  await shapes(5);

  for (const format of ["svg", "png"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }).catch(async (error) => {
        const file = resolve(outDir, `failed-top-${viewport.width}x${viewport.height}.png`);
        writeFileSync(file, await page.screenshot());
        throw new Error(`The ${format} button downloaded nothing. See ${file}`, { cause: error });
      }),
      (async () => {
        await tap(button("Save"));
        await tap(`.p2d-export-menu button[value="${format}"]`);
        // The SVG has a panel of choices, whose own button saves the file
        if (format === "svg") await tap(".p2d-svg-save");
      })(),
    ]);
    if (download.suggestedFilename() !== `drawing.${format}`) {
      throw new Error(`The ${format} button downloaded ${download.suggestedFilename()}`);
    }
  }

  const openLayers = async () => {
    await tap(button("Layers"));
    await expect("showing the layers", () => {
      const toggle = document.querySelector(".p2d-app-toggle");
      const side = document.getElementById(toggle?.getAttribute("aria-controls") ?? "");
      return toggle?.getAttribute("aria-expanded") === "true" && side?.checkVisibility();
    });
  };
  await openLayers();
  await tap(`${row(4)} button[aria-label="Hide"]`);
  await tap(`${row(2)} button[aria-label="Lock"]`);

  await page.reload();
  await page.waitForSelector(`:is(${BOARD}):not([hidden])`);
  await shapes(5);
  await openLayers();
  await expect(
    "keeping the drawing, its hidden shape and its locked shape after a reload",
    () =>
      document.querySelector(".p2d-layer-row:nth-last-child(4)")?.hasAttribute("data-hidden") &&
      document.querySelector(".p2d-layer-row:nth-last-child(2)")?.hasAttribute("data-locked"),
  );
  await page.evaluate(() => new Promise((shown) => requestAnimationFrame(shown)));
  shots.push([touch ? "-layers" : "", await page.screenshot()]);
  const saved = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  await page.context().close();
  return { shots, saved };
}

async function shootSavedElsewhere(browser, url, viewport, saved) {
  const page = await openDemo(browser, url, {
    viewport,
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, saved]);
  await page.reload();
  await page.waitForSelector(`:is(${BOARD}):not([hidden])`);
  const count = Object.keys(JSON.parse(saved).shapes).length;
  const shown = await page
    .waitForFunction((n) => document.querySelectorAll(".p2d-layer-row").length === n, count, {
      timeout: 3000,
    })
    .then(
      () => true,
      () => false,
    );
  if (!shown) throw new Error(`A saved drawing of ${count} shapes was not what the demo showed`);
  await page.evaluate(() => new Promise((shown) => requestAnimationFrame(shown)));
  const png = await page.screenshot();
  await page.context().close();
  return png;
}

if (mode === "readme") throwUnlessCommandsAreThere();
mkdirSync(outDir, { recursive: true });
const server = urlArg ? undefined : await createServer({ root: demo, logLevel: "error" });
await server?.listen();
const base = urlArg ?? server.resolvedUrls.local[0];
// On a Mac, the GPU: headless Chromium draws with SwiftShader on the CPU otherwise
const browser = await chromium.launch({
  args:
    process.platform === "darwin"
      ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
      : [],
});
try {
  if (mode === "--top") {
    let savedOnPhone;
    for (const shot of TOP_SHOTS) {
      const { shots, saved } = await shootTop(browser, base, shot);
      if (shot.touch) savedOnPhone = saved;
      for (const [suffix, png] of shots) {
        const file = resolve(outDir, `${shot.name}${suffix}.png`);
        writeFileSync(file, png);
        console.log(file);
      }
    }
    const wide = TOP_SHOTS.find((shot) => !shot.touch);
    const file = resolve(outDir, `${wide.name}-from-phone.png`);
    writeFileSync(file, await shootSavedElsewhere(browser, base, wide.viewport, savedOnPhone));
    console.log(file);
  } else {
    const bytes = await recordDesktopWebp(browser, base, resolve(outDir, "demo.webp"));
    console.log(`demo.webp ${(bytes / 1000).toFixed(0)} kB`);
    await throwIfPhoneIsTooNarrow(browser, base);
    writeFileSync(resolve(outDir, "demo.png"), await shootStill(browser, base, PHONE_STILL));
    console.log("demo.png");
  }
} finally {
  await browser.close();
  await server?.close();
}
