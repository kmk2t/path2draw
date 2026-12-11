import type { DrawingData } from "path2draw";
import { mountDrawingApp } from "path2draw/ui";
import { useEffect, useRef } from "react";

/** The whole drawing app of path2draw/ui. onChange gets the drawing after every change. */
export function DrawingApp({ onChange }: { onChange: (data: DrawingData) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange; // the latest callback, without mounting the app again

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const app = mountDrawingApp(box, { onChange: (data) => onChangeRef.current?.(data) });
    return () => app.destroy(); // the container is as it was
  }, []);

  return <div ref={boxRef} style={{ height: 480 }} />;
}
