//! Thin Tauri commands. Logic lives in `pty` and `ptcore`.

use crate::pty::{PtyEvent, PtyManager};
use ptcore::shells::ShellLaunch;
use serde::Serialize;
use std::path::PathBuf;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, State};

#[derive(Clone, Serialize)]
pub struct PtyExit {
    pub id: String,
    pub code: i32,
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn pty_spawn(
    app: AppHandle,
    mgr: State<'_, PtyManager>,
    id: String,
    launch: ShellLaunch,
    cwd: PathBuf,
    cols: u16,
    rows: u16,
    on_data: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    let exit_id = id.clone();
    mgr.spawn(&id, launch, cwd, vec![], cols, rows, Box::new(move |ev| match ev {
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
