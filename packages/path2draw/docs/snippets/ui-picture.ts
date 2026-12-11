import { mountDrawingApp } from "path2draw/ui";

const picture = document.querySelector<HTMLImageElement>("#picture")!;
await picture.decode(); // the app takes a picture that has loaded

mountDrawingApp(document.querySelector("#app")!, {
  backgroundImage: picture, // the drawing is the size of the picture
  color: "#e03131",
});
