// The pictures of the cards of examples/index.html: `node scripts/examples-check.mjs --previews`.
// Each page is brought into a state that shows what it is about, and the parts named in `frame`
// are saved as examples/<name>/preview.webp.

export const PREVIEW_FILE = "preview.webp";
const SIZE = { width: 640, height: 400 };
const RATIO = SIZE.width / SIZE.height;
const MARGIN = 10;
// Keeps the address of the picture as large as a phone needs it, and the list light
const QUALITY = 0.82;

const frames = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
const wait = (page, ms) => page.waitForTimeout(ms);
const click = (page, selector) => page.locator(selector).first().click();

// Points are those of an 800 × 600 drawing, whatever the size of the canvas on the screen
async function surface(page, selector) {
  const element = page.locator(selector).first();
  await element.scrollIntoViewIfNeeded();
  const box = await element.boundingBox();
  return (x, y) => [box.x + (box.width * x) / 800, box.y + (box.height * y) / 600];
}

async function stroke(page, selector, points, { release = true } = {}) {
  const at = await surface(page, selector);
  await page.mouse.move(...at(...points[0]));
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...at(...point), { steps: 6 });
  if (release) await page.mouse.up();
  await frames(page);
}

const arc = (cx, cy, rx, ry = rx, from = 0, to = 2 * Math.PI) =>
  Array.from({ length: 33 }, (_, i) => {
    const angle = from + ((to - from) * i) / 32;
    return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
  });
const wave = (x, y, width, height, turns) =>
  Array.from({ length: 49 }, (_, i) => [
    x + (width * i) / 48,
    y + height * Math.sin((2 * Math.PI * turns * i) / 48),
  ]);
const star = (cx, cy, r) =>
  Array.from({ length: 11 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 ? r * 0.45 : r;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });

