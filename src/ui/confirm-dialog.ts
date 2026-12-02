// A small yes/no dialog. Enter confirms, Esc cancels.

export function confirmDialog(message: string, yes = "Paste", no = "Cancel"): Promise<boolean> {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "overlay";
    const box = document.createElement("div");
    box.className = "dialog";
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-label", message);
    const p = document.createElement("p");
    p.textContent = message;
    const row = document.createElement("div");
    row.className = "dialog-buttons";
    const cancel = document.createElement("button");
    cancel.className = "btn";
    cancel.textContent = `${no} (Esc)`;
    const ok = document.createElement("button");
    ok.className = "btn primary";
    ok.textContent = `${yes} (Enter)`;
    row.append(cancel, ok);
    box.append(p, row);
    back.appendChild(box);
    document.body.appendChild(back);
    ok.focus();

    const done = (v: boolean) => {
      window.removeEventListener("keydown", onKey, true);
      back.remove();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        done(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    ok.addEventListener("click", () => done(true));
    cancel.addEventListener("click", () => done(false));
  });
}
