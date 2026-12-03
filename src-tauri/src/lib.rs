pub mod batcher;
pub mod commands;
pub mod ctx;
pub mod pty;
pub mod watcher;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(pty::PtyManager::new())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let ctx = ctx::AppCtx::load(data_dir)?;
            let root = ctx.settings.lock().unwrap().projects_root.clone();
            app.manage(ctx);
            app.manage(watcher::WatchState::default());
            watcher::restart(app.handle(), root);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::pty_spawn,
            commands::pty_write,
            commands::pty_resize,
            commands::pty_kill,
            commands::shortcuts_reload,
            commands::app_warnings,
            commands::projects_list,
            commands::projects_touch,
            commands::project_color_set,
            commands::project_pin,
            commands::project_hide,
            commands::settings_get,
            commands::settings_set,
            commands::config_read,
            commands::config_write_if_missing,
            commands::open_vscode,
            commands::shortcuts_list,
            commands::wallpaper_set,
            commands::wallpaper_read,
            commands::session_get,
            commands::session_set,
            commands::path_exists,
        ])
        .run(tauri::generate_context!())
        .expect("error while running termineal");
}
