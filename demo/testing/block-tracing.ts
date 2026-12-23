import { defineBrowserCommand } from "@vitest/browser-playwright";

const TRACING = /\/dist\/trace\.js(\?|$)/;

declare module "vitest/browser" {
  interface BrowserCommands {
    blockTheTracing(): Promise<void>;
    letTheTracingThrough(): Promise<void>;
  }
}

export const tracingCommands = {
  blockTheTracing: defineBrowserCommand<[]>(({ context }) =>
    context.route(TRACING, (route) => route.abort()),
  ),
  letTheTracingThrough: defineBrowserCommand<[]>(({ context }) => context.unroute(TRACING)),
};
