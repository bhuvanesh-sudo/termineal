// Short messages in the corner. Click to dismiss.

let stack: HTMLElement | null = null;

export function toast(message: string, ms = 7000): void {
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "toasts";
    document.body.appendChild(stack);
  }
  const t = document.createElement("div");
  t.className = "toast";
  t.setAttribute("role", "status");
  t.textContent = message;
  t.addEventListener("click", () => t.remove());
  stack.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
