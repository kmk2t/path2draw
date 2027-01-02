//   node scripts/examples-check.mjs                  the check (bun run test:browser)
//   node scripts/examples-check.mjs --shots <folder> the check, and the pictures of Chromium: list-390x844.png, own-toolbar-1280x800.png…
//   node scripts/examples-check.mjs --previews [names] writes examples/<name>/preview.webp, the pictures of the list
// PATH2DRAW_BROWSERS=chromium narrows the browsers, as in packages/path2draw.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { createServer } from "vite";
import { examplePages, movedPages, movedToPages } from "../vite.config.ts";
import { withFixedFont } from "./fixed-font.ts";
import { HELLO } from "./hello-path.mjs";
import { PREVIEW_FILE, takePreview } from "./previews.mjs";
import { requestLog } from "./request-log.mjs";

const demo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const examples = resolve(demo, "examples");
const documents = resolve(demo, "../packages/path2draw/docs");
const [mode, folder] = process.argv.slice(2);
const shotsDir = mode === "--shots" ? resolve(folder ?? "") : undefined;
if (mode === "--shots" && !folder) {
  console.error("usage: node scripts/examples-check.mjs --shots <folder to write to>");
  process.exit(2);
}
/** The name of a page beside the examples, from its address in the site: ../readme */
const pageOf = (address) => `../${address.replace(/\/$/, "")}`;
const SIZES = [
  { name: "390x844", viewport: { width: 390, height: 844 }, touch: true, deviceScaleFactor: 2 },
  { name: "1280x800", viewport: { width: 1280, height: 800 }, touch: false, deviceScaleFactor: 1 },
  {
    name: "360x780",
    viewport: { width: 360, height: 780 },
    touch: true,
    deviceScaleFactor: 2,
    only: "chromium",
  },
];
const CANVAS = ".p2d-app-canvas, #board, #ann-board";
const PAPER = ".p2d-app-paper, #board, #ann-board";
const HELLO_SIZE = { width: 252, height: 104 };
const PICTURE_SVG_SIZE = "960x640"; // examples/annotate-image/picture.svg
const RED_PIXELS_OF_A_STROKE = 500;

const frames = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
const pixelsOf = (page) =>
  page
    .locator(CANVAS)
    .first()
    .evaluate((canvas) => canvas.toDataURL());

async function drawHello(page, shareOfCanvasWidth = 0.6) {
  await page.locator(CANVAS).first().scrollIntoViewIfNeeded();
  const box = await page.locator(PAPER).first().boundingBox();
  const scale = Math.min(
    (box.width * shareOfCanvasWidth) / HELLO_SIZE.width,
    (box.height * 0.5) / HELLO_SIZE.height,
  );
  const x = box.x + (box.width - HELLO_SIZE.width * scale) / 2;
  const y = box.y + (box.height - HELLO_SIZE.height * scale) / 2;
  const points = await page.evaluate(
    ({ d, x, y, scale }) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      const length = path.getTotalLength();
      const count = Math.ceil((length * scale) / 6);
      return Array.from({ length: count + 1 }, (_, i) => {
        const p = path.getPointAtLength((length * i) / count);
        return [x + p.x * scale, y + p.y * scale];
      });
    },
    { d: HELLO, x, y, scale },
  );
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...point);
  await page.mouse.up();
  await frames(page);
}

const downloadPng = async (page) => {
  await page.locator("#app .p2d-export > button").click();
  await page.locator('#app .p2d-export-menu button[value="png"]').click();
};

const until = (page, what, test, arg) =>
  page.waitForFunction(test, arg, { timeout: 5000 }).catch(() => {
    throw new Error(`${what} did not happen`);
  });

function showsBlueCenter(selector) {
  const canvas = document.querySelector(selector);
  const probe = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, canvas.width / 2, canvas.height / 2, 1, 1, 0, 0, 1, 1);
  const [red, , blue, alpha] = ctx.getImageData(0, 0, 1, 1).data;
  return blue > red + 30 && alpha === 255;
}

const allDisabled = (selector) =>
  [...document.querySelectorAll(`${selector} button, ${selector} fieldset`)]
    .filter((e) => !e.matches(".p2d-app-toggle, .p2d-layers-close"))
    .every((e) => e.matches(":disabled"));

async function pickColorAndDrawAgainForTheScreenshot(page, color) {
  await page.locator("#color").evaluate((input, color) => {
    input.value = color;
    input.dispatchEvent(new Event("input"));
  }, color);
  await drawHello(page);
}

