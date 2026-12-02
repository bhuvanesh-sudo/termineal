// A small pop-up menu that opens above (or below) an anchor. Keyboard: arrows, Enter, Esc.

export interface MenuItem {
  label: string;
  hint?: string;
  icon?: string;
  divider?: boolean;
  /** A small section label, not clickable. */
  heading?: boolean;
  /** Tooltip. */
  title?: string;
  action?: () => void;
}

let current: (() => void) | null = null;

export function closeMenu(): void {
  current?.();
}

export function isMenuOpen(): boolean {
  return current !== null;
}

export function showMenu(anchor: HTMLElement, items: MenuItem[], opts: { title?: string; onClose?: () => void } = {}): void {
  closeMenu();
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.setAttribute("role", "menu");
  if (opts.title) {
    const t = document.createElement("div");
    t.className = "menu-title";
    t.textContent = opts.title;
    menu.appendChild(t);
  }
  const buttons: HTMLButtonElement[] = [];
  for (const item of items) {
    if (item.divider) {
      const d = document.createElement("div");
      d.className = "menu-divider";
      menu.appendChild(d);
      continue;
    }
    if (item.heading) {
      const h = document.createElement("div");
      h.className = "menu-title";
      h.textContent = item.label;
      menu.appendChild(h);
      continue;
    }
    const b = document.createElement("button");
    b.className = "menu-item";
    b.setAttribute("role", "menuitem");
    b.innerHTML = `${item.icon ?? ""}<span class="menu-label"></span>${item.hint ? '<span class="menu-hint"></span>' : ""}`;
    b.querySelector(".menu-label")!.textContent = item.label;
    if (item.hint) b.querySelector(".menu-hint")!.textContent = item.hint;
    if (item.title) b.title = item.title;
    b.addEventListener("click", () => {
      close();
      item.action?.();
    });
    menu.appendChild(b);
    buttons.push(b);
  }
  document.body.appendChild(menu);

  const r = anchor.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  const left = Math.max(6, Math.min(r.left, window.innerWidth - m.width - 6));
  const above = r.top - m.height - 6;
  menu.style.left = `${left}px`;
  menu.style.top = `${above >= 6 ? above : r.bottom + 6}px`;

  let index = 0;
  const focusAt = (i: number) => {
    index = (i + buttons.length) % buttons.length;
    buttons[index]?.focus();
  };
  focusAt(0);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusAt(index + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusAt(index - 1);
    }
  };
  const onDown = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) close();
  };
  window.addEventListener("keydown", onKey, true);
  setTimeout(() => window.addEventListener("mousedown", onDown, true));

  function close() {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("mousedown", onDown, true);
    menu.remove();
    current = null;
    opts.onClose?.();
  }
  current = close;
}
