import { eraserTool, penTool } from "path2draw";
import { type AppTool, mountDrawingApp } from "path2draw/ui";

const marker: AppTool = {
  id: "marker",
  paints: true, // uses the color and the width
  selects: false, // shows the selected shape (like move and edit)
  icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 15 8-8 3 3-8 8H9zM4 20h16"/></svg>',
  label: "Marker", // a key of Labels, or the text itself
  key: "m",
  make: () => penTool({ lineWidth: 20 }), // the color of the app, always 20 wide
};

mountDrawingApp(document.querySelector("#app")!, {
  tools: [
    "pen",
    marker,
    { id: "eraser", make: ({ reach }) => eraserTool({ radius: (e) => reach(e) * 2 }) },
  ],
});
