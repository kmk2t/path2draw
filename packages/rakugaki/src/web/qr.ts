import { encode } from "uqr";

const QUIET = 4;

/** QR as an inline SVG, made in the page. Nothing is sent to an outside service. */
export function qrSvg(text: string): SVGSVGElement {
  const { data } = encode(text, { ecc: "L", border: 0 });
  const size = data.length + QUIET * 2;
  let d = "";
  data.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end]) end++;
      d += `M${x + QUIET} ${y + QUIET}h${end - x}v1h${-(end - x)}z`;
      x = end;
    }
  });
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("aria-hidden", "true");
  const bg = document.createElementNS(ns, "rect");
  bg.setAttribute("width", String(size));
  bg.setAttribute("height", String(size));
  bg.setAttribute("fill", "#fff");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "#000");
  svg.append(bg, path);
  return svg;
}
