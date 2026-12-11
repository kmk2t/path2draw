// The launch options of the hand-run checks. On macOS, Chromium draws with the GPU (Metal), not
// with SwiftShader on the CPU, so that a check does not take several cores from the machine.
export const launchOptions =
  process.platform === "darwin"
    ? { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }
    : {};
