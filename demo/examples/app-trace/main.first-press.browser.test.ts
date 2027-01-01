import { expect, it } from "vitest";
import {
  appWithAnImage,
  convertButtonIn,
  convertIn,
  expectOneGroupThatUndoTurnsIntoTheImage,
  isOpenIn,
  PANEL,
  requestsOf,
  TRACING,
} from "../../testing/convert-on-press.ts";
import { until } from "../../testing/wait.ts";

it("without an option, the panel and the tracing load at the first press and not before", async () => {
  const { root, drawing, id } = await appWithAnImage();
  const button = convertButtonIn(root);
  expect(button?.checkVisibility()).toBe(true);
  expect([requestsOf(PANEL), requestsOf(TRACING)]).toEqual([0, 0]);
  button?.click();
  await until(() => isOpenIn(root));
  expect([requestsOf(PANEL), requestsOf(TRACING)]).toEqual([1, 1]);
  await convertIn(root);
  expectOneGroupThatUndoTurnsIntoTheImage(drawing, id);
});
// 時間を測るための一時的な行
