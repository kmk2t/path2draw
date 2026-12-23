import { imageShape } from "path2draw";
import { traceImage } from "path2draw/trace";
import { mountDrawingApp } from "path2draw/ui";
import { photoOfColoredPens } from "../trace/samples.ts";

// trace: the function itself, so that an app without it does not load the tracing.
const app = mountDrawingApp(document.querySelector("#app")!, { trace: traceImage, tool: "select" });

// Insert image, paste and drop add an image too. This one is there from the start, and selected.
const { drawing } = app;
drawing.select(drawing.update([await imageShape(photoOfColoredPens(), drawing)]));
