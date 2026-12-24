import { animate } from "path2draw/animate";
import { mountDrawingApp } from "path2draw/ui";

const { drawing } = mountDrawingApp(document.querySelector("#app")!, {
  animate,
  tool: "select",
  width: 800,
  height: 600,
  background: "#e7f5ff",
});

drawing.update([
  { id: "road", d: "M0 440H800V600H0Z", style: { fillStyle: "#495057" } },
  {
    id: "sun",
    d: "M650 50L672 97L721 79L703 128L750 150L703 172L721 221L672 203L650 250L628 203L579 221L597 172L550 150L597 128L579 79L628 97Z",
    style: { fillStyle: "#ffd43b", strokeStyle: "#f59f00", lineWidth: 8, lineJoin: "round" },
    motion: { type: "rotate", turns: 1, duration: 6, repeat: "loop" },
  },
  { id: "stick", d: "M600 330V446", style: { strokeStyle: "#868e96", lineWidth: 8 } },
  {
    id: "blades",
    d: "M600 330V270L640 300ZM600 330V390L560 360Z",
    style: { fillStyle: "#1c7ed6" },
    groups: ["pinwheel"],
  },
  {
    id: "other-blades",
    d: "M600 330H660L630 370ZM600 330H540L570 290Z",
    style: { fillStyle: "#f76707" },
    groups: ["pinwheel"],
  },
  {
    id: "car",
    d: "M60 460V400Q60 385 75 385H105L130 340H210L240 385H265Q280 385 280 400V460ZM90 460A25 25 0 1 0 140 460ZM200 460A25 25 0 1 0 250 460Z",
    style: { fillStyle: "#e03131" },
    motion: { type: "move", x: 460, y: 0, duration: 2.5, repeat: "alternate" },
  },
  {
    id: "heart",
    d: "M400 260C360 225 330 205 330 175C330 135 385 130 400 170C415 130 470 135 470 175C470 205 440 225 400 260Z",
    style: { fillStyle: "#e64980" },
  },
]);
// The heart and the pinwheel, a group, do not move yet: choose a kind under Motion in their details
drawing.select(["heart"]);
