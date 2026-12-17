import { draw, penTool } from "path2draw";
import { useEffect, useRef, useState } from "react";

/** A canvas to draw on, with an Undo button of your own. */
export function Board() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<ReturnType<typeof draw> | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const drawing = draw(canvas, { tool: penTool(), background: "#fff" });
    drawingRef.current = drawing;
    // copy what the UI shows into state, now and after every change
    setCanUndo(drawing.canUndo);
    drawing.onChange(() => setCanUndo(drawing.canUndo));
    return () => {
      drawing.destroy(); // the listeners and observers go; `onChange` is not called again
      drawingRef.current = null;
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} style={{ width: 400, aspectRatio: "4 / 3" }} />
      <button type="button" disabled={!canUndo} onClick={() => drawingRef.current?.undo()}>
        Undo
      </button>
    </>
  );
}