const BEFORE_STROKE = {
  async text(page) {
    await page.locator("#tool-pen").click();
  },
  async images(page) {
    await until(page, "the starting picture", showsBlueCenter, "#board");
    await page.locator("#tool-pen").click();
  },
  async "app-animate"(page) {
    await page.locator('#app .p2d-toolbar [data-tool="pen"]').click();
  },
  async "app-trace"(page) {
    await page.locator('#app button[aria-label="Convert to shapes"]').waitFor();
    await page.locator('#app .p2d-toolbar [data-tool="pen"]').click();
  },
  async trace(page) {
    await until(page, "the traced photo", () =>
      document.querySelector("#status").textContent.includes("selected as one group"),
    );
    await page.locator("#tool-pen").click();
  },
};

const AFTER_STROKE = {
  async app(page) {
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
    await page.locator('input[type="file"]').setInputFiles({
      name: "landscape.png",
      mimeType: "image/png",
      buffer: Buffer.from(base64, "base64"),
    });
    await until(page, "the inserted picture", showsBlueCenter, CANVAS);
  },
  async text(page) {
    const before = await pixelsOf(page);
    await page.locator("#tool-text").click();
    const box = await page.locator(CANVAS).first().boundingBox();
    await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.85);
    await until(page, "the text field", () => document.activeElement?.tagName === "TEXTAREA");
    await page.keyboard.type("Hello");
    await page.keyboard.press("Escape");
    await until(page, "the field ending", () => !document.querySelector("textarea"));
    await frames(page);
    if ((await pixelsOf(page)) === before) throw new Error("the text does not show on the canvas");
  },
  async "own-toolbar"(page, { blank }) {
    await page.locator("#undo").click();
    await frames(page);
    if ((await pixelsOf(page)) !== blank) throw new Error("Undo did not take the stroke away");
    await until(page, "Undo turning off", () => document.querySelector("#undo").disabled);
    await pickColorAndDrawAgainForTheScreenshot(page, "#e03131");
  },
  async "sign-and-send"(page) {
    await page.locator("button[type=submit]").click();
    await until(page, "app.disabled while sending", allDisabled, "#signature");
    await until(page, "the sent PNG", () => {
      const img = document.querySelector("#sent");
      return !img.hidden && img.complete && img.naturalWidth > 0;
    });
    await until(
      page,
      "app.disabled = false after sending",
      () =>
        document.querySelector("#status").textContent.startsWith("Sent") &&
        [...document.querySelectorAll("#signature button")].some((b) => !b.disabled),
    );
  },
  async "annotate-image"(page) {
    // The canvas as it is handed to the encoder (an OffscreenCanvas, or a document canvas where
    // there is none): the PNG itself is the browser's work
    await page.evaluate(() => {
      const record = (canvas, type) => {
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let red = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 200 && data[i + 1] < 80 && data[i + 2] < 80) red++;
        }
        window.handedToEncoder = {
          size: `${canvas.width}x${canvas.height}`,
          type: type ?? "image/png",
          cornerIsSkyNotWhite: data[0] < 200 && data[3] === 255,
          red,
        };
      };
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        record(this, type);
        return encode.call(this, callback, type, quality);
      };
      if (typeof OffscreenCanvas === "function") {
        const encodeOffscreen = OffscreenCanvas.prototype.convertToBlob;
        OffscreenCanvas.prototype.convertToBlob = function (options) {
          record(this, options?.type);
          return encodeOffscreen.call(this, options);
        };
      }
    });
    const [download] = await Promise.all([page.waitForEvent("download"), downloadPng(page)]);
    if (download.suggestedFilename() !== "annotated.png") {
      throw new Error(`PNG downloaded ${download.suggestedFilename()}`);
    }
    const saved = await page.evaluate(() => window.handedToEncoder);
    const hasTheLines = saved?.red >= RED_PIXELS_OF_A_STROKE;
    const png = saved?.type === "image/png";
    if (saved?.size !== PICTURE_SVG_SIZE || !png || !saved.cornerIsSkyNotWhite || !hasTheLines) {
      throw new Error(`PNG did not hand over the picture with the lines: ${JSON.stringify(saved)}`);
    }
  },
  async "zoom-and-resize"(page) {
    const level = () => page.locator("#reset").textContent();
    await page.locator("#zoom-in").click();
    if ((await level()) !== "125%") throw new Error(`the zoom shows ${await level()}, not 125%`);
    await page.locator("#reset").click();
    if ((await level()) !== "100%") throw new Error("the zoom did not go back to 100%");
    await page.locator("#move").click();
    const box = await page.locator(CANVAS).first().boundingBox();
    const at = (x, y) => [box.x + (box.width * x) / 800, box.y + (box.height * y) / 600];
    const filled = (x, y) =>
      page
        .locator(CANVAS)
        .first()
        .evaluate(
          (canvas, [fx, fy]) => {
            const copy = new OffscreenCanvas(canvas.width, canvas.height);
            const ctx = copy.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(canvas, 0, 0);
            const { data } = ctx.getImageData(fx * canvas.width, fy * canvas.height, 1, 1);
            return data[2] > 200 && data[0] < 200;
          },
          [x / 800, y / 600],
        );
    if (await filled(225, 185)) throw new Error("the shape already reached its new corner");
    await page.mouse.click(...at(130, 110));
    await page.mouse.move(...at(200, 170));
    await page.mouse.down();
    await page.mouse.move(...at(230, 195), { steps: 4 });
    await page.mouse.move(...at(240, 205), { steps: 4 });
    await page.mouse.up();
    await frames(page);
    if (!(await filled(225, 185))) throw new Error("dragging the corner handle did not resize it");
  },
  async "app-theme"(page) {
    await page.locator('#looks [data-look="soft"]').click();
    const radius = await page
      .locator("#app")
      .evaluate((app) => app.style.getPropertyValue("--p2d-radius"));
    if (radius !== "18px")
      throw new Error(`The soft look sets --p2d-radius to ${radius}, not 18px`);
    const css = await page.locator("#css").textContent();
    if (!css.includes("--p2d-radius: 18px;")) throw new Error(`The CSS to copy is ${css}`);
  },
  async "japanese-dark"(page) {
    const theme = await page.locator("#app .p2d-app").getAttribute("data-p2d-theme");
    if (theme !== "dark") throw new Error(`The app is ${theme}, not dark`);
    if ((await page.locator('#app button[aria-label="元に戻す"]').count()) !== 1) {
      throw new Error("The app is not in Japanese (no 元に戻す)");
    }
    await page.locator("#disabled").check();
    await until(page, "app.disabled", allDisabled, "#app");
  },
  async room(page) {
    const lines = (canvas) =>
      page.locator(canvas).evaluate((canvas) => {
        const copy = new OffscreenCanvas(canvas.width, canvas.height);
        const ctx = copy.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(canvas, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let blue = 0;
        let orange = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] < 100 && data[i + 2] > 150) blue++;
          else if (data[i] > 200 && data[i + 2] < 100) orange++;
        }
        return { blue: blue > 0, orange: orange > 0 };
      });
    if (!(await lines("#bo-board")).blue) throw new Error("Ann's line does not show on Bo's copy");
    // Bo is a robot at first, and a person's pointer does not reach the canvas it draws on
    await page.locator("#robot").uncheck();
    await page.locator("#bo-board").scrollIntoViewIfNeeded();
    const box = await page.locator("#bo-board").boundingBox();
    const y = box.y + box.height * 0.85;
    await page.mouse.move(box.x + box.width * 0.25, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, y + 6, { steps: 6 });
    await page.mouse.move(box.x + box.width * 0.75, y, { steps: 6 });
    await page.mouse.up();
    await frames(page);
    if (!(await lines("#ann-board")).orange)
      throw new Error("Bo's line does not show on Ann's copy");
    await until(
      page,
      "the status naming who sent",
      () => document.querySelector("#status").textContent === "Bo sent 1 shape.",
    );
  },
};

