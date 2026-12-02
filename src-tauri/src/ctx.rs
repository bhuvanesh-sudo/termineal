//! App-wide state: where the data folder is, current settings, shell scripts.

use ptcore::paths::DataPaths;
use ptcore::settings::{load_settings, PsPreference, Settings};
use ptcore::shell_scripts::{write_shell_scripts, ShellScripts};
use ptcore::shortcuts::load_shortcuts;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct AppCtx {
    pub paths: DataPaths,
    pub settings: Mutex<Settings>,
    pub scripts: Mutex<ShellScripts>,
    pub has_pwsh: bool,
    pub ptx_dir: PathBuf,
    /// Messages for the owner, shown as toasts by the front end.
    pub warnings: Mutex<Vec<String>>,
}

impl AppCtx {
    pub fn load(default_data_dir: PathBuf) -> std::io::Result<AppCtx> {
        let paths = DataPaths::from_env_or(default_data_dir);
        std::fs::create_dir_all(&paths.root)?;
        let mut warnings = Vec::new();

        let settings = load_settings(&paths.settings());
        warnings.extend(settings.warning);
        let has_pwsh = detect_pwsh();
        if settings.value.powershell == PsPreference::Pwsh && !has_pwsh {
            warnings.push("PowerShell 7 isn't installed, so Windows PowerShell is being used instead.".into());
        }

        let shortcuts = load_shortcuts(&paths.shortcuts());
        warnings.extend(shortcuts.warning);
        let scripts = write_shell_scripts(&paths.shell_dir(), &shortcuts.value)?;

        let ptx_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .unwrap_or_default();

        Ok(AppCtx {
            paths,
            settings: Mutex::new(settings.value),
            scripts: Mutex::new(scripts),
            has_pwsh,
            ptx_dir,
            warnings: Mutex::new(warnings),
        })
    }

    /// Re-reads shortcuts.json and rewrites the shell scripts. Returns any warning.
    pub fn reload_shortcuts(&self) -> Result<Option<String>, String> {
        let shortcuts = load_shortcuts(&self.paths.shortcuts());
        let scripts = write_shell_scripts(&self.paths.shell_dir(), &shortcuts.value).map_err(|e| e.to_string())?;
        *self.scripts.lock().unwrap() = scripts;
        Ok(shortcuts.warning)
    }
}

/// Runs a helper program without flashing a console window.
pub fn quiet_command(program: impl AsRef<std::ffi::OsStr>) -> std::process::Command {
    #[allow(unused_mut)]
    let mut c = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        c.creation_flags(CREATE_NO_WINDOW);
    }
    c
}

fn detect_pwsh() -> bool {
    if !cfg!(windows) {
        return false;
    }
    quiet_command("where").arg("pwsh").output().map(|o| o.status.success()).unwrap_or(false)
}
