import { vi } from "vitest";

const LONGER_THAN_A_FRAME_STALL = { timeout: 10_000, interval: 16 };

/** The app lays itself out in its ResizeObservers, which a browser calls in the next frame, before this one. */
export function laidOut(): Promise<void> {
  return new Promise((resolve) => {
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      setTimeout(resolve);
    });
    observer.observe(document.documentElement);
  });
}

// WebKit on Linux calls no ResizeObserver until something asks for a frame, and reading the layout does not
const askForAFrame = () => requestAnimationFrame(() => {});

export function eventually<T>(check: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(() => {
    askForAFrame();
    return check();
  }, LONGER_THAN_A_FRAME_STALL);
}

export async function until(test: () => boolean): Promise<void> {
  await vi.waitUntil(() => {
    askForAFrame();
    return test();
  }, LONGER_THAN_A_FRAME_STALL);
}
