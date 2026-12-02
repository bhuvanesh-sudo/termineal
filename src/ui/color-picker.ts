// Choose a project's colour: preset swatches, any hex value, or clear.

export const SWATCHES = [
  "#f2777a", "#9be3b5", "#f2c879", "#8ab4f8", "#d6a2f2", "#7fd6e0",
  "#ff9a9c", "#b8f0c9", "#ffdf9e", "#aecbff", "#ffb68a", "#8fdcbc",
];

export function showColorPicker(anchor: HTMLElement, current: string | null, onPick: (c: string | null) => void, onClose?: () => void): void {
  const box = document.createElement("div");
  box.className = "color-picker";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Project colour");
  const grid = document.createElement("div");
  grid.className = "swatches";
  for (const c of SWATCHES) {
    const b = document.createElement("button");
    b.className = "swatch" + (c === current ? " on" : "");
    b.style.background = c;
    b.setAttribute("aria-label", c);
    b.title = c;
    b.addEventListener("click", () => done(c));
    grid.appendChild(b);
  }
  const row = document.createElement("div");
  row.className = "hex-row";
  const input = document.createElement("input");
  input.className = "hex";
  input.value = current ?? "";
  input.placeholder = "#ffb68a";
  input.setAttribute("aria-label", "Hex colour");
  const set = document.createElement("button");
  set.className = "btn primary";
  set.textContent = "Set";
  const clear = document.createElement("button");
  clear.className = "btn";
  clear.textContent = "Clear";
  row.append(input, set, clear);
  const err = document.createElement("div");
  err.className = "hex-error";
  box.append(grid, row, err);
  document.body.appendChild(box);

  const r = anchor.getBoundingClientRect();
  const m = box.getBoundingClientRect();
  box.style.left = `${Math.max(6, Math.min(r.left, window.innerWidth - m.width - 6))}px`;
  box.style.top = `${Math.min(r.bottom + 6, window.innerHeight - m.height - 6)}px`;
  (grid.querySelector(".swatch.on") as HTMLElement | null ?? grid.firstElementChild as HTMLElement).focus();

  const tryHex = () => {
    const v = input.value.trim().toLowerCase();
    const hex = v.startsWith("#") ? v : `#${v}`;
    if (/^#[0-9a-f]{6}$/.test(hex)) done(hex);
    else err.textContent = "Colours are hex values like #ffb68a.";
  };
  set.addEventListener("click", tryHex);
  clear.addEventListener("click", () => done(null));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Enter" && document.activeElement === input) {
      e.preventDefault();
      e.stopPropagation();
      tryHex();
    } else if (e.key.startsWith("Arrow") && (document.activeElement as HTMLElement)?.classList.contains("swatch")) {
      e.preventDefault();
      const all = [...grid.children] as HTMLElement[];
      const i = all.indexOf(document.activeElement as HTMLElement);
      const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" ? -6 : 6;
      all[(i + step + all.length) % all.length].focus();
    }
  };
  const onDown = (e: MouseEvent) => {
    if (!box.contains(e.target as Node)) close();
  };
  window.addEventListener("keydown", onKey, true);
  setTimeout(() => window.addEventListener("mousedown", onDown, true));

  function close() {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("mousedown", onDown, true);
    box.remove();
    onClose?.();
  }
  function done(c: string | null) {
    close();
    onPick(c);
  }
}

