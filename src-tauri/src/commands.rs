//! Thin Tauri commands. Logic lives in `pty` and `ptcore`.

use crate::ctx::AppCtx;
use crate::pty::{PtyEvent, PtyManager};
use ptcore::jsonfile::Loaded;
use ptcore::projects::{scan_projects, Project};
use ptcore::settings::{save_settings, Settings};
use ptcore::shells::{resolve_shell, shell_env, ShellKind};
use ptcore::shortcuts::{load_shortcuts, Shortcut};
use ptcore::state::{load_state, save_state};
use serde::Serialize;
use std::path::PathBuf;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, State};

#[derive(Clone, Serialize)]
pub struct PtyExit {
    pub id: String,
    pub code: i32,
}

#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn pty_spawn(
    app: AppHandle,
    mgr: State<'_, PtyManager>,
    ctx: State<'_, AppCtx>,
    id: String,
    shell: ShellKind,
    cwd: PathBuf,
    cols: u16,
    rows: u16,
    on_data: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    let (launch, env) = {
        let settings = ctx.settings.lock().unwrap();
        let scripts = ctx.scripts.lock().unwrap();
        let launch = resolve_shell(shell, &settings, &scripts, ctx.has_pwsh).map_err(|e| e.to_string())?;
        let env = shell_env(&ctx.paths, settings.projects_root.as_deref(), &ctx.ptx_dir, settings.venv_auto_activate, settings.styled_prompt);
        (launch, env)
    };
    let exit_id = id.clone();
    mgr.spawn(&id, launch, cwd, env, cols, rows, Box::new(move |ev| match ev {
        PtyEvent::Data(bytes) => {
            let _ = on_data.send(InvokeResponseBody::Raw(bytes));
        }
        PtyEvent::Exit(code) => {
            let _ = app.emit("pty-exit", PtyExit { id: exit_id.clone(), code });
        }
    }))
}

#[tauri::command]
pub fn pty_write(mgr: State<'_, PtyManager>, id: String, data: String) -> Result<(), String> {
    mgr.write(&id, data.as_bytes())
}

#[tauri::command]
pub fn pty_resize(mgr: State<'_, PtyManager>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    mgr.resize(&id, cols, rows)
}

#[tauri::command]
pub fn pty_kill(mgr: State<'_, PtyManager>, id: String) -> Result<(), String> {
    mgr.kill(&id)
}

#[tauri::command(async)]
pub fn shortcuts_reload(ctx: State<'_, AppCtx>) -> Result<Option<String>, String> {
    ctx.reload_shortcuts()
}

/// Startup messages for the owner (bad config files, missing PowerShell 7).
#[tauri::command]
pub fn app_warnings(ctx: State<'_, AppCtx>) -> Vec<String> {
    std::mem::take(&mut *ctx.warnings.lock().unwrap())
}

