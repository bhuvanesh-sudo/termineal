// Puts the active tab's pane elements into nested split containers,
// with a draggable divider between the two sides of each split.
import { effectiveSplit } from "../model/compact";
import type { Layout } from "../model/workspace";

// What each host currently shows, so an unchanged layout isn't rebuilt
// (rebuilding moves the panes, which takes the typing focus away).
const shown = new WeakMap<HTMLElement, string>();

function layoutKey(l: Layout, widthPx: number): string {
  if ("pane" in l) return l.pane;
  return `${effectiveSplit(l.split, widthPx)}:${l.ratio ?? 0.5}(${layoutKey(l.children[0], widthPx)},${layoutKey(l.children[1], widthPx)})`;
}

export function renderPaneLayout(
  host: HTMLElement,
  layout: Layout,
  paneEls: Map<string, HTMLElement>,
  widthPx: number,
  onRatio?: (path: number[], ratio: number, done: boolean) => void,
): void {
  const build = (l: Layout, path: number[]): HTMLElement => {
    if ("pane" in l) {
      const el = paneEls.get(l.pane);
      if (el) return el;
      const missing = document.createElement("div");
      missing.className = "pane";
      return missing;
    }
    const dir = effectiveSplit(l.split, widthPx);
    const box = document.createElement("div");
    box.className = `split split-${dir}`;
    const a = build(l.children[0], [...path, 0]);
    const b = build(l.children[1], [...path, 1]);
    const apply = (r: number) => {
      a.style.flex = `${r} 1 0`;
      b.style.flex = `${1 - r} 1 0`;
    };
    apply(l.ratio ?? 0.5);

    const handle = document.createElement("div");
    handle.className = `split-handle split-handle-${dir}`;
    handle.title = "Drag to resize · Ctrl+Alt+= evens out";
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add("dragging");
      const rect = box.getBoundingClientRect();
      const ratioAt = (ev: PointerEvent) =>
        dir === "row" ? (ev.clientX - rect.left) / rect.width : (ev.clientY - rect.top) / rect.height;
      let last = l.ratio ?? 0.5;
      const move = (ev: PointerEvent) => {
        last = Math.min(0.85, Math.max(0.15, ratioAt(ev)));
        apply(last);
        onRatio?.(path, last, false);
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.classList.remove("dragging");
        onRatio?.(path, last, true);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up, { once: true });
      handle.addEventListener("pointercancel", up, { once: true });
    });
    handle.addEventListener("dblclick", () => {
      apply(0.5);
      onRatio?.(path, 0.5, true);
    });
    box.append(a, handle, b);
    return box;
  };
  const key = layoutKey(layout, widthPx);
  const inPlace = [...paneEls.values()].every((el) => host.contains(el));
  if (shown.get(host) === key && inPlace) return;

  const focused = document.activeElement as HTMLElement | null;
  host.replaceChildren(build(layout, []));
  shown.set(host, key);
  if (focused && focused !== document.activeElement && focused.isConnected) focused.focus({ preventScroll: true });
}
