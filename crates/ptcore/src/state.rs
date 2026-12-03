//! Things the app remembers (state.json): recents, project colours, run commands.

use crate::jsonfile::{load_json_or_default, save_json_atomic, Loaded};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::io;
use std::path::Path;

/// Keys are lowercase project folder names.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppState {
    /// Last opened, in milliseconds since 1970.
    pub recents: HashMap<String, i64>,
    /// Project colours, as lowercase "#rrggbb".
    pub colors: HashMap<String, String>,
    pub run_overrides: HashMap<String, String>,
    /// Shown first on the start screen.
    pub pinned: BTreeSet<String>,
    /// Left out of the start screen list (still found by searching).
    pub hidden: BTreeSet<String>,
}

impl AppState {
    pub fn touch_recent(&mut self, name: &str, now_ms: i64) {
        self.recents.insert(name.to_lowercase(), now_ms);
    }

    pub fn set_pinned(&mut self, name: &str, on: bool) {
        let key = name.to_lowercase();
        if on {
            self.pinned.insert(key);
        } else {
            self.pinned.remove(&key);
        }
    }

    pub fn set_hidden(&mut self, name: &str, on: bool) {
        let key = name.to_lowercase();
        if on {
            self.hidden.insert(key);
        } else {
            self.hidden.remove(&key);
        }
    }

    pub fn set_color(&mut self, name: &str, color: Option<&str>) -> Result<(), String> {
        let key = name.to_lowercase();
        match color {
            None => {
                self.colors.remove(&key);
                Ok(())
            }
            Some(c) => {
                let ok = c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit());
                if !ok {
                    return Err("Colours are hex values like #ffb68a.".into());
                }
                self.colors.insert(key, c.to_lowercase());
                Ok(())
            }
        }
    }
}

pub fn load_state(path: &Path) -> Loaded<AppState> {
    load_json_or_default(path)
}

pub fn save_state(path: &Path, s: &AppState) -> io::Result<()> {
    save_json_atomic(path, s)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_round_trips_and_defaults() {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let p = std::env::temp_dir().join(format!("ptcore-state-{n}")).join("state.json");
        assert_eq!(load_state(&p).value, AppState::default());
        let mut s = AppState::default();
        s.run_overrides.insert("chat-app".into(), "npm run serve".into());
        save_state(&p, &s).unwrap();
        assert_eq!(load_state(&p).value, s);
    }
}
