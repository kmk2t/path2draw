import { imageShape } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";
import { photoOfColoredPens } from "../trace/samples.ts";

const app = mountDrawingApp(document.querySelector("#app")!, { tool: "select" });

// Insert image, paste and drop add an image too. This one is there from the start, and selected.
const { drawing } = app;
drawing.select(drawing.update([await imageShape(photoOfColoredPens(), drawing)]));
