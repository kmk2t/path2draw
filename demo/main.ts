import type { Drawing, DrawingData } from "path2draw";
import { animate } from "path2draw/animate";
import { mountDrawingApp } from "path2draw/ui";
import area from "./sample/doodle-area.json";
import tall from "./sample/doodle-tall.json";
import wide from "./sample/doodle-wide.json";
import "./style.css";

type Area = { width: number; height: number };

const KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI = "path2draw-demo";

function hasSavedDrawing(): boolean {
  try {
    return localStorage.getItem(KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI) !== null;
  } catch {
    return false;
  }
}

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("demo: missing #app element");

/**
 * Zooms and scrolls so that `area` (drawing units, from 0, 0) is as large as the canvas lets it be, in
 * its middle: the first drawing of the demo is laid out in such an area, on an infinite canvas.
 */
function showArea(drawing: Drawing, canvas: HTMLCanvasElement, area: Area): void {
  const room = canvas.getBoundingClientRect();
  if (!(room.width > 0 && room.height > 0)) return;
  const before = {
    from: drawing.pointOf({ clientX: room.left, clientY: room.top }),
    to: drawing.pointOf({ clientX: room.right, clientY: room.bottom }),
  };
  const acrossAtZoomOne = (before.to.x - before.from.x) * drawing.view.zoom;
  const downAtZoomOne = (before.to.y - before.from.y) * drawing.view.zoom;
  drawing.changeCanvas({
    zoom: Math.min(acrossAtZoomOne / area.width, downAtZoomOne / area.height),
  });
  const from = drawing.pointOf({ clientX: room.left, clientY: room.top });
  const to = drawing.pointOf({ clientX: room.right, clientY: room.bottom });
  drawing.changeCanvas({
    scrollBy: {
      x: ((area.width - from.x - to.x) / 2) * (room.width / (to.x - from.x)),
      y: ((area.height - from.y - to.y) / 2) * (room.height / (to.y - from.y)),
    },
  });
}

const first = hasSavedDrawing()
  ? undefined
  : app.clientWidth >= app.clientHeight
    ? { data: wide, area: area.wide }
    : { data: tall, area: area.tall };
// The words of the app in the language of the browser, where the app has them
const lang = navigator.language.toLowerCase().startsWith("ja") ? "ja" : "en";
app.lang = lang;
const mounted = mountDrawingApp(app, {
  lang,
  storageKey: KEY_OF_THE_DEMO_BEFORE_PATH2DRAW_UI,
  shortcuts: "window",
  animate,
  data: first?.data as DrawingData | undefined,
});
const { drawing } = mounted;
const canvas = app.querySelector<HTMLCanvasElement>(".p2d-app-canvas");
if (first && canvas) {
  // Once the drawing has measured the canvas: its own observer was made first, so it runs first, and
  // both run before the first paint
  const once = new ResizeObserver(() => {
    once.disconnect();
    showArea(drawing, canvas, first.area);
  });
  once.observe(canvas);
}

// The colors of the page and of the app: as the device says, or light or dark, kept for the next visit
type Theme = "auto" | "light" | "dark";
const THEMES: readonly Theme[] = ["auto", "light", "dark"];
const THEME_KEY = "path2draw-demo-theme";
const THEME_NAMES: Record<Theme, string> = { auto: "System", light: "Light", dark: "Dark" };
const THEME_ICONS: Record<Theme, string> = {
  auto: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  light:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
};

function keptTheme(): Theme {
  try {
    const kept = localStorage.getItem(THEME_KEY);
    return THEMES.find((theme) => theme === kept) ?? "auto";
  } catch {
    return "auto";
  }
}

function showTheme(button: HTMLButtonElement, theme: Theme): void {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  mounted.theme = theme;
  button.dataset.theme = theme;
  button.setAttribute("aria-label", `Colors: ${THEME_NAMES[theme]}`);
  button.title = `Colors: ${THEME_NAMES[theme]}`;
  button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${THEME_ICONS[theme]}</svg>`;
}

const themeButton = document.querySelector<HTMLButtonElement>("header .theme");
if (themeButton) {
  showTheme(themeButton, keptTheme());
  themeButton.hidden = false;
  themeButton.addEventListener("click", () => {
    const now = THEMES.find((theme) => theme === themeButton.dataset.theme) ?? "auto";
    const next = THEMES[(THEMES.indexOf(now) + 1) % THEMES.length] ?? "auto";
    showTheme(themeButton, next);
    try {
      if (next === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // The choice lasts for this visit only
    }
  });
}

// The install command: a press copies it, and says so for a moment
const SAY_COPIED_FOR = 2000;
const install = document.querySelector<HTMLButtonElement>("header .install");
const copied = install?.querySelector<HTMLElement>(".copied");
if (install && copied) {
  let clear = 0;
  install.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(install.dataset.copy ?? "");
      copied.textContent = "Copied";
    } catch {
      copied.textContent = "Select the text to copy it";
    }
    window.clearTimeout(clear);
    clear = window.setTimeout(() => {
      copied.textContent = "";
    }, SAY_COPIED_FOR);
  });
}
