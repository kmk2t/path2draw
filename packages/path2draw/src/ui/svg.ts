const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_ATTRS: readonly (readonly [string, string])[] = [
  ["viewBox", "0 0 24 24"],
  ["width", "24"],
  ["height", "24"],
  ["fill", "none"],
  ["stroke", "currentColor"],
  ["stroke-width", "1.8"],
  ["stroke-linecap", "round"],
  ["stroke-linejoin", "round"],
  ["aria-hidden", "true"],
  ["focusable", "false"],
];

export type SvgChild =
  string | readonly [tag: "path" | "circle" | "rect", attrs: Readonly<Record<string, string>>];

export const TRASH = "M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v5M14 11v5";

export type IconSpec = string | (() => SVGElement);

export function createSvgIcon(...children: readonly SvgChild[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [k, v] of SVG_ATTRS) svg.setAttribute(k, v);
  for (const child of children) {
    if (typeof child === "string") {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", child);
      svg.append(path);
    } else {
      const [tag, attrs] = child;
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
    }
  }
  return svg;
}

export function setIcon(container: HTMLElement, icon: IconSpec): void {
  if (typeof icon === "function") {
    container.replaceChildren(icon());
  } else {
    container.innerHTML = icon;
  }
}
