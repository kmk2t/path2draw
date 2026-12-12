import { mountDrawingApp } from "path2draw/ui";

// tools: the order of the toolbar. colors: a CSS color, or { value, label } with a name for screen readers.
mountDrawingApp(document.querySelector("#app")!, {
  tools: ["pen", "line", "rect", "ellipse", "eraser", "move"],
  colors: ["#1f2328", { value: "#e03131", label: "Signal red" }, "#1c7ed6"],
  lineWidths: [2, 5, 12],
  // false lays the colors and the widths out next to the tools, instead of behind one button
  paintPopover: false,
});
