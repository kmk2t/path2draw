import { drawScene, shapePath } from "./draw.ts";

declare const ctx: CanvasRenderingContext2D;
declare const offscreen: OffscreenCanvasRenderingContext2D;
declare const scene: Parameters<typeof drawScene>[1];

drawScene(ctx, scene);
drawScene(offscreen, scene, { cache: new WeakMap() });
const path: Path2D = shapePath(Object.values(scene.shapes)[0] as Parameters<typeof shapePath>[0]);

export { path };
