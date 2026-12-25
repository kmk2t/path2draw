const rootsThatKeepTheStyle = new Map<string, WeakSet<Node>>();

export function injectStyle(container: Element, css: string): void {
  const doc = container.ownerDocument;
  const found = container.getRootNode();
  const root = found.nodeType === Node.DOCUMENT_FRAGMENT_NODE && "host" in found ? found : doc;
  const roots = rootsThatKeepTheStyle.get(css) ?? new WeakSet<Node>();
  rootsThatKeepTheStyle.set(css, roots);
  if (roots.has(root)) return;
  roots.add(root);
  const view = doc.defaultView;
  const holder = root as Document | ShadowRoot;
  const canAdopt =
    view !== null &&
    Array.isArray(holder.adoptedStyleSheets) &&
    "replaceSync" in view.CSSStyleSheet.prototype;
  if (canAdopt) {
    const sheet = new view.CSSStyleSheet();
    sheet.replaceSync(css);
    holder.adoptedStyleSheets = [...holder.adoptedStyleSheets, sheet];
    return;
  }
  const style = doc.createElement("style");
  style.dataset.path2drawUi = "";
  style.textContent = css;
  (root === doc ? (doc.head ?? doc.documentElement) : holder).append(style);
}
