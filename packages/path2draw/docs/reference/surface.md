# The public surface of path2draw

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Every public name of each import, with its parameters, return type and members, one line each, in the form `<import>:<name>[.<member>] <kind>[ readonly][ <name>][?][: <type>]`. The check of the release labels in CI compares this page between the base and the head of a pull request (CONTRIBUTING.md, Release labels). To read the API, see [the reference](README.md).

```text
path2draw/ui:AppTool type: { readonly id: ToolName; readonly paints?: boolean; readonly selects?: boolean; readonly icon?: string | (() => SVGElement); readonly label?: string; readonly key?: string; readonly group?: string; make?(context: { readonly reach: (event: PointerEvent) => number; }): Tool; } | { readonly id: string & {}; readonly paints: boolean; readonly selects: boolean; readonly icon: string | (() => SVGElement); readonly label: string; readonly key?: string; readonly group?: string; make(context: { readonly reach: (event: PointerEvent) => number; }): Tool; }
path2draw/ui:DrawingApp interface
path2draw/ui:DrawingApp.destroy method
path2draw/ui:DrawingApp.destroy() returns: void
path2draw/ui:DrawingApp.disabled property: boolean
path2draw/ui:DrawingApp.drawing property readonly: Drawing
path2draw/ui:DrawingApp.theme property: "auto" | "light" | "dark"
path2draw/ui:DrawingApp.tool property: string
path2draw/ui:DrawingAppDialogOptions interface
path2draw/ui:DrawingAppDialogOptions.anchor property?: Element
path2draw/ui:DrawingAppDialogOptions.confirmCancel property?: () => boolean | Promise<boolean>
path2draw/ui:DrawingAppDialogOptions.signal property?: AbortSignal
path2draw/ui:DrawingAppDialogOptions.size property?: "full" | "small"
path2draw/ui:DrawingAppDialogOptions.title property?: string
path2draw/ui:DrawingAppDialogOptions[extends] extends: DrawingAppOptions
path2draw/ui:DrawingAppDialogResult interface
path2draw/ui:DrawingAppDialogResult.data property readonly: DrawingData
path2draw/ui:DrawingAppDialogResult.empty property readonly: boolean
path2draw/ui:DrawingAppDialogResult.png property readonly: Blob
path2draw/ui:DrawingAppDialogResult.svg property readonly: string
path2draw/ui:DrawingAppOptions interface
path2draw/ui:DrawingAppOptions.background property?: string
path2draw/ui:DrawingAppOptions.backgroundImage property?: CanvasImageSource
path2draw/ui:DrawingAppOptions.clear property?: boolean
path2draw/ui:DrawingAppOptions.color property?: string
path2draw/ui:DrawingAppOptions.colors property?: readonly (string | { readonly value: string; readonly label: string; })[] | false
path2draw/ui:DrawingAppOptions.confirmClear property?: () => boolean | Promise<boolean>
path2draw/ui:DrawingAppOptions.customColor property?: boolean
path2draw/ui:DrawingAppOptions.customLineWidth property?: boolean
path2draw/ui:DrawingAppOptions.data property?: DrawingData
path2draw/ui:DrawingAppOptions.export property?: boolean | readonly ("svg" | "png")[]
path2draw/ui:DrawingAppOptions.fileName property?: string
path2draw/ui:DrawingAppOptions.fill property?: string | null
path2draw/ui:DrawingAppOptions.fit property?: "contain" | "width" | "auto"
path2draw/ui:DrawingAppOptions.height property?: number
path2draw/ui:DrawingAppOptions.inspector property?: boolean
path2draw/ui:DrawingAppOptions.labels property?: Partial<Labels>
path2draw/ui:DrawingAppOptions.lang property?: "en" | "ja"
path2draw/ui:DrawingAppOptions.layers property?: boolean
path2draw/ui:DrawingAppOptions.lineWidth property?: number
path2draw/ui:DrawingAppOptions.lineWidths property?: readonly (number | { readonly value: number; readonly label: string; })[] | false
path2draw/ui:DrawingAppOptions.onChange property?: (data: DrawingData) => void
path2draw/ui:DrawingAppOptions.onExport property?: (file: ExportedFile) => void | Promise<void>
path2draw/ui:DrawingAppOptions.paintPopover property?: boolean
path2draw/ui:DrawingAppOptions.scrollBeyond property?: { width: number; height: number; }
path2draw/ui:DrawingAppOptions.shortcuts property?: boolean | "window"
path2draw/ui:DrawingAppOptions.storageKey property?: string
path2draw/ui:DrawingAppOptions.theme property?: "auto" | "light" | "dark"
path2draw/ui:DrawingAppOptions.tool property?: ToolName | (string & {})
path2draw/ui:DrawingAppOptions.tools property?: readonly (ToolName | AppTool)[]
path2draw/ui:DrawingAppOptions.undo property?: boolean
path2draw/ui:DrawingAppOptions.width property?: number
path2draw/ui:DrawingAppOptions.zoom property?: boolean
path2draw/ui:ExportedFile interface
path2draw/ui:ExportedFile.blob property readonly: Blob
path2draw/ui:ExportedFile.fileName property readonly: string
path2draw/ui:ExportedFile.format property readonly: "svg" | "png"
path2draw/ui:Labels interface
path2draw/ui:Labels.apply property readonly: string
path2draw/ui:Labels.black property readonly: string
path2draw/ui:Labels.blue property readonly: string
path2draw/ui:Labels.cancel property readonly: string
path2draw/ui:Labels.capButt property readonly: string
path2draw/ui:Labels.capRound property readonly: string
path2draw/ui:Labels.capSquare property readonly: string
path2draw/ui:Labels.clear property readonly: string
path2draw/ui:Labels.cleared property readonly: string
path2draw/ui:Labels.close property readonly: string
path2draw/ui:Labels.closePath property readonly: string
path2draw/ui:Labels.colorAlpha property readonly: string
path2draw/ui:Labels.colorDetails property readonly: string
path2draw/ui:Labels.colorFormat property readonly: string
path2draw/ui:Labels.colors property readonly: string
path2draw/ui:Labels.cornerRadius property readonly: string
path2draw/ui:Labels.customColor property readonly: string
path2draw/ui:Labels.customLineWidth property readonly: string
path2draw/ui:Labels.dash property readonly: string
path2draw/ui:Labels.dashCustom property readonly: string
path2draw/ui:Labels.dashDashed property readonly: string
path2draw/ui:Labels.dashDot property readonly: string
path2draw/ui:Labels.dashDotted property readonly: string
path2draw/ui:Labels.dashOffset property readonly: string
path2draw/ui:Labels.dashSolid property readonly: string
path2draw/ui:Labels.delete property readonly: string
path2draw/ui:Labels.done property readonly: string
path2draw/ui:Labels.download property readonly: string
path2draw/ui:Labels.downloadPng property readonly: string
path2draw/ui:Labels.downloadSvg property readonly: string
path2draw/ui:Labels.drawHere property readonly: string
path2draw/ui:Labels.drawing property readonly: string
path2draw/ui:Labels.edit property readonly: string
path2draw/ui:Labels.editPoints property readonly: string
path2draw/ui:Labels.ellipse property readonly: string
path2draw/ui:Labels.eraser property readonly: string
path2draw/ui:Labels.erasers property readonly: string
path2draw/ui:Labels.fill property readonly: string
path2draw/ui:Labels.fillEvenodd property readonly: string
path2draw/ui:Labels.fillNonzero property readonly: string
path2draw/ui:Labels.fillRule property readonly: string
path2draw/ui:Labels.green property readonly: string
path2draw/ui:Labels.hide property readonly: string
path2draw/ui:Labels.history property readonly: string
path2draw/ui:Labels.invalidDash property readonly: string
path2draw/ui:Labels.invalidPath property readonly: string
path2draw/ui:Labels.joinBevel property readonly: string
path2draw/ui:Labels.joinMiter property readonly: string
path2draw/ui:Labels.joinRound property readonly: string
path2draw/ui:Labels.layers property readonly: string
path2draw/ui:Labels.line property readonly: string
path2draw/ui:Labels.lineCap property readonly: string
path2draw/ui:Labels.lineColor property readonly: string
path2draw/ui:Labels.lineJoin property readonly: string
path2draw/ui:Labels.lock property readonly: string
path2draw/ui:Labels.lockAspect property readonly: string
path2draw/ui:Labels.medium property readonly: string
path2draw/ui:Labels.miterLimit property readonly: string
path2draw/ui:Labels.move property readonly: string
path2draw/ui:Labels.moved property readonly: string
path2draw/ui:Labels.needStrokeOrFill property readonly: string
path2draw/ui:Labels.noShapes property readonly: string
path2draw/ui:Labels.none property readonly: string
path2draw/ui:Labels.notAColor property readonly: string
path2draw/ui:Labels.opacity property readonly: string
path2draw/ui:Labels.openPath property readonly: string
path2draw/ui:Labels.orange property readonly: string
path2draw/ui:Labels.paint property readonly: string
path2draw/ui:Labels.paintTarget property readonly: string
path2draw/ui:Labels.partEraser property readonly: string
path2draw/ui:Labels.pathData property readonly: string
path2draw/ui:Labels.pen property readonly: string
path2draw/ui:Labels.points property readonly: string
path2draw/ui:Labels.positionAndSize property readonly: string
path2draw/ui:Labels.recentColors property readonly: string
path2draw/ui:Labels.rect property readonly: string
path2draw/ui:Labels.red property readonly: string
path2draw/ui:Labels.redo property readonly: string
path2draw/ui:Labels.resetZoom property readonly: string
path2draw/ui:Labels.revert property readonly: string
path2draw/ui:Labels.roundRect property readonly: string
path2draw/ui:Labels.selection property readonly: string
path2draw/ui:Labels.shape property readonly: string
path2draw/ui:Labels.shapeRect property readonly: string
path2draw/ui:Labels.shapes property readonly: string
path2draw/ui:Labels.show property readonly: string
path2draw/ui:Labels.showAllPoints property readonly: string
path2draw/ui:Labels.styleDetails property readonly: string
path2draw/ui:Labels.thick property readonly: string
path2draw/ui:Labels.thin property readonly: string
path2draw/ui:Labels.tools property readonly: string
path2draw/ui:Labels.undo property readonly: string
path2draw/ui:Labels.unlock property readonly: string
path2draw/ui:Labels.width property readonly: string
path2draw/ui:Labels.widths property readonly: string
path2draw/ui:Labels.zoomIn property readonly: string
path2draw/ui:Labels.zoomOut property readonly: string
path2draw/ui:ToolName type: "pen" | "line" | "rect" | "roundRect" | "ellipse" | "eraser" | "partEraser" | "move" | "edit"
path2draw/ui:mountDrawingApp function
path2draw/ui:mountDrawingApp() returns: DrawingApp
path2draw/ui:mountDrawingApp(1) param container: Element
path2draw/ui:mountDrawingApp(2) param options?: DrawingAppOptions
path2draw/ui:openDrawingAppDialog function
path2draw/ui:openDrawingAppDialog() returns: Promise<DrawingAppDialogResult | null>
path2draw/ui:openDrawingAppDialog(1) param options?: DrawingAppDialogOptions
path2draw:DrawOptions interface
path2draw:DrawOptions.afterDraw method?
path2draw:DrawOptions.afterDraw() returns: void
path2draw:DrawOptions.afterDraw(1) param ctx: CanvasRenderingContext2D
path2draw:DrawOptions.background property?: string
path2draw:DrawOptions.beforeDraw method?
path2draw:DrawOptions.beforeDraw() returns: void
path2draw:DrawOptions.beforeDraw(1) param ctx: CanvasRenderingContext2D
path2draw:DrawOptions.color property?: string
path2draw:DrawOptions.data property?: DrawingData | undefined
path2draw:DrawOptions.fill property?: string | null
path2draw:DrawOptions.fit property?: "contain" | "width" | { readonly width: number; }
path2draw:DrawOptions.height property?: number
path2draw:DrawOptions.historyLimit property?: number
path2draw:DrawOptions.lineWidth property?: number
path2draw:DrawOptions.maxPixelRatio property?: number
path2draw:DrawOptions.maxZoom property?: number
path2draw:DrawOptions.tool property?: Tool | null
path2draw:DrawOptions.width property?: number
path2draw:DrawOptions.zoom property?: ZoomGestures | null
path2draw:Drawing interface
path2draw:Drawing.active property readonly: boolean
path2draw:Drawing.add method
path2draw:Drawing.add() returns: Path2D
path2draw:Drawing.add(1) param shape: ShapeInput
path2draw:Drawing.add(2) param style?: PathStyle
path2draw:Drawing.addEventListener method
path2draw:Drawing.addEventListener#2 method
path2draw:Drawing.addEventListener#2() returns: void
path2draw:Drawing.addEventListener#2(1) param type: "select"
path2draw:Drawing.addEventListener#2(2) param listener: (event: Event) => void
path2draw:Drawing.addEventListener#2(3) param options?: boolean | AddEventListenerOptions
path2draw:Drawing.addEventListener#3 method
path2draw:Drawing.addEventListener#3() returns: void
path2draw:Drawing.addEventListener#3(1) param type: "zoom"
path2draw:Drawing.addEventListener#3(2) param listener: (event: Event) => void
path2draw:Drawing.addEventListener#3(3) param options?: boolean | AddEventListenerOptions
path2draw:Drawing.addEventListener#4 method
path2draw:Drawing.addEventListener#4() returns: void
path2draw:Drawing.addEventListener#4(1) param type: string
path2draw:Drawing.addEventListener#4(2) param listener: EventListenerOrEventListenerObject | null
path2draw:Drawing.addEventListener#4(3) param options?: boolean | AddEventListenerOptions
path2draw:Drawing.addEventListener() returns: void
path2draw:Drawing.addEventListener(1) param type: "change"
path2draw:Drawing.addEventListener(2) param listener: (event: DrawingChangeEvent) => void
path2draw:Drawing.addEventListener(3) param options?: boolean | AddEventListenerOptions
path2draw:Drawing.apply method
path2draw:Drawing.apply() returns: boolean
path2draw:Drawing.apply(1) param shapes: ShapeChanges
path2draw:Drawing.canRedo property readonly: boolean
path2draw:Drawing.canUndo property readonly: boolean
path2draw:Drawing.cancel method
path2draw:Drawing.cancel() returns: void
path2draw:Drawing.clear method
path2draw:Drawing.clear() returns: void
path2draw:Drawing.color property: string
path2draw:Drawing.destroy method
path2draw:Drawing.destroy() returns: void
path2draw:Drawing.fill property: string | null
path2draw:Drawing.finishTool method
path2draw:Drawing.finishTool() returns: boolean
path2draw:Drawing.fit property: "contain" | "width" | { readonly width: number; }
path2draw:Drawing.get method
path2draw:Drawing.get() returns: PathInfo | undefined
path2draw:Drawing.get(1) param shape: Path2D | string
path2draw:Drawing.height property readonly: number
path2draw:Drawing.lineWidth property: number
path2draw:Drawing.maxZoom property readonly: number
path2draw:Drawing.panBy method
path2draw:Drawing.panBy() returns: void
path2draw:Drawing.panBy(1) param dx: number
path2draw:Drawing.panBy(2) param dy: number
path2draw:Drawing.pathAt method
path2draw:Drawing.pathAt() returns: Path2D | undefined
path2draw:Drawing.pathAt(1) param x: number
path2draw:Drawing.pathAt(2) param y: number
path2draw:Drawing.pathAt(3) param tolerance?: number
path2draw:Drawing.paths property readonly: readonly Path2D[]
path2draw:Drawing.pointOf method
path2draw:Drawing.pointOf() returns: DOMPoint
path2draw:Drawing.pointOf(1) param event: Readonly<{ clientX: number; clientY: number; }>
path2draw:Drawing.preview method
path2draw:Drawing.preview#2 method
path2draw:Drawing.preview#2() returns: void
path2draw:Drawing.preview#2(1) param shape: null
path2draw:Drawing.preview() returns: void
path2draw:Drawing.preview(1) param shape: ShapeInput
path2draw:Drawing.preview(2) param style?: PathStyle
path2draw:Drawing.redo method
path2draw:Drawing.redo() returns: void
path2draw:Drawing.redraw method
path2draw:Drawing.redraw() returns: void
path2draw:Drawing.remove method
path2draw:Drawing.remove() returns: boolean
path2draw:Drawing.remove(1) param path: Path2D
path2draw:Drawing.removeEventListener method
path2draw:Drawing.removeEventListener#2 method
path2draw:Drawing.removeEventListener#2() returns: void
path2draw:Drawing.removeEventListener#2(1) param type: "select"
path2draw:Drawing.removeEventListener#2(2) param listener: (event: Event) => void
path2draw:Drawing.removeEventListener#2(3) param options?: boolean | EventListenerOptions
path2draw:Drawing.removeEventListener#3 method
path2draw:Drawing.removeEventListener#3() returns: void
path2draw:Drawing.removeEventListener#3(1) param type: "zoom"
path2draw:Drawing.removeEventListener#3(2) param listener: (event: Event) => void
path2draw:Drawing.removeEventListener#3(3) param options?: boolean | EventListenerOptions
path2draw:Drawing.removeEventListener#4 method
path2draw:Drawing.removeEventListener#4() returns: void
path2draw:Drawing.removeEventListener#4(1) param type: string
path2draw:Drawing.removeEventListener#4(2) param listener: EventListenerOrEventListenerObject | null
path2draw:Drawing.removeEventListener#4(3) param options?: boolean | EventListenerOptions
path2draw:Drawing.removeEventListener() returns: void
path2draw:Drawing.removeEventListener(1) param type: "change"
path2draw:Drawing.removeEventListener(2) param listener: (event: DrawingChangeEvent) => void
path2draw:Drawing.removeEventListener(3) param options?: boolean | EventListenerOptions
path2draw:Drawing.reorder method
path2draw:Drawing.reorder() returns: boolean
path2draw:Drawing.reorder(1) param path: Path2D
path2draw:Drawing.reorder(2) param index: number
path2draw:Drawing.select method
path2draw:Drawing.select() returns: boolean
path2draw:Drawing.select(1) param path: Path2D | null
path2draw:Drawing.selected property readonly: Path2D | null
path2draw:Drawing.toBlob method
path2draw:Drawing.toBlob() returns: Promise<Blob>
path2draw:Drawing.toBlob(1) param options?: ToBlobOptions
path2draw:Drawing.toJSON method
path2draw:Drawing.toJSON() returns: DrawingData
path2draw:Drawing.toSVG method
path2draw:Drawing.toSVG() returns: string
path2draw:Drawing.toSVG(1) param options?: ToSVGOptions
path2draw:Drawing.tool property: Tool | null
path2draw:Drawing.undo method
path2draw:Drawing.undo() returns: void
path2draw:Drawing.update method
path2draw:Drawing.update() returns: Path2D | undefined
path2draw:Drawing.update(1) param path: Path2D
path2draw:Drawing.update(2) param changes: PathUpdate
path2draw:Drawing.watch method
path2draw:Drawing.watch() returns: () => void
path2draw:Drawing.watch(1) param listener: () => void
path2draw:Drawing.width property readonly: number
path2draw:Drawing.zoom property: number
path2draw:Drawing.zoomAt method
path2draw:Drawing.zoomAt() returns: void
path2draw:Drawing.zoomAt(1) param zoom: number
path2draw:Drawing.zoomAt(2) param x: number
path2draw:Drawing.zoomAt(3) param y: number
path2draw:DrawingChangeEvent interface
path2draw:DrawingChangeEvent.applied property readonly: boolean
path2draw:DrawingChangeEvent.shapes property readonly: ShapeChanges
path2draw:DrawingChangeEvent[extends] extends: Event
path2draw:DrawingData interface
path2draw:DrawingData.background property readonly?: string
path2draw:DrawingData.height property readonly: number
path2draw:DrawingData.schema property readonly: number
path2draw:DrawingData.shapes property readonly: Readonly<Record<string, ShapeData>>
path2draw:DrawingData.width property readonly: number
path2draw:Drawing[extends] extends: EventTarget
path2draw:EditToolOptions interface
path2draw:EditToolOptions.color property?: string
path2draw:EditToolOptions.onSelect method?
path2draw:EditToolOptions.onSelect() returns: void
path2draw:EditToolOptions.onSelect(1) param selected: Path2D | null
path2draw:EditToolOptions.tolerance property?: number | ((event: PointerEvent) => number)
path2draw:EraserToolOptions interface
path2draw:EraserToolOptions.part property?: boolean
path2draw:EraserToolOptions.radius property?: number | ((event: PointerEvent) => number)
path2draw:LineToolOptions interface
path2draw:LineToolOptions.lineCap property?: "butt" | "round" | "square"
path2draw:LineToolOptions.lineWidth property?: number
path2draw:LineToolOptions.minLength property?: number
path2draw:LineToolOptions.strokeStyle property?: string
path2draw:MoveToolOptions interface
path2draw:MoveToolOptions.frame property?: string | false
path2draw:MoveToolOptions.onSelect method?
path2draw:MoveToolOptions.onSelect() returns: void
path2draw:MoveToolOptions.onSelect(1) param selected: Path2D | null
path2draw:MoveToolOptions.resize property?: boolean
path2draw:MoveToolOptions.tolerance property?: number | ((event: PointerEvent) => number)
path2draw:PathInfo interface
path2draw:PathInfo.bounds property readonly: DOMRectReadOnly | null
path2draw:PathInfo.d property readonly: string | undefined
path2draw:PathInfo.hidden property readonly: boolean
path2draw:PathInfo.id property readonly: string
path2draw:PathInfo.locked property readonly: boolean
path2draw:PathInfo.style property readonly: PathStyle
path2draw:PathInfo.transform property readonly: DOMMatrix
path2draw:PathStyle interface
path2draw:PathStyle.fillRule property?: "nonzero" | "evenodd"
path2draw:PathStyle.fillStyle property?: string
path2draw:PathStyle.globalAlpha property?: number
path2draw:PathStyle.lineCap property?: "butt" | "round" | "square"
path2draw:PathStyle.lineDash property?: readonly number[]
path2draw:PathStyle.lineDashOffset property?: number
path2draw:PathStyle.lineJoin property?: "bevel" | "round" | "miter"
path2draw:PathStyle.lineWidth property?: number
path2draw:PathStyle.miterLimit property?: number
path2draw:PathStyle.strokeStyle property?: string
path2draw:PathUpdate interface
path2draw:PathUpdate.hidden property readonly?: boolean
path2draw:PathUpdate.locked property readonly?: boolean
path2draw:PathUpdate.shape property readonly?: ShapeInput
path2draw:PathUpdate.style property readonly?: PathStyle
path2draw:PathUpdate.transform property readonly?: DOMMatrix2DInit
path2draw:PenToolOptions interface
path2draw:PenToolOptions.lineWidth property?: number
path2draw:PenToolOptions.minDistance property?: number
path2draw:PenToolOptions.strokeStyle property?: string
path2draw:ShapeChanges type: Readonly<Record<string, ShapeData | null>>
path2draw:ShapeData type: { readonly id: string; readonly z: string; readonly style: PathStyle; readonly transform?: readonly [number, number, number, number, number, number]; readonly hidden?: true; readonly locked?: true; } & ({ readonly type: "path"; readonly d: string; } | { readonly type: "stroke"; readonly points: readonly number[]; readonly pressures?: readonly number[]; })
path2draw:ShapeInput type: string | ((path: CanvasPath) => void)
path2draw:ShapeToolOptions interface
path2draw:ShapeToolOptions.fillStyle property?: string | null
path2draw:ShapeToolOptions.lineWidth property?: number
path2draw:ShapeToolOptions.minSize property?: number
path2draw:ShapeToolOptions.shape property?: "rect" | "roundRect" | "ellipse"
path2draw:ShapeToolOptions.strokeStyle property?: string
path2draw:ToBlobOptions interface
path2draw:ToBlobOptions.beforeDraw method?
path2draw:ToBlobOptions.beforeDraw() returns: void
path2draw:ToBlobOptions.beforeDraw(1) param ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
path2draw:ToBlobOptions.quality property readonly?: number
path2draw:ToBlobOptions.scale property readonly?: number
path2draw:ToBlobOptions.type property readonly?: string
path2draw:ToSVGOptions interface
path2draw:ToSVGOptions.precision property readonly?: number
path2draw:Tool interface
path2draw:Tool."~tool" property readonly: unique symbol
path2draw:ValidationError class
path2draw:ValidationError.constructor constructor
path2draw:ValidationError.constructor(1) param issues: readonly ValidationIssue[]
path2draw:ValidationError.constructor(2) param message?: string
path2draw:ValidationError.issues property readonly: readonly ValidationIssue[]
path2draw:ValidationError[extends] extends: Error
path2draw:ValidationIssue interface
path2draw:ValidationIssue.code property readonly?: string
path2draw:ValidationIssue.message property readonly: string
path2draw:ValidationIssue.offset property readonly?: number
path2draw:ValidationIssue.path property readonly: string
path2draw:ZoomGestures interface
path2draw:ZoomGestures."~zoomGestures" property readonly: unique symbol
path2draw:ZoomGesturesOptions interface
path2draw:ZoomGesturesOptions.max property?: number
path2draw:ZoomGesturesOptions.pinchResizesSelection property?: boolean
path2draw:draw function
path2draw:draw() returns: Drawing
path2draw:draw(1) param canvas: HTMLCanvasElement
path2draw:draw(2) param options?: DrawOptions
path2draw:editTool function
path2draw:editTool() returns: Tool
path2draw:editTool(1) param options?: EditToolOptions
path2draw:eraserTool function
path2draw:eraserTool() returns: Tool
path2draw:eraserTool(1) param options?: EraserToolOptions
path2draw:isValidationError function
path2draw:isValidationError() returns: error is ValidationError
path2draw:isValidationError(1) param error: unknown
path2draw:lineTool function
path2draw:lineTool() returns: Tool
path2draw:lineTool(1) param options?: LineToolOptions
path2draw:moveTool function
path2draw:moveTool() returns: Tool
path2draw:moveTool(1) param options?: MoveToolOptions
path2draw:penTool function
path2draw:penTool() returns: Tool
path2draw:penTool(1) param options?: PenToolOptions
path2draw:polylineTool function
path2draw:polylineTool() returns: Tool
path2draw:polylineTool(1) param options?: LineToolOptions
path2draw:shapeTool function
path2draw:shapeTool() returns: Tool
path2draw:shapeTool(1) param options?: ShapeToolOptions
path2draw:zoomGestures function
path2draw:zoomGestures() returns: ZoomGestures
path2draw:zoomGestures(1) param options?: ZoomGesturesOptions
```
