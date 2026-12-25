import { editTool, type Tool, textTool } from "../index.ts";
import { selectTool } from "../pointer/select.ts";
import type { ToolContext } from "./tools.ts";

const makeEditToolKeepTheCaretInSight = (): void => {
  textTool();
};

export function selectToolOfTheApp({ reach, labels }: ToolContext): Tool {
  makeEditToolKeepTheCaretInSight();
  return selectTool({ tolerance: reach, textLabel: labels?.text ?? "Text" });
}

export function editToolOfTheApp({ reach, labels }: ToolContext): Tool {
  makeEditToolKeepTheCaretInSight();
  return editTool({ tolerance: reach, textLabel: labels?.text });
}
