// Settings: every control applies straight away and is saved.
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { App } from "../app";
import { backend, type Settings } from "../backend";
import { DEFAULT_FONT, FONT_CHOICES } from "../look/fonts";
import { toast } from "./toast";
import { acceleratorFrom, prettyAccelerator } from "../input/accelerator";
import { setGlobalHotkey } from "../input/global-hotkey";

const IMAGE_FILTER = [{ name: "Pictures", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }];

export function installSettings(app: App, refreshLook: () => Promise<void>): void {
  let el: HTMLElement | null = null;
  let customFontOpen = false;
  let stopRecording: (() => void) | null = null;

  const save = async (patch: Partial<Settings>, look = false) => {
    await app.updateSettings({ ...app.settings(), ...patch });
    if (look) await refreshLook();
  };

  function close() {
    stopRecording?.();
    el?.remove();
    el = null;
    window.removeEventListener("keydown", onKey, true);
    app.focusedView()?.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (stopRecording) return; // the hotkey recorder has the keyboard
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }

  function row(label: string, control: HTMLElement, note?: string): HTMLElement {
    const r = document.createElement("div");
    r.className = "set-row";
    const l = document.createElement("label");
    l.className = "set-label";
    l.textContent = label;
    const id = `set-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
    l.htmlFor = id;
    const target = control.matches("input, select") ? control : control.querySelector("input, select, button");
    if (target) target.id = id;
    r.append(l, control);
    if (note) {
      const n = document.createElement("div");
      n.className = "set-note";
      n.textContent = note;
      r.appendChild(n);
    }
    return r;
  }

  function toggle(value: boolean, onChange: (v: boolean) => void): HTMLElement {
    const i = document.createElement("input");
    i.type = "checkbox";
    i.className = "set-toggle";
    i.checked = value;
    i.addEventListener("change", () => onChange(i.checked));
    return i;
  }

  function select<T extends string>(value: T, options: [T, string][], onChange: (v: T) => void): HTMLElement {
    const s = document.createElement("select");
    s.className = "set-select";
    for (const [v, label] of options) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = label;
      o.selected = v === value;
      s.appendChild(o);
    }
    s.addEventListener("change", () => onChange(s.value as T));
    return s;
  }

  function slider(value: number, onInput: (v: number) => void, range: { min: number; max: number; unit: string } = { min: 0, max: 100, unit: "%" }): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "set-slider";
    const i = document.createElement("input");
    i.type = "range";
    i.min = String(range.min);
    i.max = String(range.max);
    i.value = String(Math.round(value));
    const out = document.createElement("span");
    out.textContent = `${i.value}${range.unit}`;
    let t: ReturnType<typeof setTimeout> | undefined;
    i.addEventListener("input", () => {
      out.textContent = `${i.value}${range.unit}`;
      clearTimeout(t);
      t = setTimeout(() => onInput(Number(i.value)), 120);
    });
    wrap.append(i, out);
    return wrap;
  }

  function buttons(text: string, items: [string, () => void][]): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "set-buttons";
    const span = document.createElement("span");
    span.className = "set-value";
    span.textContent = text;
    span.title = text;
    wrap.appendChild(span);
    for (const [label, fn] of items) {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = label;
      b.addEventListener("click", fn);
      wrap.appendChild(b);
    }
    return wrap;
  }

  function hotkeyControl(): HTMLElement {
    const acc = app.settings().globalHotkey;
    const items: [string, () => void][] = [["Record…", () => record()]];
    if (acc) items.push(["Clear", () => void apply("")]);
    const wrap = buttons(prettyAccelerator(acc), items);
    const value = wrap.querySelector<HTMLElement>(".set-value")!;

    async function apply(next: string) {
      if (await setGlobalHotkey(next)) await save({ globalHotkey: next });
      render();
    }
    function record() {
      stopRecording?.();
      value.textContent = "Press the keys… (Esc cancels)";
      value.classList.add("recording");
      const onDown = (e: KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
          stopRecording?.();
          render();
          return;
        }
        const next = acceleratorFrom(e);
        if (!next) {
          if (!/^(Control|Alt|Shift|Meta|OS)/.test(e.code)) value.textContent = "Add Ctrl, Alt, Shift or Win (or use an F-key)";
          return;
        }
        stopRecording?.();
        void apply(next);
      };
      window.addEventListener("keydown", onDown, true);
      stopRecording = () => {
        window.removeEventListener("keydown", onDown, true);
        stopRecording = null;
      };
    }
    return wrap;
  }

  function fileName(p: string | null): string {
    return p ? p.split(/[\\/]/).pop()! : "None (default gradient)";
  }

  async function chooseWallpaper() {
    const f = await openDialog({ title: "Pick a wallpaper", filters: IMAGE_FILTER });
    if (typeof f !== "string") return;
    try {
      const copy = await backend.wallpaperSet(f);
      await save({ wallpaper: copy }, true);
      render();
    } catch (e) {
      toast(String(e));
    }
  }

  async function chooseProjects() {
    const d = await openDialog({ directory: true, title: "Choose your projects folder" });
    if (typeof d === "string") {
      await save({ projectsRoot: d });
      render();
    }
  }

  function render() {
    if (!el) return;
    const s = app.settings();
    const body = el.querySelector<HTMLElement>(".set-body")!;
    body.replaceChildren();
    const section = (title: string) => {
      const h = document.createElement("h3");
      h.textContent = title;
      body.appendChild(h);
    };

    section("Look");
    body.append(
      row("Wallpaper", buttons(fileName(s.wallpaper), [["Choose…", () => void chooseWallpaper()], ["Clear", () => void save({ wallpaper: null }, true).then(render)]])),
      row("Panel transparency", slider((1 - s.panelOpacity) * 100, (v) => void save({ panelOpacity: 1 - v / 100 }, true)), "Text stays readable: the app never lets the glass get too clear for your wallpaper."),
      row("Wallpaper blur", slider(s.wallpaperBlur, (v) => void save({ wallpaperBlur: v }, true))),
      row("Light/dark from wallpaper", toggle(s.autoTheme, (v) => void save({ autoTheme: v }, true).then(render))),
    );
    if (!s.autoTheme) {
      body.append(row("Theme", select(s.manualTheme, [["dark", "Dark glass, light text"], ["light", "Light glass, dark text"]], (v) => void save({ manualTheme: v }, true))));
    }
    body.append(row("Accent from wallpaper", toggle(s.accentFromWallpaper, (v) => void save({ accentFromWallpaper: v }, true).then(render))));
    if (!s.accentFromWallpaper) {
      const c = document.createElement("input");
      c.type = "color";
      c.className = "set-color";
      c.value = s.manualAccent;
      c.addEventListener("change", () => void save({ manualAccent: c.value }, true));
      body.append(row("Accent colour", c));
    }

    section("Text");
    const custom = !FONT_CHOICES.includes(s.terminalFont);
    body.append(
      row(
        "Terminal font",
        select(custom ? "custom" : s.terminalFont, [...FONT_CHOICES.map((f): [string, string] => [f, f === DEFAULT_FONT ? `${f} (built in)` : f]), ["custom", "Custom…"]], (v) => {
          if (v === "custom") {
            customFontOpen = true;
            render();
            el?.querySelector<HTMLInputElement>("#set-custom-font")?.focus();
          } else {
            customFontOpen = false;
            void save({ terminalFont: v }).then(render);
          }
        }),
        "Cascadia fonts come with Windows Terminal. A font that isn't installed falls back to JetBrains Mono.",
      ),
    );
    if (custom || customFontOpen) {
      const f = document.createElement("input");
      f.className = "set-text";
      f.placeholder = "Font name, e.g. Fira Code";
      f.value = custom ? s.terminalFont : "";
      f.spellcheck = false;
      f.addEventListener("change", () => void save({ terminalFont: f.value.trim() || DEFAULT_FONT }));
      const r = row("Font name", f);
      f.id = "set-custom-font";
      r.querySelector("label")!.htmlFor = "set-custom-font";
      body.append(r);
    }
    body.append(
      row("Font size", slider(s.fontSize, (v) => void save({ fontSize: v }), { min: 10, max: 20, unit: " px" }), "Small windows use one size smaller."),
      row("Line spacing", select(s.lineSpacing, [["compact", "Compact"], ["normal", "Normal"], ["relaxed", "Relaxed"]], (v) => void save({ lineSpacing: v }))),
    );

    section("Shells");
    body.append(
      row("Default shell", select(s.defaultShell, [["powerShell", "PowerShell"], ["gitBash", "Git Bash"], ["cmd", "Command Prompt"]], (v) => void save({ defaultShell: v }))),
      row("PowerShell version", select(s.powershell, [["auto", "Auto (7 if installed)"], ["pwsh", "PowerShell 7"], ["windows", "Windows PowerShell"]], (v) => void save({ powershell: v })), "Applies to new terminals."),
    );
    const gb = document.createElement("input");
    gb.className = "set-text";
    gb.value = s.gitBashPath;
    gb.spellcheck = false;
    gb.addEventListener("change", () => void save({ gitBashPath: gb.value.trim() }));
    body.append(
      row("Git Bash path", gb),
      row("Venv auto-activation", toggle(s.venvAutoActivate, (v) => void save({ venvAutoActivate: v })), "Applies to new terminals."),
      row("Styled prompt", toggle(s.styledPrompt, (v) => void save({ styledPrompt: v })), "❯ project/folder in your accent colour. Off keeps each shell's own prompt. Applies to new terminals."),
    );

    section("Projects and windows");
    body.append(
      row("Projects folder", buttons(s.projectsRoot ?? "Not chosen", [["Choose…", () => void chooseProjects()]])),
      row("Restore last session", toggle(s.restoreSession, (v) => void save({ restoreSession: v }))),
      row("Input mode", select(s.inputMode, [["mouse", "Mouse (buttons shown)"], ["keys", "Keys only"]], (v) => void save({ inputMode: v }))),
      row("Show/hide hotkey", hotkeyControl(), "Works from any app. Off until you set one."),
    );
  }

  app.hooks.showSettings = () => {
    if (el) return;
    el = document.createElement("div");
    el.className = "overlay settings-overlay";
    el.innerHTML = `<div class="settings" role="dialog" aria-label="Settings"><div class="set-head"><h2>Settings</h2><button class="btn set-close">Close (Esc)</button></div><div class="set-body"></div></div>`;
    el.querySelector(".set-close")!.addEventListener("click", close);
    el.addEventListener("mousedown", (e) => {
      if (e.target === el) close();
    });
    document.body.appendChild(el);
    window.addEventListener("keydown", onKey, true);
    render();
    el.querySelector<HTMLElement>(".set-body button, .set-body input, .set-body select")?.focus();
  };
}

/** Two quick questions on the very first launch. Both can be skipped. */
export async function firstRun(app: App, refreshLook: () => Promise<void>): Promise<void> {
  if (app.settings().firstRunDone) return;
  const step = (title: string, text: string, choose: string) =>
    new Promise<boolean>((resolve) => {
      const back = document.createElement("div");
      back.className = "overlay first-run";
      back.innerHTML = `<div class="dialog" role="dialog"><h2></h2><p></p><div class="dialog-buttons"><button class="btn skip">Skip (Esc)</button><button class="btn primary go"></button></div></div>`;
      back.querySelector("h2")!.textContent = title;
      back.querySelector("p")!.textContent = text;
      back.querySelector(".go")!.textContent = `${choose} (Enter)`;
      document.body.appendChild(back);
      const go = back.querySelector<HTMLButtonElement>(".go")!;
      go.focus();
      const done = (v: boolean) => {
        window.removeEventListener("keydown", onKey, true);
        back.remove();
        resolve(v);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          done(false);
        } else if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          done(true);
        }
      };
      window.addEventListener("keydown", onKey, true);
      go.addEventListener("click", () => done(true));
      back.querySelector(".skip")!.addEventListener("click", () => done(false));
    });

  if (await step("Choose your projects folder", "The start screen lists every folder inside it.", "Choose folder")) {
    const d = await openDialog({ directory: true, title: "Choose your projects folder" });
    if (typeof d === "string") await app.updateSettings({ ...app.settings(), projectsRoot: d });
  }
  if (await step("Pick a wallpaper", "The app's colours follow it: bright pictures get dark glass, dark ones get light glass.", "Choose picture")) {
    const f = await openDialog({ title: "Pick a wallpaper", filters: IMAGE_FILTER });
    if (typeof f === "string") {
      try {
        const copy = await backend.wallpaperSet(f);
        await app.updateSettings({ ...app.settings(), wallpaper: copy });
      } catch (e) {
        toast(String(e));
      }
    }
  }
  await app.updateSettings({ ...app.settings(), firstRunDone: true });
  await refreshLook();
}
