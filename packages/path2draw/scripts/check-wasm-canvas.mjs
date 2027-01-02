// A canvas that paints nothing and notes what it is told to paint, for `check-wasm-painter.mjs`.
const IDENTITY = [1, 0, 0, 1, 0, 0];
const STYLE = {
  fillStyle: "#000",
  strokeStyle: "#000",
  globalAlpha: 1,
  globalCompositeOperation: "source-over",
  lineWidth: 1,
  lineCap: "butt",
  lineJoin: "miter",
  miterLimit: 10,
  lineDashOffset: 0,
  shadowColor: "",
  shadowBlur: 0,
  shadowOffsetX: 0,
  shadowOffsetY: 0,
  font: "",
  textAlign: "",
  textBaseline: "",
  direction: "",
};

/** What was painted on all canvases, in its order, each with all that decides how it looks */
export const painted = [];

const short = (d) => (d.length > 50 ? `${d.slice(0, 40)}... ${d.length}` : d);

class FakeContext {
  #saved = [];
  #path = [];
  #own;
  /** Stands for what the canvas shows: two that were painted the same have the same */
  content;

  constructor(canvas) {
    this.canvas = canvas;
    this.start();
  }

  start() {
    this.#own = { matrix: IDENTITY, clips: [], dash: [] };
    this.content = 0;
    Object.assign(this, STYLE);
  }

  #note(name, ...given) {
    const style = Object.keys(STYLE).flatMap((key) =>
      this[key] === STYLE[key] ? [] : [[key, this[key]]],
    );
    const note = JSON.stringify([name, given, this.#own, style]);
    painted.push(note);
    for (let i = 0; i < note.length; i++) {
      this.content = (Math.imul(this.content, 31) + note.charCodeAt(i)) | 0;
    }
  }

  save() {
    const style = Object.fromEntries(Object.keys(STYLE).map((key) => [key, this[key]]));
    this.#saved.push([this.#own, style]);
  }

  restore() {
    const [own, style] = this.#saved.pop();
    this.#own = own;
    Object.assign(this, style);
  }

  getTransform() {
    const [a, b, c, d, e, f] = this.#own.matrix;
    return { a, b, c, d, e, f };
  }

  setTransform(...matrix) {
    this.#own = { ...this.#own, matrix };
  }

  resetTransform() {
    this.#own = { ...this.#own, matrix: IDENTITY };
  }

  transform(a, b, c, d, e, f) {
    const [A, B, C, D, E, F] = this.#own.matrix;
    const turned = (x, y) => [A * x + C * y, B * x + D * y];
    const [x, y] = turned(e, f);
    this.setTransform(...turned(a, b), ...turned(c, d), x + E, y + F);
  }

  setLineDash(dash) {
    this.#own = { ...this.#own, dash };
  }

  beginPath() {
    this.#path = [];
  }

  rect(...box) {
    this.#path.push([box, this.#own.matrix]);
  }

  clip() {
    this.#own = { ...this.#own, clips: [...this.#own.clips, this.#path] };
  }

  clearRect(...box) {
    if (this.content === 0) return;
    const [x, y, width, height] = box;
    const isWhole = x === 0 && y === 0 && width === this.canvas.width;
    const isPlain = this.#own.matrix === IDENTITY && this.#own.clips.length === 0;
    if (isWhole && height === this.canvas.height && isPlain) this.content = 0;
    else this.#note("clearRect", ...box);
  }

  fill(path, rule) {
    this.#note("fill", short(path.d), rule);
  }

  stroke(path) {
    this.#note("stroke", short(path.d));
  }

  fillText(...given) {
    this.#note("fillText", ...given);
  }

  drawImage(source, ...given) {
    // A picture with nothing on it
    if (source.context?.content === 0) return;
    this.#note("drawImage", source.context?.content ?? source, ...given);
  }
}

export class FakeCanvas extends EventTarget {
  #size;
  context = new FakeContext(this);

  constructor(width, height) {
    super();
    this.#size = [width, height];
  }

  get width() {
    return this.#size[0];
  }

  set width(width) {
    this.#size[0] = width;
    this.context.start();
  }

  get height() {
    return this.#size[1];
  }

  set height(height) {
    this.#size[1] = height;
    this.context.start();
  }

  getContext() {
    return this.context;
  }
}

export class FakePath {
  d;

  constructor(d = "") {
    this.d = d;
  }

  moveTo(...at) {
    this.d += `M${at}`;
  }

  lineTo(...at) {
    this.d += `L${at}`;
  }

  bezierCurveTo(...at) {
    this.d += `C${at}`;
  }
}
