import { mountDrawingApp } from "path2draw/ui";
import { until } from "./wait.ts";

/**
 * Loads the part of the app that loads when the page is idle, so that an app the tests mount after it
 * has every part at once. The tests of the loading itself are in `app-load/`, which does not call it.
 */
export async function warmUpTheApp(): Promise<void> {
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;width:700px;height:500px;visibility:hidden";
  document.body.append(container);
  const app = mountDrawingApp(container);
  await until(() => container.querySelector(".p2d-layers") !== null);
  app.destroy();
  container.remove();
}
