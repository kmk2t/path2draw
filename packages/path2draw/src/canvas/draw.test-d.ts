import { expectTypeOf } from "vitest";
import {
  type CanvasChange,
  type CanvasView,
  type Drawing,
  type DrawingChange,
  type DrawingData,
  moveTool,
  type ShapeData,
  type ShapeDraft,
  type ShapeSelection,
  type ShapeUpdate,
  shapeAt,
} from "../index.ts";
import { drawShapes, shapePath } from "./draw.ts";

declare const ctx: CanvasRenderingContext2D;
declare const offscreen: OffscreenCanvasRenderingContext2D;
declare const scene: Parameters<typeof drawShapes>[1];

drawShapes(ctx, scene);
drawShapes(offscreen, scene, { cache: new WeakMap() });
const path: Path2D = shapePath(Object.values(scene.shapes)[0] as Parameters<typeof shapePath>[0]);

// The members of a drawing: what they take and what they give.
declare const drawing: Drawing;
declare const id: string;
declare const id2: string;

expectTypeOf(drawing.update).returns.toEqualTypeOf<string[]>();
expectTypeOf(drawing.update).parameter(0).toEqualTypeOf<readonly (ShapeUpdate | ShapeDraft)[]>();
expectTypeOf(drawing.remove).returns.toEqualTypeOf<string[]>();
expectTypeOf(drawing.remove).parameter(0).toEqualTypeOf<readonly string[]>();
expectTypeOf(drawing.view).toEqualTypeOf<CanvasView>();
expectTypeOf(drawing.changeCanvas).parameter(0).toEqualTypeOf<CanvasChange>();
expectTypeOf(drawing.preview).parameter(0).toEqualTypeOf<ShapeDraft | null>();
expectTypeOf(drawing.shapes).toEqualTypeOf<readonly ShapeData[]>();
expectTypeOf<ShapeData>().not.toHaveProperty("type");
expectTypeOf<ShapeData["transform"]>().toEqualTypeOf<
  readonly [number, number, number, number, number, number] | undefined
>();
expectTypeOf<ShapeData["hidden"]>().toEqualTypeOf<true | undefined>();
expectTypeOf<ShapeData["locked"]>().toEqualTypeOf<true | undefined>();
expectTypeOf(drawing.getByIds).returns.toEqualTypeOf<ShapeData[]>();
expectTypeOf(drawing.selection).toEqualTypeOf<ShapeSelection>();
expectTypeOf(drawing.select).parameter(0).toEqualTypeOf<readonly string[]>();
expectTypeOf(drawing.onChange).parameter(0).parameter(0).toEqualTypeOf<DrawingChange>();
expectTypeOf(drawing.onChange).returns.toEqualTypeOf<() => void>();
expectTypeOf(shapeAt).returns.toEqualTypeOf<ShapeData | undefined>();

// What can be written.
const read: ShapeData = drawing.shapes[0] as ShapeData;
drawing.update([read]);
drawing.update([{ id, d: (p) => p.arc(0, 0, 1, 0, 7) }]);
drawing.update([
  { id, z: { above: id2 } },
  { id: id2, z: { below: id } },
]);
drawing.changeCanvas({ zoom: 2, at: { x: 0, y: 0 } });
drawing.changeCanvas({ scrollBy: { x: 0, y: 1 } });
drawing.changeCanvas({ reset: true });
const saved: DrawingData = { schema: 1 };

// What is gone, or never fits.
drawing.update([{ d: "M0 0" }]);
// @ts-expect-error an item of update with no id needs d
drawing.update([{ style: {} }]);
// @ts-expect-error a Path2D is not path data
drawing.update([{ id, d: new Path2D() }]);
// @ts-expect-error update takes a list of items, not a Path2D
drawing.update(new Path2D());
// @ts-expect-error remove takes ids, not a Path2D
drawing.remove(path);
// @ts-expect-error get is gone: getByIds
drawing.get;
// @ts-expect-error paths is gone: shapes
drawing.paths;
// @ts-expect-error pathAt is gone: shapeAt
drawing.pathAt;
// @ts-expect-error add is gone: update with a new id
drawing.add;
// @ts-expect-error reorder is gone: update with z
drawing.reorder;
// @ts-expect-error clear is gone: remove
drawing.clear;
// @ts-expect-error selected is gone: selection
drawing.selected;
// @ts-expect-error watch is gone: onChange
drawing.watch;
// @ts-expect-error addEventListener is gone: onChange
drawing.addEventListener;
// @ts-expect-error zoomAt is gone: changeCanvas
drawing.zoomAt;
// @ts-expect-error panBy is gone: changeCanvas
drawing.panBy;
// @ts-expect-error resetView is gone: changeCanvas
drawing.resetView;
// @ts-expect-error maxZoom is gone: view.maxZoom
drawing.maxZoom;
// @ts-expect-error zoom is gone: changeCanvas({ zoom })
drawing.zoom = 2;
// @ts-expect-error fit is gone: changeCanvas({ fit })
drawing.fit = "width";
// @ts-expect-error a drawing is not an EventTarget: onChange
const target: EventTarget = drawing;
// @ts-expect-error moveTool has no onSelect: onChange tells when the selection changes
moveTool({ onSelect: () => {} });

// The names that are no longer types of path2draw.
// @ts-expect-error ShapeEdit is gone: ShapeUpdate
type ShapeEdit = import("../index.ts").ShapeEdit;
// @ts-expect-error ShapeInit is gone: ShapeUpdate
type ShapeInit = import("../index.ts").ShapeInit;
// @ts-expect-error ShapeRemoval is gone: remove
type ShapeRemoval = import("../index.ts").ShapeRemoval;
// @ts-expect-error PathInfo is gone: ShapeData
type PathInfo = import("../index.ts").PathInfo;
// @ts-expect-error ShapeInput is gone: ShapeProps
type ShapeInput = import("../index.ts").ShapeInput;
// @ts-expect-error PathUpdate is gone: ShapeUpdate
type PathUpdate = import("../index.ts").PathUpdate;

export type Gone = [ShapeEdit, ShapeInit, ShapeRemoval, PathInfo, ShapeInput, PathUpdate];
export { path, saved, target };
