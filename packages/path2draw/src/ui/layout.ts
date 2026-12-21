export type Slot =
  | "history"
  | "insert"
  | "export"
  | "layersButton"
  | "toolbar"
  | "palette"
  | "widths"
  | "stage"
  | "layers";

interface Box {
  readonly className: string;
  readonly holds?: readonly Slot[];
  readonly boxes?: readonly Box[];
}

interface Layout {
  readonly boxes: readonly Box[];
  readonly layersOpenFrom: number;
}

export type LayoutName = "standard";

const LAYOUTS: Readonly<Record<LayoutName, Layout>> = {
  standard: {
    boxes: [
      { className: "p2d-app-top", holds: ["history", "insert", "export", "layersButton"] },
      {
        className: "p2d-app-controls",
        boxes: [
          { className: "p2d-app-tools", holds: ["toolbar"] },
          { className: "p2d-app-paint", holds: ["palette", "widths"] },
        ],
      },
      { className: "p2d-app-stage", holds: ["stage"] },
      { className: "p2d-app-side", holds: ["layers"] },
    ],
    layersOpenFrom: 640,
  },
};

export const LAYOUT_NAMES = Object.keys(LAYOUTS) as LayoutName[];

export interface LaidOut {
  readonly frame: HTMLElement;
  readonly layersOpenFrom: number;
  readonly slots: readonly Slot[];
  box(slot: Slot): HTMLElement;
}

const slotsOf = (box: Box): Slot[] => [...(box.holds ?? []), ...(box.boxes ?? []).flatMap(slotsOf)];

export function layOut(root: HTMLElement, name: LayoutName, on: (slot: Slot) => boolean): LaidOut {
  const layout: Layout = LAYOUTS[name];
  root.dataset.p2dLayout = name;
  const frame = document.createElement("div");
  frame.className = "p2d-app-frame";
  root.append(frame);
  const boxOf = new Map<Slot, HTMLElement>();
  const add = (boxes: readonly Box[], parent: HTMLElement) => {
    for (const box of boxes) {
      if (!slotsOf(box).some(on)) continue;
      const element = document.createElement("div");
      element.className = box.className;
      parent.append(element);
      for (const slot of box.holds ?? []) if (on(slot)) boxOf.set(slot, element);
      add(box.boxes ?? [], element);
    }
  };
  add(layout.boxes, frame);
  return {
    frame,
    layersOpenFrom: layout.layersOpenFrom,
    slots: [...boxOf.keys()],
    box: (slot) => boxOf.get(slot) as HTMLElement,
  };
}

const LOW_FROM_HEIGHT = 480;
const LOW_FROM_WIDTH_PER_HEIGHT = 1.3;

export function isLowAndWide(root: HTMLElement): boolean {
  const { clientWidth: width, clientHeight: height } = root;
  return height > 0 && height <= LOW_FROM_HEIGHT && width >= height * LOW_FROM_WIDTH_PER_HEIGHT;
}

export function watchRoom(root: HTMLElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  const fit = () => {
    root.toggleAttribute("data-p2d-low", isLowAndWide(root));
    const controls = root.querySelector<HTMLElement>(".p2d-app-controls");
    if (!controls) return;
    delete root.dataset.p2dShort;
    if (controls.clientHeight > 0 && controls.scrollHeight > controls.clientHeight) {
      root.dataset.p2dShort = "";
    }
  };
  const observer = new ResizeObserver(fit);
  observer.observe(root);
  return () => observer.disconnect();
}
