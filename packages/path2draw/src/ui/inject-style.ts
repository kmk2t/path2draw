interface Sheet {
  readonly parts: string[];
  write(css: string): void;
}

const sheets = new WeakMap<Node, Sheet>();

function newSheet(root: Document | ShadowRoot, doc: Document): Sheet {
  const view = doc.defaultView;
  const canAdopt =
    view !== null &&
    Array.isArray(root.adoptedStyleSheets) &&
    "replaceSync" in view.CSSStyleSheet.prototype;
  if (canAdopt) {
    const sheet = new view.CSSStyleSheet();
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return { parts: [], write: (css) => sheet.replaceSync(css) };
  }
  const style = doc.createElement("style");
  style.dataset.path2drawUi = "";
  (root === doc ? (doc.head ?? doc.documentElement) : root).append(style);
  return {
    parts: [],
    write(css) {
      style.textContent = css;
    },
  };
}

/** Puts the CSS into the document or the shadow root of the container, once, all of it in one style sheet. */
export function injectStyle(container: Element, css: string): void {
  const doc = container.ownerDocument;
  const found = container.getRootNode();
  const root = found.nodeType === Node.DOCUMENT_FRAGMENT_NODE && "host" in found ? found : doc;
  const sheet = sheets.get(root) ?? newSheet(root as Document | ShadowRoot, doc);
  sheets.set(root, sheet);
  if (sheet.parts.includes(css)) return;
  sheet.parts.push(css);
  sheet.write(sheet.parts.join("\n"));
}
