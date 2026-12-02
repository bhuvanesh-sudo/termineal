//! Where every file in the app data folder lives.

use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq)]
pub struct DataPaths {
    pub root: PathBuf,
}

impl DataPaths {
    /// Uses `PT_DATA_DIR` when set (shells and ptx get it), else `default_root`.
    pub fn from_env_or(default_root: PathBuf) -> DataPaths {
        match std::env::var_os("PT_DATA_DIR") {
            Some(d) if !d.is_empty() => DataPaths { root: PathBuf::from(d) },
            _ => DataPaths { root: default_root },
        }
    }
    pub fn settings(&self) -> PathBuf {
        self.root.join("settings.json")
    }
    pub fn state(&self) -> PathBuf {
        self.root.join("state.json")
    }
    pub fn session(&self) -> PathBuf {
        self.root.join("session.json")
    }
    pub fn shortcuts(&self) -> PathBuf {
        self.root.join("shortcuts.json")
    }
    pub fn keybindings(&self) -> PathBuf {
        self.root.join("keybindings.json")
    }
    pub fn shell_dir(&self) -> PathBuf {
        self.root.join("shell")
    }
}