const DIALOG = "dialog.p2d-dialog";
const dialogOpen = (page) =>
  until(
    page,
    "the dialog opening",
    (selector) => {
      const dialog = document.querySelector(selector);
      return dialog?.open && dialog.getAnimations().every((a) => a.playState === "finished");
    },
    DIALOG,
  );
const dialogClosed = (page) =>
  until(page, "the dialog closing", (selector) => !document.querySelector(selector), DIALOG);
// The dots behind an infinite canvas are half gray on white: red 191 where a dot covers a whole
// pixel (WebKit draws the canvas at 2× on a phone), lighter at its edges. A stroke is darker
const INK_IS_DARKER_THAN = 150;
const inked = (page) =>
  page
    .locator(CANVAS)
    .first()
    .evaluate((canvas, darkerThan) => {
      const copy = new OffscreenCanvas(canvas.width, canvas.height);
      const ctx = copy.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(canvas, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.length; i += 4) if (data[i] < darkerThan) return true;
      return false;
    }, INK_IS_DARKER_THAN);
const previewSrc = (page) => page.locator("#preview").getAttribute("src");

async function checkDialogPage(page, size) {
  const buttons = [
    ["full", "#full"],
    ["small", "#small"],
  ];
  let previous;
  for (const [mode, selector] of buttons) {
    await page.locator(selector).click();
    await dialogOpen(page);
    await frames(page);
    if (previous) {
      if (!(await inked(page))) throw new Error(`${mode} did not go on from the last drawing`);
    } else if (await inked(page)) {
      throw new Error("the first drawing is not blank");
    }
    await drawHello(page);
    if (!(await inked(page))) throw new Error(`the stroke does not show in the ${mode} dialog`);
    if (shotsDir && page.context().browser().browserType().name() === "chromium") {
      const file = resolve(shotsDir, `open-in-dialog-${mode}-open-${size.name}.png`);
      writeFileSync(file, await page.screenshot());
      console.log(file);
    }
    await page.locator(`${DIALOG} .p2d-dialog-done`).click();
    await dialogClosed(page);
    await until(page, `the PNG of ${mode}`, () => {
      const img = document.querySelector("#preview");
      return !img.hidden && img.complete && img.naturalWidth > 0;
    });
    const src = await previewSrc(page);
    if (src === previous) throw new Error(`${mode} did not make a new PNG`);
    previous = src;
  }
  await page.locator("#full").click();
  await dialogOpen(page);
  await page.locator(`${DIALOG} .p2d-dialog-cancel`).click();
  await dialogClosed(page);
  if ((await previewSrc(page)) !== previous) throw new Error("Cancel changed the PNG");
}

