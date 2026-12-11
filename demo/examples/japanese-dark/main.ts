import { mountDrawingApp } from "path2draw/ui";

// "ja" puts every word of the app in Japanese. "dark" fixes the colors, whatever the system uses.
const app = mountDrawingApp(document.querySelector("#app")!, { lang: "ja", theme: "dark" });

const disabled = document.querySelector<HTMLInputElement>("#disabled")!;
disabled.addEventListener("change", () => {
  app.disabled = disabled.checked; // no drawing and no buttons, as while the drawing is sent
});
