import type { Drawing } from "../index.ts";
import { boxWithoutSharpCorners } from "./drawn.ts";
import { unitsPerPixelOf } from "./units-per-pixel.ts";

const STEP_CSS_PX = 16;

type Way = 1 | -1;

function turnedWhereThePaperEnds(
  way: Way,
  from: number,
  size: number,
  paper: number,
  step: number,
): Way {
  const staysOnThePaper = (w: Way) => from + w * step >= 0 && from + size + w * step <= paper;
  const back = way === 1 ? -1 : 1;
  return !staysOnThePaper(way) && staysOnThePaper(back) ? back : way;
}

const selectedAndWhere = ({ selection }: Drawing): string => {
  const box = boxWithoutSharpCorners(selection.shapes);
  return [selection.ids.join(), box?.x, box?.y].join(" ");
};

const newRun = () => ({
  right: 1 as Way,
  down: 1 as Way,
  stepsRight: 0,
  stepsDown: 0,
  placesTaken: new Set(["0 0"]),
});

export function selectionDuplicator(drawing: Drawing, canvas: HTMLCanvasElement): () => void {
  let run = newRun();
  let lastCopies = "";
  return () => {
    const { ids, shapes } = drawing.selection;
    const box = boxWithoutSharpCorners(shapes);
    if (!box || drawing.active) return;
    if (selectedAndWhere(drawing) !== lastCopies) run = newRun();
    const step = STEP_CSS_PX * (unitsPerPixelOf(drawing, canvas) || 1);
    run.right = turnedWhereThePaperEnds(run.right, box.x, box.width, drawing.width, step);
    run.down = turnedWhereThePaperEnds(run.down, box.y, box.height, drawing.height, step);
    const offset = { x: 0, y: 0 };
    let place: string;
    do {
      run.stepsRight += run.right;
      run.stepsDown += run.down;
      offset.x += run.right * step;
      offset.y += run.down * step;
      place = `${run.stepsRight} ${run.stepsDown}`;
    } while (run.placesTaken.has(place));
    run.placesTaken.add(place);
    drawing.select(drawing.duplicate(ids, { offset }));
    lastCopies = selectedAndWhere(drawing);
  };
}