async function open(browser, url, { viewport, touch, deviceScaleFactor }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    hasTouch: touch,
    isMobile: touch && browser.browserType().name() === "chromium",
    colorScheme: "light",
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const logged = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") logged.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (error) => logged.push(`uncaught: ${error.message}`));
  const asked = requestLog();
  page.on("request", (request) => asked.start(request, request.url()));
  page.on("response", (response) => asked.note(response.request(), `status ${response.status()}`));
  page.on("requestfinished", (request) => asked.end(request));
  page.on("requestfailed", (request) => asked.end(request, request.failure()?.errorText));
  served.clear();
  try {
    await page.goto(url);
  } catch (error) {
    const why = [
      error.message,
      asked.report("the browser"),
      served.report("the server"),
      `the console: ${logged.join(" / ") || "nothing"}`,
    ];
    await context.close();
    throw new Error(why.join("\n  "));
  }
  return { page, logged };
}

async function checkLayout(page) {
  const wide = await withFixedFont(page, () =>
    page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  );
  if (wide > 0) throw new Error(`the page is ${wide}px wider than the screen`);
  // The preview of Save as SVG has no src until its panel opens
  const broken = await page.evaluate(() =>
    [...document.images]
      .filter((img) => img.hasAttribute("src"))
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.src),
  );
  if (broken.length > 0) throw new Error(`pictures that did not load: ${broken.join(", ")}`);
}

async function loadAllPictures(page) {
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => {
        img.loading = "eager";
        return img.decode().catch(() => {});
      }),
    ),
  );
}

async function checkList(page) {
  await page.waitForLoadState("load");
  await loadAllPictures(page);
  const cards = await page.locator(".card").evaluateAll((cards) =>
    cards.map((card) => ({
      page: card.querySelector("h2 a")?.getAttribute("href"),
      picture: card.querySelector("img")?.getAttribute("src"),
    })),
  );
  const links = cards.map((card) => card.page);
  const expected = [
    ...examplePages.map((name) => `./${name}/`),
    ...Object.values(movedToPages).map((address) => `../${address}`),
  ].sort();
  if (links.toSorted().join() !== expected.join())
    throw new Error(`the list links to ${links.join(", ")}`);
  const wrong = cards.filter(({ page, picture }) => picture !== `${page}${PREVIEW_FILE}`);
  if (wrong.length > 0)
    throw new Error(`cards without their picture: ${wrong.map((card) => card.page).join(", ")}`);
  const lists = await page.locator("main ul").count();
  if (lists !== 1) throw new Error(`the page has ${lists} lists, not one`);
  if ((await page.locator("#features").count()) !== 1)
    throw new Error("links to #features do not land anywhere");
}

