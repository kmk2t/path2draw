import type { Pause } from "./ink.ts";

/** The longest work at a time, so that the page can draw in between */
export const WORK_MS = 12;

export const letPageWork = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

export function pauses(signal: AbortSignal | undefined): Pause {
  let since = performance.now();
  return () => {
    signal?.throwIfAborted();
    if (performance.now() - since < WORK_MS) return undefined;
    return letPageWork().then(() => {
      signal?.throwIfAborted();
      since = performance.now();
    });
  };
}
