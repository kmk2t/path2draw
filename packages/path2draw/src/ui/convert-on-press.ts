import { activeElementOf } from "./active-element.ts";
import type { ConvertOptions, ConvertPanel } from "./convert.ts";
import type { Editor } from "./editor.ts";

export interface ConvertOnPressOptions extends Omit<ConvertOptions, "trace"> {
  trace: true | ConvertOptions["trace"];
  onLoadFailed(): void;
}

export type ConvertOnPress = Omit<ConvertPanel, "element">;

export function convertOnPress(
  container: HTMLElement,
  editor: Editor,
  { trace, onLoadFailed, ...options }: ConvertOnPressOptions,
): ConvertOnPress {
  const { drawing } = editor;
  let panel: ConvertPanel | undefined;
  let pressedFor: string | undefined;
  let focusAtPress: (Element | null)[] = [];
  let isLoading = false;
  let isDestroyed = false;

  const focused = () => [container.ownerDocument.activeElement, activeElementOf(container)];
  const hasFocusMovedAway = (button: HTMLElement) => {
    const stillHere = [...focusAtPress, button, options.canvas, container.ownerDocument.body, null];
    return focused().some((element) => !stillHere.includes(element));
  };
  const isStillWanted = (button: HTMLElement) => {
    const { ids } = drawing.selection;
    const isUnderTheOpenSheet = button.closest("[inert]") !== null;
    return (
      ids.length === 1 &&
      ids[0] === pressedFor &&
      !drawing.active &&
      !isUnderTheOpenSheet &&
      !hasFocusMovedAway(button)
    );
  };

  const importThePanel = () =>
    Promise.all([
      import("./convert.ts"),
      trace === true ? import("../trace.ts").then((entry) => entry.traceImage) : trace,
    ]).catch(() => undefined);

  const load = async (button: HTMLElement) => {
    isLoading = true;
    button.setAttribute("aria-busy", "true");
    const loaded = await importThePanel();
    button.removeAttribute("aria-busy");
    isLoading = false;
    if (isDestroyed) return;
    if (!loaded) return onLoadFailed();
    const [{ mountConvert }, traceImage] = loaded;
    panel = mountConvert(container, editor, { ...options, trace: traceImage });
  };

  return {
    get isOpen() {
      return !!panel?.isOpen;
    },
    async open(button) {
      pressedFor = drawing.selection.ids[0];
      focusAtPress = focused();
      if (isLoading) return;
      if (!panel) await load(button);
      if (isStillWanted(button)) panel?.open(button);
    },
    bringImageIntoView: () => panel?.bringImageIntoView(),
    destroy() {
      isDestroyed = true;
      panel?.destroy();
    },
  };
}
