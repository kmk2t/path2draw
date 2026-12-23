export interface SizableField {
  readonly element: HTMLTextAreaElement;
  readonly shownSize: number;
  resize(size: number): void;
  end(): void;
}

export interface SizeControl {
  place(): void;
  keepsFocus(target: EventTarget | null): boolean;
  remove(): void;
}

export interface TextSizing {
  size?: number | undefined;
  open(field: SizableField): SizeControl;
}

export const textSizings = new WeakMap<HTMLCanvasElement, TextSizing>();
