// Ctrl+F: find text in the focused terminal's output.
import type { App } from "../app";
import { icons } from "./icons";

export function installFindBar(app: App): void {
  let bar: HTMLElement | null = null;

  function close() {
    bar?.remove();
    bar = null;
    app.focusedView()?.clearFind();
    app.focusedView()?.focus();
  }

  app.hooks.showFind = () => {
    const pane = app.focusedPane();
    const view = app.focusedView();
    const box = pane ? app.paneEl(pane.id) : undefined;
    if (!pane || !view || !box) return;
    if (bar && bar.parentElement === box) {
      bar.querySelector("input")!.select();
      return;
    }
    bar?.remove();
    bar = document.createElement("div");
    bar.className = "find-bar";
    bar.innerHTML = `<span class="find-icon">${icons.search}</span><input aria-label="Find in output" placeholder="Find" spellcheck="false"><span class="find-count"></span>
      <button class="find-btn" aria-label="Previous match">${icons.up}</button><button class="find-btn" aria-label="Next match">${icons.down}</button><button class="find-btn" aria-label="Close find">${icons.close}</button>`;
    const input = bar.querySelector("input")!;
    const count = bar.querySelector<HTMLElement>(".find-count")!;
    const [prev, next, shut] = bar.querySelectorAll<HTMLButtonElement>(".find-btn");
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ffb68a";
    const go = (dir: "next" | "prev") => view.find(input.value, dir, accent());
    view.onFindResults(({ index, count: n }) => {
      if (!bar) return;
      count.textContent = !input.value ? "" : n === 0 ? "No matches" : index >= 0 ? `${index + 1} of ${n}` : `${n} found`;
    });
    input.addEventListener("input", () => go("next"));
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        go(e.shiftKey ? "prev" : "next");
      } else if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });
    prev.addEventListener("click", () => go("prev"));
    next.addEventListener("click", () => go("next"));
    shut.addEventListener("click", close);
    box.appendChild(bar);
    input.focus();
  };
}
