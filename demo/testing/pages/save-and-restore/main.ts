import type { DrawingData } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";

const KEY = "path2draw-example-save-and-restore";
const status = document.querySelector<HTMLElement>("#status")!;

// To keep it on your server, these two would be fetch("/drawing") and fetch("/drawing", { method: "PUT", body })
const load = () => localStorage.getItem(KEY);
const save = (body: string) => localStorage.setItem(KEY, body);

const saved = load();
status.textContent = saved ? "Restored the saved drawing." : "Nothing saved yet.";

mountDrawingApp(document.querySelector("#app")!, {
  width: 800,
  height: 500,
  // The drawing to go on with. Without it, the app starts blank.
  data: saved ? (JSON.parse(saved) as DrawingData) : undefined,
  // After every stroke, Undo, Redo and Clear: what drawing.toJSON() returns.
  onChange: (data) => {
    save(JSON.stringify(data));
    status.textContent = `Saved at ${new Date().toLocaleTimeString()}.`;
  },
});

document.querySelector("#reload")!.addEventListener("click", () => location.reload());