async function checkDocuments(page) {
  const kept = readdirSync(resolve(demo, "testing/pages")).sort();
  const moved = Object.keys(movedPages).sort();
  if (kept.join() !== moved.join())
    throw new Error(`testing/pages has ${kept.join(", ")}; movedPages has ${moved.join(", ")}`);
  for (const [name, to] of Object.entries(movedToPages)) {
    const old = await (await fetch(new URL(`${name}/`, page.url()))).text();
    if (!old.includes(`url=../../${to}"`))
      throw new Error(`examples/${name}/ does not send the old address to ${to}`);
  }
  const links = await page
    .locator(".more a")
    .evaluateAll((all) => all.map((link) => link.getAttribute("href")));
  for (const [name, doc] of Object.entries(movedPages)) {
    if (!existsSync(resolve(documents, doc))) throw new Error(`docs/${doc} is not there`);
    const to = `docs/${doc.replace(/\.md$/, ".html")}`;
    if (!links.includes(`../${to}`)) throw new Error(`the list does not link to ${to}`);
    const old = await (await fetch(new URL(`${name}/`, page.url()))).text();
    if (!old.includes(`url=../../${to}"`))
      throw new Error(`examples/${name}/ does not send the old address to ${to}`);
    if (!(await fetch(new URL(`../${to}`, page.url()))).ok) throw new Error(`${to} is not served`);
  }
}

async function checkPage(browser, base, name, size) {
  const { page, logged } = await open(browser, new URL(name ? `${name}/` : "", base).href, size);
  try {
    if (name === "open-in-dialog") {
      await checkDialogPage(page, size);
    } else if (name) {
      await page.waitForSelector(CANVAS);
      await frames(page);
      const canvas = await page.locator(CANVAS).first().boundingBox();
      if (canvas.width < 250 || canvas.height < 180) {
        throw new Error(`the canvas is ${canvas.width}×${canvas.height}`);
      }
      await BEFORE_STROKE[name]?.(page);
      const blank = await pixelsOf(page);
      await drawHello(page);
      if ((await pixelsOf(page)) === blank)
        throw new Error("the stroke does not show on the canvas");
      await AFTER_STROKE[name]?.(page, { blank });
    } else {
      await checkList(page);
      await checkDocuments(page);
    }
    await checkLayout(page);
    if (logged.length > 0) throw new Error(`the console has:\n  ${logged.join("\n  ")}`);
    if (shotsDir && browser.browserType().name() === "chromium") {
      await page.evaluate(() => scrollTo(0, 0));
      const file = resolve(shotsDir, `${name.replace(/^\.\.\//, "") || "list"}-${size.name}.png`);
      // At 2×, the whole list is taller than Chromium on a GPU can capture
      writeFileSync(
        file,
        await page.screenshot({ fullPage: true, scale: name ? "device" : "css" }),
      );
      console.log(file);
    }
  } finally {
    await page.context().close();
  }
}

if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const served = requestLog();
const server = await createServer({
  configFile: resolve(demo, "vite.config.ts"),
  plugins: [
    {
      name: "log-what-is-served",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          served.start(response, request.url);
          response.on("finish", () => served.end(response));
          response.on("close", () => {
            if (!response.writableFinished) served.end(response, "closed before the end");
          });
          next();
        });
      },
    },
  ],
  logLevel: "error",
  server: { port: 0 },
});
await server.listen();
const base = new URL("examples/", server.resolvedUrls.local[0]).href;
const pages = [...examplePages, ...Object.values(movedToPages).map(pageOf)];
const only = process.env.PATH2DRAW_BROWSERS?.split(",");
const engines = [chromium, webkit].filter((engine) => !only || only.includes(engine.name()));
const failures = [];
try {
  for (const engine of mode === "--previews" ? [chromium] : engines) {
    // Chromium sends each mouse event only after the next frame (60 per second); without the limit
    // the frames come as fast as the page draws them, and a stroke of 300 points is 5 s faster.
    // On a Mac, the GPU (Metal): headless Chromium draws with SwiftShader on the CPU otherwise
    const gpu =
      process.platform === "darwin"
        ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
        : [];
    const browser = await engine.launch(
      engine === chromium ? { args: ["--disable-frame-rate-limit", ...gpu] } : {},
    );
    try {
      if (mode === "--previews") {
        const wanted = folder?.split(",");
        for (const name of pages.filter((name) => !wanted || wanted.includes(name))) {
          const file = resolve(examples, name, PREVIEW_FILE);
          writeFileSync(file, await takePreview(browser, new URL(`${name}/`, base).href, name));
          console.log(file);
        }
        continue;
      }
      for (const name of ["", ...pages]) {
        for (const size of SIZES.filter((s) => !s.only || s.only === engine.name())) {
          const label = `${engine.name()} ${size.name} examples/${name}`;
          try {
            await checkPage(browser, base, name, size);
            console.log(`OK ${label}`);
          } catch (error) {
            failures.push(`${label}: ${error.message}`);
            console.error(`NG ${label}: ${error.message}`);
          }
        }
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
if (failures.length > 0) process.exit(1);
