# termineal

A personal terminal for Windows, built around a projects folder. Pick a project and you're in a shell inside it: PowerShell by default, with Git Bash and Command Prompt a keystroke away. 

Built with [Tauri 2](https://tauri.app), Rust and [xterm.js](https://xtermjs.org).

![Two PowerShell panes side by side in one tab: a Python backend on the left, a Vite frontend on the right](screenshots/hero.png)

<sub>Screenshots show sample terminal output.</sub>

## What it does

- **Opens straight into your projects.** The start screen lists every folder in your projects folder, last opened first. Press `1`–`9` or type a few letters to open one. A pinned **Projects folder** entry opens a terminal in the folder itself (handy for `newproj` or cloning). Right-click a project (or `Shift+F10`) to pin it to the top or hide it from the list; hidden projects still turn up when you search.
- **Three shells, one window.** PowerShell is the default; Git Bash and CMD open when you ask for them. Run several copies of the same shell, e.g. a backend and a frontend.
- **Tabs and splits.** One tab bar shared by all projects. Split a tab side by side or top and bottom, then drag the gap between panes to resize (double-click it, or `Ctrl+Alt+=`, to even them out). In a small window the panes stack. A tab in the background shows a pulsing dot while it prints and a solid dot once its command has finished.
- **Keys only, or mouse.** Press `F1` to switch. In keys-only mode the buttons disappear and everything has a shortcut. In mouse mode you get home, tabs with ×, a **+** menu for new shells, a VS Code button and settings.
- **Shortcut commands** for the long ones: `venv`, `save "msg"`, `newrepo`, `killport 3000` and more. They work the same in all three shells.
- **Venvs activate themselves** when you open a Python project or `cd` into a folder that has one.
- **Your own look.** Your wallpaper, blur from 0 to 100%, glass transparency, light or dark picked from the wallpaper's brightness, and an accent colour taken from the picture. Text never drops below 4.5:1 contrast, whatever the wallpaper.
- **A prompt that says where you are.** `❯ leg-rag/backend (main)` in your accent colour, with the git branch when there is one, the same in PowerShell and Git Bash (CMD shows the folder). Switch it off to keep each shell's own prompt.
- **Handy terminal extras.** `Ctrl+click` opens links, `Ctrl+F` searches the output, `Ctrl+=` / `Ctrl+-` / `Ctrl+0` or `Ctrl+wheel` zooms, and dropping files on a terminal types their paths, quoted for that shell.
- **An optional show/hide hotkey** that works from any app. It's off until you pick one in Settings.
- **Your font.** JetBrains Mono built in, Cascadia Code, Cascadia Mono, Consolas, or any font you have installed, at the size and line spacing you like.
- **A colour per project**, chosen by you, shown on the start screen and on its tabs.
- **Picks up where you left off.** Tabs, splits, folders and shells come back after a restart (nothing is re-run).

## A closer look

| | |
|---|---|
| ![Start screen listing projects with coloured dots, last opened first](screenshots/start-screen.png) | ![Ctrl+P search over the terminal, filtering projects and shortcuts](screenshots/palette.png) |
| **Start screen.** Your projects, last opened first. `1`–`9` jumps in, `Tab` picks a shell, `Alt+V` opens VS Code. | **Ctrl+P.** One search for projects, new shells, shortcut commands and settings. |
| ![Mouse mode with the + menu open: shells, Split this one, and shortcut commands](screenshots/mouse-mode.png) | ![The same split over a dark wallpaper, with light glass and dark text](screenshots/light-glass.png) |
| **Mouse mode.** Real buttons, and a + menu for new shells and your shortcut commands. | **The theme follows the wallpaper.** A dark picture gets light glass; a bright one gets dark glass. |
| ![A small 720×450 window with a compact bottom bar](screenshots/small-window.png) | ![Settings panel: wallpaper, transparency, blur, accent and font options](screenshots/settings.png) |
| **Made for small windows.** The bar shrinks, labels shorten, extra tabs fold into a `+N` pill. | **Settings** apply live: wallpaper, transparency, blur, theme, font, prompt, shells, projects folder, session restore. |

## Keys

Every key goes to termineal first; anything that isn't an app shortcut goes to the shell, so line editing, history (`↑`, `Ctrl+R`) and `Tab` completion work as usual.

| Key | Does |
|---|---|
| `Ctrl+P` | Search projects, shells, shortcuts |
| `Alt+H` | Start screen |
| `Ctrl+1`–`9` | Jump to tab |
| `Ctrl+T` | New terminal |
| `Ctrl+Shift+D` / `Ctrl+Shift+E` | Split right / down |
| `Alt+←↑↓→` | Move between panes |
| `Ctrl+Shift+W` | Close pane |
| `F2` | Rename tab |
| `Ctrl+F` | Find in the output (`Enter` / `Shift+Enter` for next / previous) |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Bigger / smaller / normal text (also `Ctrl+wheel`) |
| `Ctrl+Alt+=` | Make all splits in the tab equal |
| `Alt+V` | Open in VS Code |
| `Ctrl+,` | Settings |
| `F1` | Keys-only / mouse mode |
| `Ctrl+V`, `Shift+Insert`, right-click | Paste (multi-line pastes ask first) |
| `Ctrl+C` | Copy if text is selected, otherwise interrupt |

`Ctrl+W` and `Home` are deliberately left to the shell. All of these can be changed in `keybindings.json`.

## Shortcut commands

Type them in any of the three shells, or pick them from `Ctrl+P` or the mouse-mode **+** menu.

| Command | Does |
|---|---|
| `newproj <name> py\|js` | New project in the projects folder: git, `.gitignore`, venv or `npm init`, opened in a new tab |
| `newrepo [--private]` | Create a GitHub repo for this folder and push (needs the GitHub CLI, `gh`) |
| `venv` | Create and activate `.venv`, install `requirements.txt` |
| `req` | Save installed packages to `requirements.txt` |
| `save "msg"` | `git add -A`, commit, push |
| `sync` | Pull with rebase, then push |
| `br <name>` | Create a branch and switch to it |
| `undo` | Undo the last commit, keep the changes |
| `killport <port>` | End whatever is listening on a port |
| `here` | Open this folder in File Explorer |
| `run` | Run the project the usual way (`run --set "cmd"` to change it) |

`newrepo`, `save`, `sync`, `undo` and `killport` show exactly what they'll run and wait for `Enter`. Add or change commands in `shortcuts.json`.

## Your files

Everything termineal remembers lives in `%APPDATA%\dev.termineal.app`, never in your projects:

| File | What's in it |
|---|---|
| `settings.json` | Everything on the settings screen |
| `shortcuts.json` | Shortcut commands (edit freely; mistakes are skipped with a warning) |
| `keybindings.json` | App keys |
| `state.json` | Last-opened times, project colours, pinned and hidden projects, `run` overrides |
| `session.json` | Open tabs, for restoring |

## Building it

You need Windows 10 or 11, plus:

- [Rust](https://rustup.rs) (MSVC toolchain): `winget install Rustlang.Rustup`
- Microsoft C++ Build Tools with the **Desktop development with C++** workload
- Node.js 22 or newer

Then, in this folder:

```powershell
npm install
npm run tauri dev      # run it
cargo test --workspace # Rust tests
npx vitest run         # front-end tests
npm run release        # build the installer (target\release\bundle\nsis\)
```

Use `npm run release` rather than `tauri build`: it builds the `ptx` helper first and bundles it with the app.

**Without installing anything:** on GitHub, open **Actions → Release → Run workflow** (or push a tag like `v0.1.1`). It runs the tests, builds the installer on a Windows machine and attaches it to a draft release for you to publish.

## How it's put together

```
crates/ptcore   shared logic: settings, projects, shells, shortcut rendering
crates/ptx      helper the shells call for shortcuts (confirm, newproj, newrepo, run, killport…)
src-tauri       the app: terminals via ConPTY with batched output, file watcher, commands
src             the interface (TypeScript + xterm.js): tabs, splits, palette, look
```
