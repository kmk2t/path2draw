import { defineBrowserCommand } from "@vitest/browser-playwright";

const TRACING = /\/dist\/trace\.js(\?|$)/;
const REST_OF_THE_APP = /\/dist\/rest-[^/]*\.js(\?|$)/;

declare module "vitest/browser" {
  interface BrowserCommands {
    blockTheTracing(): Promise<void>;
    letTheTracingThrough(): Promise<void>;
    blockTheRestOfTheApp(): Promise<void>;
    letTheRestOfTheAppThrough(): Promise<void>;
  }
}

export const tracingCommands = {
  blockTheTracing: defineBrowserCommand<[]>(({ context }) =>
    context.route(TRACING, (route) => route.abort()),
  ),
  letTheTracingThrough: defineBrowserCommand<[]>(({ context }) => context.unroute(TRACING)),
  blockTheRestOfTheApp: defineBrowserCommand<[]>(({ context }) =>
    context.route(REST_OF_THE_APP, (route) => route.abort()),
  ),
  letTheRestOfTheAppThrough: defineBrowserCommand<[]>(({ context }) =>
    context.unroute(REST_OF_THE_APP),
  ),
};
