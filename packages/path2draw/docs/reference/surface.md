# The public surface of path2draw

<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->

Every public name of each import, with its parameters, return type and members, one line each, in the form `<import>:<name>[.<member>] <kind>[ readonly][ <name>][?][: <type>]`. The check of the release labels in CI compares this page between the base and the head of a pull request (CONTRIBUTING.md, Release labels). To read the API, see [the reference](README.md).

```text
path2draw/agent:DrawingToolInfo interface
path2draw/agent:DrawingToolInfo.annotations property readonly: { readonly readOnlyHint: boolean; readonly untrustedContentHint: boolean; }
path2draw/agent:DrawingToolInfo.description property readonly: string
path2draw/agent:DrawingToolInfo.inputSchema property readonly: Readonly<Record<string, unknown>>
path2draw/agent:DrawingToolInfo.name property readonly: string
path2draw/agent:DrawingToolInfo.outputSchema property readonly?: Readonly<Record<string, unknown>>
path2draw/agent:DrawingTools interface
path2draw/agent:DrawingTools.call method
path2draw/agent:DrawingTools.call() returns: Promise<unknown>
path2draw/agent:DrawingTools.call(1) param name: string
path2draw/agent:DrawingTools.call(2) param input?: unknown
path2draw/agent:DrawingTools.dispose method
path2draw/agent:DrawingTools.dispose() returns: void
path2draw/agent:DrawingTools.list method
path2draw/agent:DrawingTools.list() returns: DrawingToolInfo[]
path2draw/agent:DrawingTools.registered property readonly: Promise<DrawingToolsSurface | null>
path2draw/agent:DrawingToolsSurface type: "toolManager" | "document.modelContext" | "navigator.modelContext"
path2draw/agent:RegisterDrawingToolsOptions interface
path2draw/agent:RegisterDrawingToolsOptions.webMcp property readonly?: boolean
path2draw/agent:registerDrawingTools function
path2draw/agent:registerDrawingTools() returns: DrawingTools
path2draw/agent:registerDrawingTools(1) param drawing: Drawing
path2draw/agent:registerDrawingTools(2) param options?: RegisterDrawingToolsOptions
path2draw/animate:DrawingPlayer interface
path2draw/animate:DrawingPlayer.duration property readonly: number
path2draw/animate:DrawingPlayer.play method
path2draw/animate:DrawingPlayer.play() returns: void
path2draw/animate:DrawingPlayer.play(1) param options?: { readonly loop?: boolean; }
path2draw/animate:DrawingPlayer.playing property readonly: boolean
path2draw/animate:DrawingPlayer.stop method
path2draw/animate:DrawingPlayer.stop() returns: void
path2draw/animate:ToAnimatedSVGOptions interface
path2draw/animate:ToAnimatedSVGOptions.loop property readonly?: boolean | undefined
path2draw/animate:ToAnimatedSVGOptions[extends] extends: ToSVGOptions
path2draw/animate:ToSVGOptions interface
path2draw/animate:ToSVGOptions.background property readonly?: boolean | undefined
path2draw/animate:ToSVGOptions.precision property readonly?: number
path2draw/animate:ToSVGOptions.theme property readonly?: "light" | "dark" | "auto" | undefined
path2draw/animate:animate function
path2draw/animate:animate() returns: DrawingPlayer
path2draw/animate:animate(1) param drawing: Drawing
path2draw/animate:toAnimatedSVG function
path2draw/animate:toAnimatedSVG() returns: string
path2draw/animate:toAnimatedSVG(1) param drawing: Drawing
path2draw/animate:toAnimatedSVG(2) param options?: ToAnimatedSVGOptions
path2draw/room:Room interface
path2draw/room:Room.destroy method
path2draw/room:Room.destroy() returns: void
path2draw/room:Room.join method
path2draw/room:Room.join() returns: void
path2draw/room:Room.receive method
path2draw/room:Room.receive() returns: boolean
path2draw/room:Room.receive(1) param message: RoomMessage
path2draw/room:RoomMember interface
path2draw/room:RoomMember.color property readonly?: string
path2draw/room:RoomMember.cursor property readonly: { readonly x: number; readonly y: number; } | null
path2draw/room:RoomMember.editing property readonly?: ShapeChanges
path2draw/room:RoomMember.id property readonly: string
path2draw/room:RoomMember.name property readonly?: string
path2draw/room:RoomMember.selected property readonly: readonly string[]
path2draw/room:RoomMessage type: { readonly type: "edit"; readonly member?: RoomMember; readonly shapes: ShapeChanges; } | { readonly type: "join"; readonly member: RoomMember; } | { readonly type: "move"; readonly member: RoomMember; } | { readonly type: "leave"; readonly id: string; }
path2draw/room:RoomOptions interface
path2draw/room:RoomOptions.color property readonly?: string
path2draw/room:RoomOptions.id property readonly: string
path2draw/room:RoomOptions.name property readonly?: string
path2draw/room:RoomOptions.send property readonly: (message: RoomMessage) => void
path2draw/room:RoomOptions.syncThrottle property readonly?: number
path2draw/room:createRoom function
path2draw/room:createRoom() returns: Room
path2draw/room:createRoom(1) param drawing: Drawing
path2draw/room:createRoom(2) param options: RoomOptions
path2draw/schema/drawing/v2:drawingSchema variable readonly: Readonly<Record<string, unknown>>
path2draw/trace:TraceImageOptions interface
path2draw/trace:TraceImageOptions.colors property?: number
path2draw/trace:TraceImageOptions.detail property?: number
path2draw/trace:TraceImageOptions.method property?: "areas" | "lineart" | "photo" | "cutout"
path2draw/trace:TraceImageOptions.signal property?: AbortSignal
path2draw/trace:traceImage function
path2draw/trace:traceImage() returns: Promise<ShapeDraft[]>
path2draw/trace:traceImage(1) param image: CanvasImageSource
path2draw/trace:traceImage(2) param options?: TraceImageOptions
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
path2draw/ui:DrawingAppDialogOptions.confirmCancel property?: (() => boolean | Promise<boolean>) | false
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
path2draw/ui:DrawingAppOptions.animate property?: typeof animate
path2draw/ui:DrawingAppOptions.background property?: string
path2draw/ui:DrawingAppOptions.backgroundImage property?: CanvasImageSource
path2draw/ui:DrawingAppOptions.clear property?: boolean
path2draw/ui:DrawingAppOptions.color property?: string
path2draw/ui:DrawingAppOptions.colors property?: readonly (string | { readonly value: string; readonly label: string; })[] | false
path2draw/ui:DrawingAppOptions.confirmClear property?: () => boolean | Promise<boolean>
path2draw/ui:DrawingAppOptions.customColor property?: boolean
path2draw/ui:DrawingAppOptions.customLineWidth property?: boolean
path2draw/ui:DrawingAppOptions.data property?: DrawingData
path2draw/ui:DrawingAppOptions.export property?: boolean | readonly ("svg" | "png" | "copy" | "share")[]
path2draw/ui:DrawingAppOptions.fileName property?: string
path2draw/ui:DrawingAppOptions.fill property?: string | null
path2draw/ui:DrawingAppOptions.fit property?: "contain" | "width" | "auto"
path2draw/ui:DrawingAppOptions.height property?: number
path2draw/ui:DrawingAppOptions.insertImage property?: boolean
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
path2draw/ui:DrawingAppOptions.trace property?: boolean | ((image: CanvasImageSource, options?: TraceImageOptions) => Promise<ShapeDraft[]>)
path2draw/ui:DrawingAppOptions.undo property?: boolean
path2draw/ui:DrawingAppOptions.width property?: number
path2draw/ui:DrawingAppOptions.zoom property?: boolean
path2draw/ui:ExportedFile interface
path2draw/ui:ExportedFile.blob property readonly: Blob
path2draw/ui:ExportedFile.fileName property readonly: string
path2draw/ui:ExportedFile.format property readonly: "svg" | "png"
path2draw/ui:Labels interface
path2draw/ui:Labels.addToSelection property readonly: string
path2draw/ui:Labels.align property readonly: string
path2draw/ui:Labels.alignBottom property readonly: string
path2draw/ui:Labels.alignCenter property readonly: string
path2draw/ui:Labels.alignLeft property readonly: string
path2draw/ui:Labels.alignMiddle property readonly: string
path2draw/ui:Labels.alignRight property readonly: string
path2draw/ui:Labels.alignTop property readonly: string
path2draw/ui:Labels.angle property readonly: string
path2draw/ui:Labels.apply property readonly: string
path2draw/ui:Labels.black property readonly: string
path2draw/ui:Labels.blackAndWhite property readonly: string
path2draw/ui:Labels.blue property readonly: string
path2draw/ui:Labels.blur property readonly: string
path2draw/ui:Labels.brightness property readonly: string
path2draw/ui:Labels.cancel property readonly: string
path2draw/ui:Labels.capButt property readonly: string
path2draw/ui:Labels.capRound property readonly: string
path2draw/ui:Labels.capSquare property readonly: string
path2draw/ui:Labels.clear property readonly: string
path2draw/ui:Labels.cleared property readonly: string
path2draw/ui:Labels.close property readonly: string
path2draw/ui:Labels.closePath property readonly: string
path2draw/ui:Labels.collapse property readonly: string
path2draw/ui:Labels.colorAlpha property readonly: string
path2draw/ui:Labels.colorCount property readonly: string
path2draw/ui:Labels.colorDetails property readonly: string
path2draw/ui:Labels.colorFormat property readonly: string
path2draw/ui:Labels.colors property readonly: string
path2draw/ui:Labels.contrast property readonly: string
path2draw/ui:Labels.convert property readonly: string
path2draw/ui:Labels.convertNotLoaded property readonly: string
path2draw/ui:Labels.convertToShapes property readonly: string
path2draw/ui:Labels.convertToShapesCaption property readonly: string
path2draw/ui:Labels.converting property readonly: string
path2draw/ui:Labels.copied property readonly: string
path2draw/ui:Labels.copyFailed property readonly: string
path2draw/ui:Labels.copyImage property readonly: string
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
path2draw/ui:Labels.detail property readonly: string
path2draw/ui:Labels.discard property readonly: string
path2draw/ui:Labels.discardQuestion property readonly: string
path2draw/ui:Labels.done property readonly: string
path2draw/ui:Labels.download property readonly: string
path2draw/ui:Labels.downloadCaption property readonly: string
path2draw/ui:Labels.downloadPng property readonly: string
path2draw/ui:Labels.downloadSvg property readonly: string
path2draw/ui:Labels.drawHere property readonly: string
path2draw/ui:Labels.drawInSequence property readonly: string
path2draw/ui:Labels.drawOrder property readonly: string
path2draw/ui:Labels.drawTogether property readonly: string
path2draw/ui:Labels.drawing property readonly: string
path2draw/ui:Labels.duplicate property readonly: string
path2draw/ui:Labels.easeIn property readonly: string
path2draw/ui:Labels.easeInOut property readonly: string
path2draw/ui:Labels.easeLinear property readonly: string
path2draw/ui:Labels.easeOut property readonly: string
path2draw/ui:Labels.edit property readonly: string
path2draw/ui:Labels.editPoints property readonly: string
path2draw/ui:Labels.editText property readonly: string
path2draw/ui:Labels.effects property readonly: string
path2draw/ui:Labels.ellipse property readonly: string
path2draw/ui:Labels.eraser property readonly: string
path2draw/ui:Labels.erasers property readonly: string
path2draw/ui:Labels.expand property readonly: string
path2draw/ui:Labels.fadeIn property readonly: string
path2draw/ui:Labels.fadeInOut property readonly: string
path2draw/ui:Labels.fadeOut property readonly: string
path2draw/ui:Labels.fill property readonly: string
path2draw/ui:Labels.fillEvenodd property readonly: string
path2draw/ui:Labels.fillNonzero property readonly: string
path2draw/ui:Labels.fillRule property readonly: string
path2draw/ui:Labels.filter property readonly: string
path2draw/ui:Labels.filterAmount property readonly: string
path2draw/ui:Labels.filterChange property readonly: string
path2draw/ui:Labels.filterGlitch property readonly: string
path2draw/ui:Labels.filterMosaic property readonly: string
path2draw/ui:Labels.filterStay property readonly: string
path2draw/ui:Labels.filterSteady property readonly: string
path2draw/ui:Labels.filterStronger property readonly: string
path2draw/ui:Labels.filterWeaker property readonly: string
path2draw/ui:Labels.fitAll property readonly: string
path2draw/ui:Labels.font property readonly: string
path2draw/ui:Labels.fontMonospace property readonly: string
path2draw/ui:Labels.fontSansSerif property readonly: string
path2draw/ui:Labels.fontSerif property readonly: string
path2draw/ui:Labels.grayscale property readonly: string
path2draw/ui:Labels.green property readonly: string
path2draw/ui:Labels.group property readonly: string
path2draw/ui:Labels.hide property readonly: string
path2draw/ui:Labels.history property readonly: string
path2draw/ui:Labels.image property readonly: string
path2draw/ui:Labels.imageCount property readonly: string
path2draw/ui:Labels.imageFailed property readonly: string
path2draw/ui:Labels.insertImage property readonly: string
path2draw/ui:Labels.insertImageCaption property readonly: string
path2draw/ui:Labels.invalidDash property readonly: string
path2draw/ui:Labels.invalidPath property readonly: string
path2draw/ui:Labels.joinBevel property readonly: string
path2draw/ui:Labels.joinMiter property readonly: string
path2draw/ui:Labels.joinRound property readonly: string
path2draw/ui:Labels.keepDrawing property readonly: string
path2draw/ui:Labels.largerText property readonly: string
path2draw/ui:Labels.layers property readonly: string
path2draw/ui:Labels.line property readonly: string
path2draw/ui:Labels.lineCap property readonly: string
path2draw/ui:Labels.lineColor property readonly: string
path2draw/ui:Labels.lineJoin property readonly: string
path2draw/ui:Labels.lock property readonly: string
path2draw/ui:Labels.lockAspect property readonly: string
path2draw/ui:Labels.makeMorph property readonly: string
path2draw/ui:Labels.medium property readonly: string
path2draw/ui:Labels.miterLimit property readonly: string
path2draw/ui:Labels.mixed property readonly: string
path2draw/ui:Labels.moreStyles property readonly: string
path2draw/ui:Labels.morphAfter property readonly: string
path2draw/ui:Labels.morphBefore property readonly: string
path2draw/ui:Labels.motion property readonly: string
path2draw/ui:Labels.motionBlink property readonly: string
path2draw/ui:Labels.motionDelay property readonly: string
path2draw/ui:Labels.motionDraw property readonly: string
path2draw/ui:Labels.motionDuration property readonly: string
path2draw/ui:Labels.motionEasing property readonly: string
path2draw/ui:Labels.motionFade property readonly: string
path2draw/ui:Labels.motionKind property readonly: string
path2draw/ui:Labels.motionMorph property readonly: string
path2draw/ui:Labels.motionMove property readonly: string
path2draw/ui:Labels.motionRepeat property readonly: string
path2draw/ui:Labels.motionRotate property readonly: string
path2draw/ui:Labels.motionScale property readonly: string
path2draw/ui:Labels.motionStay property readonly: string
path2draw/ui:Labels.motionTimes property readonly: string
path2draw/ui:Labels.motionTurns property readonly: string
path2draw/ui:Labels.move property readonly: string
path2draw/ui:Labels.moved property readonly: string
path2draw/ui:Labels.needStrokeOrFill property readonly: string
path2draw/ui:Labels.noShapes property readonly: string
path2draw/ui:Labels.none property readonly: string
path2draw/ui:Labels.notAColor property readonly: string
path2draw/ui:Labels.onlyBackground property readonly: string
path2draw/ui:Labels.opacity property readonly: string
path2draw/ui:Labels.openFailed property readonly: string
path2draw/ui:Labels.openPath property readonly: string
path2draw/ui:Labels.orange property readonly: string
path2draw/ui:Labels.paint property readonly: string
path2draw/ui:Labels.paintCaption property readonly: string
path2draw/ui:Labels.paintTarget property readonly: string
path2draw/ui:Labels.partEraser property readonly: string
path2draw/ui:Labels.pathData property readonly: string
path2draw/ui:Labels.pen property readonly: string
path2draw/ui:Labels.play property readonly: string
path2draw/ui:Labels.points property readonly: string
path2draw/ui:Labels.positionAndSize property readonly: string
path2draw/ui:Labels.positionTab property readonly: string
path2draw/ui:Labels.previewMotion property readonly: string
path2draw/ui:Labels.recentColors property readonly: string
path2draw/ui:Labels.rect property readonly: string
path2draw/ui:Labels.red property readonly: string
path2draw/ui:Labels.redo property readonly: string
path2draw/ui:Labels.removeFilter property readonly: string
path2draw/ui:Labels.removeMotion property readonly: string
path2draw/ui:Labels.repeatAlternate property readonly: string
path2draw/ui:Labels.repeatLoop property readonly: string
path2draw/ui:Labels.repeatOnce property readonly: string
path2draw/ui:Labels.resetEffects property readonly: string
path2draw/ui:Labels.resetZoom property readonly: string
path2draw/ui:Labels.revert property readonly: string
path2draw/ui:Labels.roundRect property readonly: string
path2draw/ui:Labels.saveFailed property readonly: string
path2draw/ui:Labels.saveFileFailed property readonly: string
path2draw/ui:Labels.select property readonly: string
path2draw/ui:Labels.selection property readonly: string
path2draw/ui:Labels.selectionActions property readonly: string
path2draw/ui:Labels.selectionSettings property readonly: string
path2draw/ui:Labels.sepia property readonly: string
path2draw/ui:Labels.shadow property readonly: string
path2draw/ui:Labels.shadowOn property readonly: string
path2draw/ui:Labels.shape property readonly: string
path2draw/ui:Labels.shapeCount property readonly: string
path2draw/ui:Labels.shapePoints property readonly: string
path2draw/ui:Labels.shapeRect property readonly: string
path2draw/ui:Labels.shapes property readonly: string
path2draw/ui:Labels.shapesSelected property readonly: string
path2draw/ui:Labels.share property readonly: string
path2draw/ui:Labels.shareFailed property readonly: string
path2draw/ui:Labels.show property readonly: string
path2draw/ui:Labels.showAllPoints property readonly: string
path2draw/ui:Labels.smallerText property readonly: string
path2draw/ui:Labels.spaceHorizontally property readonly: string
path2draw/ui:Labels.spaceVertically property readonly: string
path2draw/ui:Labels.splitMorph property readonly: string
path2draw/ui:Labels.stop property readonly: string
path2draw/ui:Labels.styleDetails property readonly: string
path2draw/ui:Labels.styleTab property readonly: string
path2draw/ui:Labels.svgBackground property readonly: string
path2draw/ui:Labels.svgBackgroundOff property readonly: string
path2draw/ui:Labels.svgBackgroundOn property readonly: string
path2draw/ui:Labels.svgMotionAgain property readonly: string
path2draw/ui:Labels.svgMotionAsSet property readonly: string
path2draw/ui:Labels.svgMotionNone property readonly: string
path2draw/ui:Labels.svgSettings property readonly: string
path2draw/ui:Labels.svgTheme property readonly: string
path2draw/ui:Labels.svgThemeAuto property readonly: string
path2draw/ui:Labels.svgThemeDark property readonly: string
path2draw/ui:Labels.svgThemeLight property readonly: string
path2draw/ui:Labels.text property readonly: string
path2draw/ui:Labels.textSize property readonly: string
path2draw/ui:Labels.thick property readonly: string
path2draw/ui:Labels.thin property readonly: string
path2draw/ui:Labels.tools property readonly: string
path2draw/ui:Labels.traceColors property readonly: string
path2draw/ui:Labels.traceCutout property readonly: string
path2draw/ui:Labels.traceLineart property readonly: string
path2draw/ui:Labels.traceMethod property readonly: string
path2draw/ui:Labels.tracePhoto property readonly: string
path2draw/ui:Labels.undo property readonly: string
path2draw/ui:Labels.ungroup property readonly: string
path2draw/ui:Labels.unlock property readonly: string
path2draw/ui:Labels.width property readonly: string
path2draw/ui:Labels.widths property readonly: string
path2draw/ui:Labels.zoom property readonly: string
path2draw/ui:Labels.zoomIn property readonly: string
path2draw/ui:Labels.zoomOut property readonly: string
path2draw/ui:ToolName type: "pen" | "line" | "text" | "rect" | "roundRect" | "ellipse" | "eraser" | "partEraser" | "select" | "move" | "edit"
path2draw/ui:mountDrawingApp function
path2draw/ui:mountDrawingApp() returns: DrawingApp
path2draw/ui:mountDrawingApp(1) param container: Element
path2draw/ui:mountDrawingApp(2) param options?: DrawingAppOptions
path2draw/ui:openDrawingAppDialog function
path2draw/ui:openDrawingAppDialog() returns: Promise<DrawingAppDialogResult | null>
path2draw/ui:openDrawingAppDialog(1) param options?: DrawingAppDialogOptions
path2draw:CanvasChange interface
path2draw:CanvasChange.at property readonly?: { readonly x: number; readonly y: number; }
path2draw:CanvasChange.fit property readonly?: "contain" | "width" | { readonly width: number; }
path2draw:CanvasChange.reset property readonly?: boolean
path2draw:CanvasChange.scrollBy property readonly?: { readonly x: number; readonly y: number; }
path2draw:CanvasChange.zoom property readonly?: number
path2draw:CanvasView interface
path2draw:CanvasView.fit property readonly: "contain" | "width" | { readonly width: number; }
path2draw:CanvasView.maxZoom property readonly: number
path2draw:CanvasView.zoom property readonly: number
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
path2draw:DrawOptions.panMargin property?: number
path2draw:DrawOptions.tool property?: Tool | null
path2draw:DrawOptions.width property?: number
path2draw:DrawOptions.zoom property?: ZoomGestures | null
path2draw:Drawing interface
path2draw:Drawing.active property readonly: boolean
path2draw:Drawing.canRedo property readonly: boolean
path2draw:Drawing.canUndo property readonly: boolean
path2draw:Drawing.cancel method
path2draw:Drawing.cancel() returns: void
path2draw:Drawing.changeCanvas method
path2draw:Drawing.changeCanvas() returns: void
path2draw:Drawing.changeCanvas(1) param change: CanvasChange
path2draw:Drawing.color property: string
path2draw:Drawing.destroy method
path2draw:Drawing.destroy() returns: void
path2draw:Drawing.duplicate method
path2draw:Drawing.duplicate() returns: string[]
path2draw:Drawing.duplicate(1) param ids: readonly string[]
path2draw:Drawing.duplicate(2) param options?: { offset?: { x: number; y: number; }; }
path2draw:Drawing.fill property: string | null
path2draw:Drawing.finishTool method
path2draw:Drawing.finishTool() returns: boolean
path2draw:Drawing.getByIds method
path2draw:Drawing.getByIds() returns: ShapeData[]
path2draw:Drawing.getByIds(1) param ids: readonly string[]
path2draw:Drawing.group method
path2draw:Drawing.group() returns: string | null
path2draw:Drawing.group(1) param ids: readonly string[]
path2draw:Drawing.height property readonly: number
path2draw:Drawing.lineWidth property: number
path2draw:Drawing.onChange method
path2draw:Drawing.onChange() returns: () => void
path2draw:Drawing.onChange(1) param listener: (change: DrawingChange) => void
path2draw:Drawing.pointOf method
path2draw:Drawing.pointOf() returns: DOMPoint
path2draw:Drawing.pointOf(1) param event: Readonly<{ clientX: number; clientY: number; }>
path2draw:Drawing.preview method
path2draw:Drawing.preview#2 method
path2draw:Drawing.preview#2() returns: void
path2draw:Drawing.preview#2(1) param shape: null
path2draw:Drawing.preview() returns: void
path2draw:Drawing.preview(1) param shape: ShapeDraft
path2draw:Drawing.redo method
path2draw:Drawing.redo() returns: void
path2draw:Drawing.redraw method
path2draw:Drawing.redraw() returns: void
path2draw:Drawing.remove method
path2draw:Drawing.remove() returns: string[]
path2draw:Drawing.remove(1) param ids: readonly string[]
path2draw:Drawing.select method
path2draw:Drawing.select() returns: boolean
path2draw:Drawing.select(1) param ids: readonly string[]
path2draw:Drawing.selection property readonly: ShapeSelection
path2draw:Drawing.shapes property readonly: readonly ShapeData[]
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
path2draw:Drawing.ungroup method
path2draw:Drawing.ungroup() returns: string[]
path2draw:Drawing.ungroup(1) param ids: readonly string[]
path2draw:Drawing.update method
path2draw:Drawing.update() returns: string[]
path2draw:Drawing.update(1) param shapes: readonly (ShapeUpdate | ShapeDraft)[]
path2draw:Drawing.view property readonly: CanvasView
path2draw:Drawing.width property readonly: number
path2draw:DrawingChange interface
path2draw:DrawingChange.selection property readonly: boolean
path2draw:DrawingChange.shapes property readonly: ShapeChanges
path2draw:DrawingChange.view property readonly: boolean
path2draw:DrawingData interface
path2draw:DrawingData.schema property readonly: number
path2draw:EditToolOptions interface
path2draw:EditToolOptions.color property?: string
path2draw:EditToolOptions.textLabel property?: string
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
path2draw:MoveToolOptions.resize property?: boolean
path2draw:MoveToolOptions.rotate property?: boolean
path2draw:MoveToolOptions.tolerance property?: number | ((event: PointerEvent) => number)
path2draw:PathStyle interface
path2draw:PathStyle.blur property?: number
path2draw:PathStyle.fillRule property?: "nonzero" | "evenodd"
path2draw:PathStyle.fillStyle property?: string
path2draw:PathStyle.globalAlpha property?: number
path2draw:PathStyle.lineCap property?: "butt" | "round" | "square"
path2draw:PathStyle.lineDash property?: readonly number[]
path2draw:PathStyle.lineDashOffset property?: number
path2draw:PathStyle.lineJoin property?: "bevel" | "round" | "miter"
path2draw:PathStyle.lineWidth property?: number
path2draw:PathStyle.miterLimit property?: number
path2draw:PathStyle.shadowBlur property?: number
path2draw:PathStyle.shadowColor property?: string
path2draw:PathStyle.shadowOffsetX property?: number
path2draw:PathStyle.shadowOffsetY property?: number
path2draw:PathStyle.strokeStyle property?: string
path2draw:PenToolOptions interface
path2draw:PenToolOptions.lineWidth property?: number
path2draw:PenToolOptions.minDistance property?: number
path2draw:PenToolOptions.strokeStyle property?: string
path2draw:ShapeAlignment type: "left" | "center" | "right" | "top" | "middle" | "bottom" | "spaceHorizontally" | "spaceVertically"
path2draw:ShapeChanges type: Readonly<Record<string, ShapeData | null>>
path2draw:ShapeData interface
path2draw:ShapeData.d property readonly: string
path2draw:ShapeData.filter property readonly?: readonly ShapeFilter[]
path2draw:ShapeData.groupFilters property readonly?: Readonly<Record<string, readonly ShapeFilter[]>>
path2draw:ShapeData.groupMotions property readonly?: Readonly<Record<string, ShapeMotion>>
path2draw:ShapeData.groups property readonly?: readonly string[]
path2draw:ShapeData.hidden property readonly?: true
path2draw:ShapeData.id property readonly: string
path2draw:ShapeData.image property readonly?: ShapeImage
path2draw:ShapeData.locked property readonly?: true
path2draw:ShapeData.motion property readonly?: ShapeMotion
path2draw:ShapeData.style property readonly: PathStyle
path2draw:ShapeData.text property readonly?: ShapeText
path2draw:ShapeData.transform property readonly?: readonly [number, number, number, number, number, number]
path2draw:ShapeData.z property readonly: string
path2draw:ShapeDraft interface
path2draw:ShapeDraft.d property readonly: string | ((path: CanvasPath) => void)
path2draw:ShapeDraft[extends] extends: ShapeProps
path2draw:ShapeFilter type: { readonly type: "glitch" | "mosaic"; readonly amount?: number; readonly to?: "in" | "out" | "in-out"; readonly stay?: number; readonly duration: number; readonly delay?: number; readonly repeat?: "once" | "loop" | "alternate"; readonly easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out"; }
path2draw:ShapeImage interface
path2draw:ShapeImage.brightness property readonly?: number
path2draw:ShapeImage.contrast property readonly?: number
path2draw:ShapeImage.grayscale property readonly?: number
path2draw:ShapeImage.height property readonly: number
path2draw:ShapeImage.sepia property readonly?: number
path2draw:ShapeImage.src property readonly: string
path2draw:ShapeImage.width property readonly: number
path2draw:ShapeMotion type: { readonly duration: number; readonly delay?: number; readonly repeat?: "once" | "loop" | "alternate"; readonly easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out"; } & ({ readonly type: "move"; readonly x: number; readonly y: number; } | { readonly type: "rotate"; readonly turns: number; } | { readonly type: "scale"; readonly scale: number; } | { readonly type: "fade"; readonly to: "in" | "out" | "in-out"; readonly stay?: number; } | { readonly type: "blink"; } | { readonly type: "draw"; readonly to?: "in" | "out" | "in-out"; readonly stay?: number; readonly order?: "sequence" | "together"; } | { readonly type: "morph"; readonly d?: string; readonly to?: "in" | "out" | "in-out"; readonly stay?: number; })
path2draw:ShapeProps interface
path2draw:ShapeProps.d property readonly?: string | ((path: CanvasPath) => void)
path2draw:ShapeProps.filter property readonly?: readonly ShapeFilter[] | null
path2draw:ShapeProps.groupFilters property readonly?: Readonly<Record<string, readonly ShapeFilter[]>>
path2draw:ShapeProps.groupMotions property readonly?: Readonly<Record<string, ShapeMotion>>
path2draw:ShapeProps.groups property readonly?: readonly string[]
path2draw:ShapeProps.hidden property readonly?: boolean
path2draw:ShapeProps.image property readonly?: ShapeImage
path2draw:ShapeProps.locked property readonly?: boolean
path2draw:ShapeProps.motion property readonly?: ShapeMotion | null
path2draw:ShapeProps.style property readonly?: PathStyle
path2draw:ShapeProps.text property readonly?: ShapeText
path2draw:ShapeProps.transform property readonly?: readonly [number, number, number, number, number, number] | DOMMatrix2DInit
path2draw:ShapeProps.z property readonly?: string | { readonly above: string; } | { readonly below: string; }
path2draw:ShapeSelection interface
path2draw:ShapeSelection.bounds property readonly: DOMRectReadOnly | null
path2draw:ShapeSelection.ids property readonly: readonly string[]
path2draw:ShapeSelection.shapes property readonly: readonly ShapeData[]
path2draw:ShapeText interface
path2draw:ShapeText.family property readonly: "sans-serif" | "serif" | "monospace"
path2draw:ShapeText.size property readonly: number
path2draw:ShapeText.value property readonly: string
path2draw:ShapeToolOptions interface
path2draw:ShapeToolOptions.fillStyle property?: string | null
path2draw:ShapeToolOptions.lineWidth property?: number
path2draw:ShapeToolOptions.minSize property?: number
path2draw:ShapeToolOptions.shape property?: "rect" | "roundRect" | "ellipse"
path2draw:ShapeToolOptions.strokeStyle property?: string
path2draw:ShapeUpdate interface
path2draw:ShapeUpdate.id property readonly: string
path2draw:ShapeUpdate.transformBy property readonly?: readonly [number, number, number, number, number, number] | DOMMatrix2DInit
path2draw:ShapeUpdate[extends] extends: ShapeProps
path2draw:TextToolOptions interface
path2draw:TextToolOptions.family property?: "sans-serif" | "serif" | "monospace"
path2draw:TextToolOptions.fillStyle property?: string
path2draw:TextToolOptions.label property?: string
path2draw:TextToolOptions.size property?: number
path2draw:TextToolOptions.sizeByDrag property?: boolean
path2draw:ToBlobOptions interface
path2draw:ToBlobOptions.beforeDraw method?
path2draw:ToBlobOptions.beforeDraw() returns: void
path2draw:ToBlobOptions.beforeDraw(1) param ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
path2draw:ToBlobOptions.quality property readonly?: number
path2draw:ToBlobOptions.scale property readonly?: number
path2draw:ToBlobOptions.type property readonly?: string
path2draw:ToSVGOptions interface
path2draw:ToSVGOptions.background property readonly?: boolean | undefined
path2draw:ToSVGOptions.precision property readonly?: number
path2draw:ToSVGOptions.theme property readonly?: "light" | "dark" | "auto" | undefined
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
path2draw:alignShapes function
path2draw:alignShapes() returns: string[]
path2draw:alignShapes(1) param drawing: Drawing
path2draw:alignShapes(2) param ids: readonly string[]
path2draw:alignShapes(3) param alignment: ShapeAlignment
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
path2draw:imageShape function
path2draw:imageShape() returns: Promise<ShapeDraft>
path2draw:imageShape(1) param source: Blob | CanvasImageSource
path2draw:imageShape(2) param drawing: Drawing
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
path2draw:shapeAt function
path2draw:shapeAt() returns: ShapeData | undefined
path2draw:shapeAt(1) param shapes: readonly ShapeData[]
path2draw:shapeAt(2) param x: number
path2draw:shapeAt(3) param y: number
path2draw:shapeAt(4) param tolerance?: number
path2draw:shapeTool function
path2draw:shapeTool() returns: Tool
path2draw:shapeTool(1) param options?: ShapeToolOptions
path2draw:textTool function
path2draw:textTool() returns: Tool
path2draw:textTool(1) param options?: TextToolOptions
path2draw:zoomGestures function
path2draw:zoomGestures() returns: ZoomGestures
path2draw:zoomGestures(1) param options?: ZoomGesturesOptions
```
