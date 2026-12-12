export const launchOptions =
  process.platform === "darwin"
    ? { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }
    : {};