#[tauri::command(async)]
pub fn projects_list(ctx: State<'_, AppCtx>) -> Result<Vec<Project>, String> {
    let root = ctx.settings.lock().unwrap().projects_root.clone();
    let Some(root) = root else { return Ok(vec![]) };
    let state = load_state(&ctx.paths.state()).value;
    scan_projects(&root, &state).map_err(|e| e.to_string())
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn projects_touch(ctx: State<'_, AppCtx>, name: String) -> Result<(), String> {
    let mut state = load_state(&ctx.paths.state()).value;
    state.touch_recent(&name, now_ms());
    save_state(&ctx.paths.state(), &state).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn project_color_set(ctx: State<'_, AppCtx>, name: String, color: Option<String>) -> Result<(), String> {
    let mut state = load_state(&ctx.paths.state()).value;
    state.set_color(&name, color.as_deref())?;
    save_state(&ctx.paths.state(), &state).map_err(|e| e.to_string())
}

/// Pins a project to the top of the start screen, or unpins it.
#[tauri::command]
pub fn project_pin(ctx: State<'_, AppCtx>, name: String, on: bool) -> Result<(), String> {
    let mut state = load_state(&ctx.paths.state()).value;
    state.set_pinned(&name, on);
    save_state(&ctx.paths.state(), &state).map_err(|e| e.to_string())
}

/// Hides a project from the start screen list (it can still be searched), or shows it again.
#[tauri::command]
pub fn project_hide(ctx: State<'_, AppCtx>, name: String, on: bool) -> Result<(), String> {
    let mut state = load_state(&ctx.paths.state()).value;
    state.set_hidden(&name, on);
    save_state(&ctx.paths.state(), &state).map_err(|e| e.to_string())
}

/// Current settings. Load problems are reported once through `app_warnings`.
#[tauri::command]
pub fn settings_get(ctx: State<'_, AppCtx>) -> Loaded<Settings> {
    Loaded { value: ctx.settings.lock().unwrap().clone(), warning: None }
}

#[tauri::command(async)]
pub fn settings_set(app: AppHandle, ctx: State<'_, AppCtx>, value: Settings) -> Result<(), String> {
    save_settings(&ctx.paths.settings(), &value).map_err(|e| e.to_string())?;
    let root_changed = {
        let mut current = ctx.settings.lock().unwrap();
        let changed = current.projects_root != value.projects_root;
        *current = value.clone();
        changed
    };
    if root_changed {
        crate::watcher::restart(&app, value.projects_root);
        let _ = app.emit("projects-changed", ());
    }
    Ok(())
}

const EDITABLE_CONFIG: &[&str] = &["keybindings.json"];

fn config_path(ctx: &AppCtx, name: &str) -> Result<PathBuf, String> {
    if !EDITABLE_CONFIG.contains(&name) {
        return Err(format!("{name} isn't a config file the app manages."));
    }
    Ok(ctx.paths.root.join(name))
}

#[tauri::command]
pub fn config_read(ctx: State<'_, AppCtx>, name: String) -> Result<Option<String>, String> {
    Ok(std::fs::read_to_string(config_path(&ctx, &name)?).ok())
}

#[tauri::command]
pub fn config_write_if_missing(ctx: State<'_, AppCtx>, name: String, contents: String) -> Result<(), String> {
    let p = config_path(&ctx, &name)?;
    if !p.exists() {
        std::fs::write(&p, contents).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn open_vscode(path: String) -> Result<(), String> {
    let out = crate::ctx::quiet_command(if cfg!(windows) { "where" } else { "which" })
        .arg("code")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();
    let launcher = ptcore::shells::pick_launcher(&out)
        .ok_or("VS Code's 'code' command isn't on PATH. Reinstall VS Code with 'Add to PATH' ticked.")?;
    // Started directly (not through `cmd /C`), so a folder like `R&D` is
    // passed as one safely escaped argument.
    crate::ctx::quiet_command(launcher).arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn shortcuts_list(ctx: State<'_, AppCtx>) -> Vec<Shortcut> {
    load_shortcuts(&ctx.paths.shortcuts()).value
}

/// Copies the chosen picture into the data folder (so it survives the
/// original being moved) and returns the copy's path.
#[tauri::command(async)]
pub fn wallpaper_set(ctx: State<'_, AppCtx>, source: String) -> Result<String, String> {
    let src = PathBuf::from(&source);
    let ext = src
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .filter(|e| ["png", "jpg", "jpeg", "webp", "gif", "bmp"].contains(&e.as_str()))
        .ok_or("Pick a PNG, JPG, WebP, GIF or BMP picture.")?;
    let dest = ctx.paths.root.join(format!("wallpaper-{}.{ext}", now_ms()));
    std::fs::copy(&src, &dest).map_err(|e| format!("Couldn't copy the picture: {e}"))?;
    // Remove older copies.
    if let Ok(entries) = std::fs::read_dir(&ctx.paths.root) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with("wallpaper-") && e.path() != dest {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    Ok(dest.display().to_string())
}

/// The wallpaper's bytes (only files inside the data folder).
#[tauri::command(async)]
pub fn wallpaper_read(ctx: State<'_, AppCtx>, path: String) -> Result<tauri::ipc::Response, String> {
    let p = PathBuf::from(&path);
    if p.parent() != Some(ctx.paths.root.as_path()) {
        return Err("Wallpapers are read from the app's data folder only.".into());
    }
    std::fs::read(&p).map(tauri::ipc::Response::new).map_err(|e| format!("Couldn't read the wallpaper: {e}"))
}

/// The saved session (open tabs), if any.
#[tauri::command(async)]
pub fn session_get(ctx: State<'_, AppCtx>) -> Option<String> {
    std::fs::read_to_string(ctx.paths.session()).ok()
}

/// Saves the open tabs. The text must be JSON.
#[tauri::command(async)]
pub fn session_set(ctx: State<'_, AppCtx>, json: String) -> Result<(), String> {
    let v: serde_json::Value = serde_json::from_str(&json).map_err(|e| format!("Session isn't valid JSON: {e}"))?;
    ptcore::jsonfile::save_json_atomic(&ctx.paths.session(), &v).map_err(|e| format!("Couldn't save the session: {e}"))
}

/// Which of these folders exist (checked in one call before a restore).
#[tauri::command(async)]
pub fn path_exists(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|p| std::path::Path::new(p).is_dir()).collect()
}
