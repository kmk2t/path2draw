/** The open text field, as the control that changes its size sees it. */
export interface SizableField {
  readonly element: HTMLTextAreaElement;
  /** The size the text shows at, in drawing units: its scale is counted in */
  readonly size: number;
  resize(size: number): void;
  end(): void;
}

export interface SizeControl {
  /** Called whenever the field may have moved */
  place(): void;
  /** Whether the focus is still with the text when it is on `target` */
  has(target: EventTarget | null): boolean;
  remove(): void;
}

/** What `path2draw/ui` keeps for the texts of a canvas: the size used last, and the control beside an open field. */
export interface TextSizing {
  size?: number | undefined;
  open(field: SizableField): SizeControl;
}

export const textSizings = new WeakMap<HTMLCanvasElement, TextSizing>();
