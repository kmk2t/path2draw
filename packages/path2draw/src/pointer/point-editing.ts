import type { Tool, ToolEnvBetweenPresses } from "./tool.ts";

export interface PointEditing {
  readonly on: boolean;
  readonly enterShows: "points" | "words" | undefined;
  enter(words?: boolean): boolean;
  leave(): boolean;
  settle(): void;
  connect(env: () => ToolEnvBetweenPresses | undefined, changed: () => void): void;
}

/** The point editing of each select tool, apart from the tool itself: the app asks for it before the tool has loaded. */
export const pointEditingOf = new WeakMap<Tool, PointEditing>();
