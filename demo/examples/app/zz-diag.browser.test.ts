import { it } from "vitest";
import { cdp, page, server } from "vitest/browser";
import { frames, setup } from "../../testing/app-main-mount.ts";
import { selectApp } from "../../testing/select-app.ts";

const S = { strokeStyle: "#111111", lineWidth: 6, fillStyle: "#cccccc" };
const shapes = [
  { id: "a", d: "M100 100H200V200H100Z", style: S },
  { id: "b", d: "M300 100H400V200H300Z", style: S },
  { id: "c", d: "M100 300H200V400H100Z", style: S },
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

for (const lang of ["en", "ja"] as const) {
  it(`bar ${lang}`, () => {
    const t = selectApp(shapes, { lang });
    const container = t.root.parentElement as HTMLElement;
    container.style.width = "320px";
    t.root.style.setProperty("--p2d-target", "44px");
    const bar = t.root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
    const group = t.drawing.group(["a", "b"]) as string;
    for (const ids of [["a", "c"], [group]]) {
      t.drawing.select(ids);
      const chosen = bar.dataset.p2dNarrow;
      const max = bar.style.maxWidth;
      bar.style.maxWidth = "";
      const widths: string[] = [];
      for (const narrow of ["captions-below", "icons"]) {
        bar.dataset.p2dNarrow = narrow;
        widths.push(`${narrow}:${bar.getBoundingClientRect().width}`);
      }
      const font = getComputedStyle(bar.querySelector("button") as Element).fontFamily;
      console.log(
        `DIAG ${server.browser} bar ${lang} max=${max} chosen=${chosen} ${widths} font=${font.slice(0, 30)}`,
      );
    }
  });
}

for (const watched of [false, true]) {
  for (let round = 0; round < 3; round++) {
    it(`notice ${watched} ${round}`, async () => {
      await page.viewport(390, 780);
      const { app, root } = setup({ tool: "select" }, 390, 780);
      const { drawing } = app;
      await frames();
      drawing.update([{ id: "a", d: "M-2000 -2000H4000V4000H-2000Z", style: S }]);
      drawing.select(["a"]);
      const bar = root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
      await frames();
      const input = root.querySelector<HTMLInputElement>("input[type=file]") as HTMLInputElement;
      const files = new DataTransfer();
      files.items.add(new File(["not a picture"], "broken.png", { type: "image/png" }));
      input.files = files.files;
      const start = performance.now();
      const ms = () => `${Math.round(performance.now() - start)}ms`;
      const log: string[] = [];
      const observer = new ResizeObserver((entries) => {
        log.push(
          `${ms()} RO(${entries.map((e) => `${e.contentRect.width}x${e.contentRect.height}`)})`,
        );
      });
      if (watched) observer.observe(root.querySelector(".p2d-notice") as HTMLElement);
      input.dispatchEvent(new Event("change", { bubbles: true }));
      let last = "";
      const look = () => {
        const box = root.querySelector(".p2d-notice")?.getBoundingClientRect();
        const at = bar.getBoundingClientRect();
        const now = `bar=${at.top},${at.left},${at.right},h${at.height} notice=${box ? `${box.top},${box.left},${box.right},h${box.height}` : "none"}`;
        if (now !== last) log.push(`${ms()} ${now}`);
        last = now;
      };
      while (performance.now() - start < 700) {
        await sleep(5);
        look();
      }
      let raf = 0;
      const count = () => {
        raf++;
        if (raf < 3) requestAnimationFrame(count);
      };
      requestAnimationFrame(count);
      await sleep(100);
      log.push(`raf=${raf}`);
      look();
      root.style.outline = "1px solid red";
      await sleep(100);
      log.push("painted");
      look();
      observer.disconnect();
      console.log(`DIAG ${server.browser} notice watched=${watched} ${log.join(" | ")}`);
      await page.viewport(1280, 800);
    });
  }
}

it.runIf(server.browser === "chromium")(
  "tap",
  async () => {
    for (let i = 0; i < 20; i++) {
      await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      const { app, root, container } = setup({}, 390, 700);
      const face = root.querySelector<HTMLElement>(
        '.p2d-tool[data-tool="rect"] .p2d-tool-face',
      ) as HTMLElement;
      const box = face.getBoundingClientRect();
      const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const start = performance.now();
      const ms = () => (performance.now() - start).toFixed(1);
      const log: string[] = [];
      const events = new AbortController();
      for (const type of [
        "touchstart",
        "touchend",
        "touchcancel",
        "pointerdown",
        "pointerup",
        "pointercancel",
        "mousedown",
        "click",
        "contextmenu",
      ]) {
        window.addEventListener(
          type,
          (event) => {
            const on = event.target instanceof Element ? event.target.className : "?";
            log.push(`${type}@${ms()} on ${typeof on === "string" ? on : "svg"}`);
          },
          { capture: true, signal: events.signal },
        );
      }
      await cdp().send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      log.push(`START-ACK@${ms()}`);
      await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      log.push(`END-ACK@${ms()}`);
      await frames();
      log.push(`FRAMES@${ms()} tool=${app.tool}`);
      const early = app.tool !== "rect";
      if (early) {
        await sleep(600);
        log.push(`LATER@${ms()} tool=${app.tool}`);
        const now = face.getBoundingClientRect();
        log.push(`moved=${now.left - box.left},${now.top - box.top}`);
      }
      if (early || i < 2) console.log(`DIAG tap ${i} early=${early} ${log.join(" | ")}`);
      events.abort();
      app.destroy();
      container.remove();
      await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
    console.log("DIAG tap done");
  },
  30_000,
);
