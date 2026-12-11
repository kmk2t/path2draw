import { mountDrawingApp } from "path2draw/ui";

const picture = new Image();
picture.src = new URL("./picture.svg", import.meta.url).href;
await picture.decode(); // the app takes a picture that has loaded

// The drawing is the size of the picture: one unit is one pixel of it. The picture is drawn
// under the lines, so it zooms with them, and PNG saves the picture with the lines.
mountDrawingApp(document.querySelector("#app")!, {
  backgroundImage: picture,
  color: "#e03131",
  fileName: "annotated",
});
