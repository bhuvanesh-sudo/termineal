// Puts the active tab's pane elements into nested split containers.
import { effectiveSplit } from "../model/compact";
import type { Layout } from "../model/workspace";

export function renderPaneLayout(host: HTMLElement, layout: Layout, paneEls: Map<string, HTMLElement>, widthPx: number): void {
  const build = (l: Layout): HTMLElement => {
    if ("pane" in l) {
      const el = paneEls.get(l.pane);
      if (el) return el;
      const missing = document.createElement("div");
      missing.className = "pane";
      return missing;
    }
    const box = document.createElement("div");
    box.className = `split split-${effectiveSplit(l.split, widthPx)}`;
    box.append(build(l.children[0]), build(l.children[1]));
    return box;
  };
  host.replaceChildren(build(layout));
}
