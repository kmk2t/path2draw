const SHOW_MAX = 20;

export function requestLog(now = () => performance.now()) {
  const open = new Map();
  let started = 0;
  let failed = [];
  return {
    clear() {
      open.clear();
      started = 0;
      failed = [];
    },
    start(key, url) {
      started += 1;
      open.set(key, { url, at: now(), note: "no response" });
    },
    note(key, note) {
      const request = open.get(key);
      if (request) request.note = note;
    },
    end(key, error) {
      const request = open.get(key);
      if (!request) return;
      open.delete(key);
      if (error) failed.push(`${request.url} (${error})`);
    },
    report(who) {
      const waiting = [...open.values()].map(
        ({ url, at, note }) => `${url} (${note}, for ${((now() - at) / 1000).toFixed(1)} s)`,
      );
      return [
        `${who}: ${started} requests, ${waiting.length} not finished, ${failed.length} failed`,
        ...waiting.slice(0, SHOW_MAX).map((line) => `  not finished: ${line}`),
        ...failed.slice(0, SHOW_MAX).map((line) => `  failed: ${line}`),
      ].join("\n  ");
    },
  };
}
