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

export function eventually<T>(check: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(check, LONGER_THAN_A_FRAME_STALL);
}

export async function until(test: () => boolean): Promise<void> {
  await vi.waitUntil(test, LONGER_THAN_A_FRAME_STALL);
}