async function house(page, selector) {
  await stroke(page, selector, [
    [180, 470],
    [180, 280],
    [310, 160],
    [440, 280],
    [440, 470],
    [180, 470],
  ]);
  await stroke(page, selector, [
    [280, 470],
    [280, 360],
    [340, 360],
    [340, 470],
  ]);
}
const sun = (page, selector, x = 620, y = 150) => stroke(page, selector, arc(x, y, 60));
const setColor = (page, selector, color) =>
  page.locator(selector).evaluate((input, color) => {
    input.value = color;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, color);
const slide = async (page, id, value) => page.locator(`#${id}`).fill(String(value));

const APP_CANVAS = "#app .p2d-app-canvas";
const APP_PAPER = "#app .p2d-app-paper";
const appTool = (page, id) => click(page, `#app .p2d-toolbar [data-tool="${id}"]`);
const openList = async (page) => {
  const toggle = page.locator("#app .p2d-app-toggle");
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
};
const section = (page, name) =>
  page.locator(`#app details[data-section="${name}"]`).evaluate((details) => {
    details.open = true;
    details.scrollIntoView({ block: "nearest" });
  });
// The box of the app as large as a card is wide, so that the whole app is in the picture
const APP_STYLE =
  ".app { height: 450px !important; } #status { margin: 0 0 8px; } .page { max-width: 752px; }";
const APP = { viewport: { width: 752, height: 900 }, style: APP_STYLE, frame: "#app" };

async function scribble(page) {
  await appTool(page, "pen");
  await stroke(page, APP_PAPER, wave(120, 200, 420, 70, 2));
  await stroke(page, APP_PAPER, star(580, 380, 110));
}

async function landscape(page) {
  const base64 = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 360, height: 240 });
    const ctx = canvas.getContext("2d");
    const sky = ctx.createLinearGradient(0, 0, 0, 240);
    sky.addColorStop(0, "#74c0fc");
    sky.addColorStop(1, "#e7f5ff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 360, 240);
    ctx.fillStyle = "#37b24d";
    ctx.fillRect(0, 170, 360, 70);
    ctx.fillStyle = "#fcc419";
    ctx.beginPath();
    ctx.arc(290, 60, 34, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator('#app input[type="file"]').setInputFiles({
    name: "landscape.png",
    mimeType: "image/png",
    buffer: Buffer.from(base64, "base64"),
  });
  await page.locator('#app button[aria-label="Duplicate"]').waitFor();
  await frames(page);
}

// viewport: of the page. style: added for the picture only. frame: what the picture is of.
// fit: "contain" (all of frame), "cover" (its middle, filling the card) or "top" (its upper part)
export const PREVIEWS = {
  accessibility: {
    viewport: { width: 520, height: 800 },
    frame: "main",
    async prepare(page) {
      await stroke(page, "#board", star(220, 300, 140));
      await stroke(page, "#board", arc(520, 250, 110));
      await stroke(page, "#board", wave(360, 450, 340, 40, 2));
      await page.locator(".meta a").focus();
      await page.keyboard.press("Tab");
    },
  },
  agent: {
    viewport: { width: 900, height: 800 },
    style:
      "main { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; align-items: start; } .toolbar { grid-column: 1 / -1; } #surface, .try { display: none; } #result { margin: 0; height: 320px; }",
    frame: "main",
    async prepare(page) {
      await click(page, "#add");
      await click(page, "#move");
    },
  },
  animate: {
    viewport: { width: 960, height: 900 },
    frame: "main",
    async prepare(page) {
      await click(page, "#play");
      await wait(page, 1900);
    },
  },
  "annotate-image": {
    ...APP,
    async prepare(page) {
      await appTool(page, "pen");
      await stroke(page, APP_PAPER, arc(400, 300, 150, 120));
      await stroke(page, APP_PAPER, [
        [700, 90],
        [540, 220],
        [590, 215],
        [540, 220],
        [545, 170],
      ]);
    },
  },
  app: {
    ...APP,
    async prepare(page) {
      await landscape(page);
      await appTool(page, "pen");
      await stroke(page, APP_CANVAS, wave(120, 100, 300, 50, 2));
      await stroke(page, APP_CANVAS, star(660, 430, 90));
    },
  },
  "app-animate": {
    ...APP,
    async prepare(page) {
      await openList(page);
      await section(page, "motion");
      await page.locator('#app details[data-section="motion"] select').selectOption("scale");
      await section(page, "motion");
    },
  },
  "app-inspector": {
    ...APP,
    async prepare(page) {
      await openList(page);
      await section(page, "effects");
      await page.locator('#app details[data-section="effects"] input[type="checkbox"]').check();
    },
  },
  "app-keys": {
    viewport: { width: 440, height: 900 },
    frame: ".keys",
    async prepare() {},
  },
  "app-layers": {
    ...APP,
    async prepare(page) {
      await openList(page);
      await page.locator("#app .p2d-layer-name").nth(1).click();
    },
  },
  "app-own-tool": {
    ...APP,
    async prepare(page) {
      await appTool(page, "pen");
      await stroke(page, APP_CANVAS, wave(150, 220, 500, 40, 3));
      await appTool(page, "marker");
      await stroke(page, APP_CANVAS, wave(150, 400, 500, 50, 1));
    },
  },
  "app-toolbar": {
    ...APP,
    viewport: { width: 928, height: 900 },
    style: ".app { height: 560px !important; } .page { max-width: 928px; }",
    async prepare(page) {
      await appTool(page, "rect");
      await stroke(page, APP_CANVAS, [
        [160, 180],
        [380, 420],
      ]);
      // The ellipse shares a button with the rectangle: its key picks it
      await page.keyboard.press("o");
      await stroke(page, APP_CANVAS, [
        [440, 200],
        [660, 400],
      ]);
    },
  },
  "app-trace": {
    ...APP,
    async prepare(page) {
      await click(page, '#app button[aria-label="Convert to shapes"]');
      await page.waitForFunction(() =>
        /Shapes: \d/.test(document.querySelector(".p2d-convert [role=status]")?.textContent),
      );
    },
  },
  "app-zoom": {
    ...APP,
    async prepare(page) {
      await scribble(page);
      await click(page, "#app .p2d-zoom-level");
      await page.keyboard.press("+");
      await page.keyboard.press("+");
    },
  },
  "color-and-width": {
    viewport: { width: 700, height: 800 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await click(page, "#rect");
      await setColor(page, "#color", "#2f9e44");
      await page.locator("#fill").check();
      await stroke(page, "#board", [
        [380, 190],
        [700, 390],
      ]);
      await click(page, "#pen");
      await page.locator("#fill").uncheck();
      await setColor(page, "#color", "#f08c00");
      await slide(page, "width", 28);
      await stroke(page, "#board", wave(320, 490, 400, 50, 2));
    },
  },
  "custom-tool": {
    viewport: { width: 700, height: 800 },
    frame: "#board",
    fit: "cover",
    async prepare(page) {
      await stroke(page, "#board", [
        [200, 220],
        [200, 340],
      ]);
      await stroke(page, "#board", [
        [610, 200],
        [690, 220],
      ]);
      await stroke(
        page,
        "#board",
        [
          [430, 340],
          [580, 420],
        ],
        { release: false },
      );
    },
  },
  edit: {
    viewport: { width: 700, height: 800 },
    frame: "#board",
    fit: "cover",
    async prepare(page) {
      await stroke(page, "#board", [
        [625, 280],
        [560, 390],
      ]);
    },
  },
  effects: {
    viewport: { width: 960, height: 900 },
    frame: "main",
    async prepare(page) {
      await slide(page, "shadow", 34);
      await slide(page, "blur", 16);
    },
  },
  eraser: {
    viewport: { width: 700, height: 800 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await click(page, "#part");
      await stroke(page, "#board", [
        [330, 100],
        [330, 390],
      ]);
      await stroke(page, "#board", [
        [520, 100],
        [520, 390],
      ]);
      const at = await surface(page, "#board");
      await page.mouse.move(...at(520, 390));
      await frames(page);
    },
  },
  errors: {
    viewport: { width: 520, height: 900 },
    frame: "#form, #status, #board",
    fit: "top",
    async prepare(page) {
      await click(page, "#form button");
      await page.locator("#d").fill("M 100 100 L oops");
      await click(page, "#form button");
    },
  },
  export: {
    viewport: { width: 960, height: 900 },
    style:
      "main { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; align-items: start; } .toolbar { grid-column: 1 / -1; } #svg { margin: 0; max-height: 330px; overflow: hidden; white-space: pre-wrap; word-break: break-all; }",
    frame: "main",
    async prepare(page) {
      await stroke(page, "#board", star(400, 200, 130));
    },
  },
  "export-and-upload": {
    ...APP,
    style: `${APP_STYLE} .app { height: 340px !important; }`,
    frame: "#app, #status, #files",
    async prepare(page) {
      await scribble(page);
      await click(page, "#app .p2d-export > button");
      await click(page, '#app .p2d-export-menu button[value="png"]');
      await page.waitForFunction(() => document.querySelector("#files img")?.naturalWidth > 0);
    },
  },
  groups: {
    viewport: { width: 700, height: 900 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await click(page, "#group");
      await click(page, "#duplicate");
    },
  },
  history: {
    viewport: { width: 700, height: 800 },
    frame: ".toolbar, #board",
    fit: "top",
    async prepare(page) {
      await stroke(page, "#board", wave(100, 130, 600, 50, 2));
      await stroke(page, "#board", arc(280, 300, 90));
      await stroke(page, "#board", star(540, 300, 100));
      await click(page, "#undo");
    },
  },
  images: {
    viewport: { width: 700, height: 900 },
    frame: "#board",
    fit: "cover",
    async prepare(page) {
      await wait(page, 300);
      await click(page, "#tool-pen");
      await stroke(page, "#board", arc(600, 165, 110, 100));
      await stroke(page, "#board", wave(130, 420, 260, 35, 2));
    },
  },
  "infinite-canvas": {
    viewport: { width: 760, height: 700 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await house(page, "#board");
      await sun(page, "#board");
      await stroke(page, "#board", star(640, 400, 90));
      await click(page, "#zoom-out");
      await click(page, "#zoom-out");
    },
  },
  "japanese-dark": {
    ...APP,
    colorScheme: "dark",
    async prepare(page) {
      await scribble(page);
      await openList(page);
    },
  },
  mobile: {
    viewport: { width: 390, height: 844 },
    frame: "#board, .tools",
    async prepare(page) {
      await stroke(page, "#board", [
        [400, 480],
        [180, 260],
        ...arc(290, 220, 115, 110, Math.PI, 2 * Math.PI),
        ...arc(510, 220, 115, 110, Math.PI, 2 * Math.PI),
        [620, 260],
        [400, 480],
      ]);
    },
  },
  "open-in-dialog": {
    viewport: { width: 1024, height: 760 },
    frame: "dialog.p2d-dialog, #small",
    async prepare(page) {
      await click(page, "#small");
      await page.waitForFunction(() => {
        const dialog = document.querySelector("dialog.p2d-dialog");
        return dialog?.open && dialog.getAnimations().every((a) => a.playState === "finished");
      });
      await house(page, "dialog.p2d-dialog .p2d-app-paper");
      await sun(page, "dialog.p2d-dialog .p2d-app-paper");
    },
  },
  "own-toolbar": {
    viewport: { width: 700, height: 800 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await house(page, "#board");
      await setColor(page, "#color", "#f08c00");
      await sun(page, "#board");
      await setColor(page, "#color", "#2f9e44");
      await stroke(page, "#board", wave(80, 510, 640, 18, 5));
    },
  },
  paths: {
    viewport: { width: 700, height: 900 },
    frame: ".toolbar, #board, #status",
    async prepare(page) {
      for (const id of ["add-triangle", "add-circle", "add-triangle", "add-circle"]) {
        await click(page, `#${id}`);
      }
    },
  },
  pen: {
    viewport: { width: 700, height: 800 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await stroke(page, "#board", wave(100, 160, 600, 60, 3));
      await setColor(page, "#color", "#e03131");
      await stroke(page, "#board", arc(270, 390, 110));
      await setColor(page, "#color", "#2f9e44");
      await stroke(page, "#board", star(540, 390, 130));
    },
  },
  room: {
    viewport: { width: 760, height: 900 },
    style: ".notes { display: none; }",
    frame: "main .copy",
    async prepare(page) {
      await wait(page, 3500);
      await stroke(page, "#ann-board", star(230, 220, 130));
    },
  },
  "save-and-restore": {
    ...APP,
    style: `${APP_STYLE} .app { height: 380px !important; }`,
    frame: "#app, .actions",
    async prepare(page) {
      await appTool(page, "pen");
      await house(page, APP_PAPER);
      await sun(page, APP_PAPER);
      await click(page, "#reload");
      await page.waitForFunction(() =>
        document.querySelector("#status")?.textContent.startsWith("Restored"),
      );
    },
  },
  selection: {
    viewport: { width: 700, height: 800 },
    frame: "#board",
    fit: "cover",
    async prepare(page) {
      await stroke(page, "#board", [
        [560, 380],
        [540, 300],
      ]);
    },
  },
  "sign-and-send": {
    viewport: { width: 560, height: 900 },
    frame: "#form",
    async prepare(page) {
      const paper = "#signature .p2d-app-paper";
      await stroke(page, paper, [
        [120, 420],
        [190, 120],
        [230, 470],
        [280, 300],
        ...wave(300, 320, 180, 110, 3),
        [540, 180],
        [530, 420],
        [690, 260],
      ]);
      await stroke(page, paper, [
        [100, 500],
        [400, 470],
        [700, 490],
      ]);
      await click(page, "button[type=submit]");
      await page.waitForFunction(() =>
        document.querySelector("#status").textContent.startsWith("Sent"),
      );
    },
  },
  text: {
    viewport: { width: 700, height: 800 },
    frame: "#board",
    fit: "cover",
    async prepare(page) {
      const at = await surface(page, "#board");
      await page.mouse.click(...at(440, 340));
      await page.locator("textarea").waitFor();
      await page.keyboard.type("Type here");
    },
  },
  tools: {
    viewport: { width: 700, height: 900 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await click(page, "#tool-ellipse");
      await stroke(page, "#board", [
        [360, 80],
        [540, 240],
      ]);
      await click(page, "#tool-round");
      await stroke(page, "#board", [
        [90, 300],
        [300, 450],
      ]);
      await click(page, "#tool-line");
      await stroke(page, "#board", [
        [370, 450],
        [720, 300],
      ]);
      await click(page, "#tool-pen");
      await stroke(page, "#board", wave(360, 520, 360, 35, 2));
    },
  },
  trace: {
    viewport: { width: 960, height: 900 },
    // The toolbars are hidden after the sample is chosen
    frame: "#status, .pictures",
    async prepare(page) {
      await click(page, "#fruit");
      await page.waitForFunction(() =>
        document.querySelector("#status").textContent.includes("selected"),
      );
      await page.addStyleTag({ content: ".toolbar { display: none; }" });
    },
  },
  "zoom-and-resize": {
    viewport: { width: 700, height: 800 },
    frame: ".toolbar, #board",
    async prepare(page) {
      await click(page, "#move");
      const at = await surface(page, "#board");
      await page.mouse.click(...at(130, 110));
      await stroke(page, "#board", [
        [200, 170],
        [330, 280],
      ]);
      await click(page, "#zoom-in");
      // Back to the top left corner of the drawing, where the shape is
      await page.mouse.move(...at(400, 300));
      await page.mouse.wheel(-800, -800);
    },
  },
};

async function clipOf(page, { frame, fit = "contain" }) {
  const box = await page.locator(frame).evaluateAll((elements) => {
    const boxes = elements.map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
    const x = Math.min(...boxes.map((b) => b.left)) + scrollX;
    const y = Math.min(...boxes.map((b) => b.top)) + scrollY;
    return {
      x,
      y,
      width: Math.max(...boxes.map((b) => b.right)) + scrollX - x,
      height: Math.max(...boxes.map((b) => b.bottom)) + scrollY - y,
    };
  });
  let { x, y, width, height } = box;
  if (fit === "contain") {
    x -= MARGIN;
    y -= MARGIN;
    width += 2 * MARGIN;
    height += 2 * MARGIN;
  }
  const wide = width / height > RATIO;
  if (wide === (fit === "contain")) {
    const tall = width / RATIO;
    if (fit !== "top") y -= (tall - height) / 2;
    height = tall;
  } else if (fit === "top") {
    height = width / RATIO;
  } else {
    const across = height * RATIO;
    x -= (across - width) / 2;
    width = across;
  }
  return { x, y, width, height };
}

// Playwright takes PNG and JPEG only: the canvas of a blank page scales the picture and makes WebP
async function toWebp(browser, png) {
  const page = await browser.newPage();
  try {
    const url = await page.evaluate(
      async ({ base64, size, quality }) => {
        const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
        const bitmap = await createImageBitmap(blob, {
          resizeWidth: size.width,
          resizeHeight: size.height,
          resizeQuality: "high",
        });
        const canvas = Object.assign(document.createElement("canvas"), size);
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        return canvas.toDataURL("image/webp", quality);
      },
      { base64: png.toString("base64"), size: SIZE, quality: QUALITY },
    );
    return Buffer.from(url.split(",")[1], "base64");
  } finally {
    await page.close();
  }
}

export async function takePreview(browser, url, name) {
  const spec = PREVIEWS[name];
  if (!spec) throw new Error(`no picture is described for examples/${name} in previews.mjs`);
  const context = await browser.newContext({
    viewport: spec.viewport,
    deviceScaleFactor: 2,
    colorScheme: spec.colorScheme ?? "light",
    acceptDownloads: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await page.addStyleTag({ content: `.page > header { display: none; } ${spec.style ?? ""}` });
    await frames(page);
    await spec.prepare(page);
    await frames(page);
    const clip = await clipOf(page, spec);
    const png = await page.screenshot({ clip, fullPage: true });
    return await toWebp(browser, png);
  } finally {
    await context.close();
  }
}
