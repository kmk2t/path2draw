declare module "react" {
  export function useEffect(
    effect: () => undefined | (() => void),
    deps?: readonly unknown[],
  ): void;
  export function useRef<T>(initial: T | null): { current: T | null };
  export function useState<T>(initial: T): [T, (next: T) => void];
}

declare module "react/jsx-runtime" {
  export namespace JSX {
    type Element = object;
    interface ElementChildrenAttribute {
      children: unknown;
    }
    interface IntrinsicElements {
      canvas: {
        ref?: { current: HTMLCanvasElement | null };
        style?: Record<string, string | number>;
      };
      div: {
        ref?: { current: HTMLDivElement | null };
        style?: Record<string, string | number>;
      };
      button: { type?: "button"; disabled?: boolean; onClick?: () => void; children?: unknown };
    }
  }
  export const Fragment: unique symbol;
  export function jsx(type: unknown, props: unknown): JSX.Element;
  export function jsxs(type: unknown, props: unknown): JSX.Element;
}
