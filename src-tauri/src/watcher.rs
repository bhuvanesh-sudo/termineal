//! Watches the projects folder (new/removed projects) and the data folder
//! (edits to shortcuts.json), and tells the front end.

use crate::ctx::AppCtx;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const DEBOUNCE: Duration = Duration::from_millis(300);

#[derive(Default)]
pub struct WatchState(pub Mutex<Option<RecommendedWatcher>>);

#[derive(Clone, Serialize)]
pub struct ShortcutsChanged {
    pub warning: Option<String>,
}

#[derive(Clone, Copy, Default)]
struct Pending {
    projects: bool,
    shortcuts: bool,
}

fn classify(ev: &Event, data_dir: &Path, p: &mut Pending) {
    for path in &ev.paths {
        if path.parent() == Some(data_dir) {
            if path.file_name().is_some_and(|n| n == "shortcuts.json") {
                p.shortcuts = true;
            }
        } else {
            p.projects = true;
        }
    }
}

/// (Re)starts watching. Call again whenever the projects folder changes.
pub fn restart(app: &AppHandle, projects_root: Option<PathBuf>) {
    let ctx = app.state::<AppCtx>();
    let data_dir = ctx.paths.root.clone();
    let (tx, rx) = mpsc::channel::<Event>();
    let watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(ev) = res {
            let _ = tx.send(ev);
        }
    });
    let Ok(mut watcher) = watcher else { return };
    let _ = watcher.watch(&data_dir, RecursiveMode::NonRecursive);
    if let Some(root) = &projects_root {
        let _ = watcher.watch(root, RecursiveMode::NonRecursive);
    }

    let app2 = app.clone();
    std::thread::spawn(move || {
        // Ends when the watcher (and so the sender) is dropped.
        while let Ok(first) = rx.recv() {
            let mut pending = Pending::default();
            classify(&first, &data_dir, &mut pending);
            while let Ok(ev) = rx.recv_timeout(DEBOUNCE) {
                classify(&ev, &data_dir, &mut pending);
            }
            if pending.shortcuts {
                let warning = app2.state::<AppCtx>().reload_shortcuts().unwrap_or_else(Some);
                let _ = app2.emit("shortcuts-changed", ShortcutsChanged { warning });
            }
            if pending.projects {
                let _ = app2.emit("projects-changed", ());
            }
        }
    });

    *app.state::<WatchState>().0.lock().unwrap() = Some(watcher);
}
