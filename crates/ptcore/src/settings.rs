//! The owner's settings (settings.json).

use crate::jsonfile::{load_json_or_default, save_json_atomic, Loaded};
use crate::shells::ShellKind;
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum Theme {
    #[default]
    Dark,
    Light,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum PsPreference {
    #[default]
    Auto,
    Pwsh,
    Windows,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum InputMode {
    #[default]
    Mouse,
    Keys,
}

/// Space between terminal lines.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LineSpacing {
    Compact,
    #[default]
    Normal,
    Relaxed,
}

pub const DEFAULT_TERMINAL_FONT: &str = "JetBrains Mono";

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub projects_root: Option<PathBuf>,
    pub wallpaper: Option<PathBuf>,
    pub panel_opacity: f32,
    pub wallpaper_blur: u8,
    pub auto_theme: bool,
    pub manual_theme: Theme,
    pub accent_from_wallpaper: bool,
    pub manual_accent: String,
    pub default_shell: ShellKind,
    pub git_bash_path: PathBuf,
    pub powershell: PsPreference,
    pub restore_session: bool,
    pub venv_auto_activate: bool,
    pub input_mode: InputMode,
    pub first_run_done: bool,
    /// Any font installed on the PC; JetBrains Mono is built in.
    pub terminal_font: String,
    /// 10–20 px; small windows use one size smaller.
    pub font_size: u8,
    pub line_spacing: LineSpacing,
    /// The accent-coloured `❯ project/folder` prompt in every shell.
    pub styled_prompt: bool,
    /// Shows/hides the window from anywhere, e.g. "Ctrl+Backquote". Empty = off.
    pub global_hotkey: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            projects_root: None,
            wallpaper: None,
            panel_opacity: 0.45,
            wallpaper_blur: 0,
            auto_theme: true,
            manual_theme: Theme::Dark,
            accent_from_wallpaper: true,
            manual_accent: "#ffb68a".into(),
            default_shell: ShellKind::PowerShell,
            git_bash_path: PathBuf::from(r"C:\Program Files\Git\bin\bash.exe"),
            powershell: PsPreference::Auto,
            restore_session: true,
            venv_auto_activate: true,
            input_mode: InputMode::Mouse,
            first_run_done: false,
            terminal_font: DEFAULT_TERMINAL_FONT.into(),
            font_size: 13,
            line_spacing: LineSpacing::Normal,
            styled_prompt: true,
            global_hotkey: String::new(),
        }
    }
}

impl Settings {
    fn normalized(mut self) -> Settings {
        self.wallpaper_blur = self.wallpaper_blur.min(100);
        self.panel_opacity = if self.panel_opacity.is_finite() { self.panel_opacity.clamp(0.0, 1.0) } else { 0.45 };
        self.font_size = self.font_size.clamp(10, 20);
        let font = self.terminal_font.trim();
        self.terminal_font = if font.is_empty() { DEFAULT_TERMINAL_FONT.into() } else { font.to_string() };
        self.global_hotkey = self.global_hotkey.trim().to_string();
        self
    }
}

/// Loads settings field by field: a field with a wrong type or value falls
/// back to its default (and is named in the warning) while every other
/// field is kept. A file that isn't a JSON object at all is handled by
/// `load_json_or_default` (defaults + `.bak`).
pub fn load_settings(path: &Path) -> Loaded<Settings> {
    let raw: Loaded<serde_json::Value> = load_json_or_default(path);
    let obj = match raw.value {
        serde_json::Value::Object(o) => o,
        serde_json::Value::Null if raw.warning.is_none() => return Loaded { value: Settings::default(), warning: None },
        _ => {
            let l: Loaded<Settings> = load_json_or_default(path);
            return Loaded { value: l.value.normalized(), warning: l.warning.or(raw.warning) };
        }
    };
    let mut good = match serde_json::to_value(Settings::default()) {
        Ok(serde_json::Value::Object(o)) => o,
        _ => unreachable!("Settings always serializes to an object"),
    };
    let mut bad = Vec::new();
    for (key, val) in obj {
        if !good.contains_key(&key) {
            continue; // unknown keys are ignored, as before
        }
        let mut trial = good.clone();
        trial.insert(key.clone(), val);
        if serde_json::from_value::<Settings>(serde_json::Value::Object(trial.clone())).is_ok() {
            good = trial;
        } else {
            bad.push(key);
        }
    }
    let value = serde_json::from_value::<Settings>(serde_json::Value::Object(good)).unwrap_or_default().normalized();
    let warning = if bad.is_empty() {
        None
    } else {
        Some(format!("Some settings had values the app couldn't use, so their defaults are used instead: {}", bad.join(", ")))
    };
    Loaded { value, warning }
}

pub fn save_settings(path: &Path, s: &Settings) -> io::Result<()> {
    save_json_atomic(path, s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shells::ShellKind;
    use std::fs;
    use std::path::PathBuf;

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("ptcore-settings-{}-{}", std::process::id(), rand_suffix()));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn rand_suffix() -> u128 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    }

    #[test]
    fn missing_file_gives_defaults() {
        let s = load_settings(&tmp().join("settings.json"));
        assert!(s.warning.is_none());
        assert_eq!(s.value.panel_opacity, 0.45);
        assert_eq!(s.value.wallpaper_blur, 0);
        assert!(s.value.restore_session && s.value.venv_auto_activate && s.value.auto_theme);
        assert_eq!(s.value.default_shell, ShellKind::PowerShell);
        assert_eq!(s.value.git_bash_path, PathBuf::from(r"C:\Program Files\Git\bin\bash.exe"));
        assert_eq!(s.value.input_mode, InputMode::Mouse);
        assert_eq!(s.value.manual_accent, "#ffb68a");
    }

    #[test]
    fn corrupt_file_gives_defaults_and_backs_up() {
        let p = tmp().join("settings.json");
        fs::write(&p, "{not json").unwrap();
        let s = load_settings(&p);
        assert_eq!(s.value, Settings::default());
        assert!(s.warning.unwrap().contains("settings.json.bak"));
        assert_eq!(fs::read_to_string(p.with_extension("json.bak")).unwrap(), "{not json");
    }

    #[test]
    fn partial_file_keeps_known_fields() {
        let p = tmp().join("settings.json");
        fs::write(&p, r#"{"panelOpacity":0.8}"#).unwrap();
        let s = load_settings(&p).value;
        assert_eq!(s.panel_opacity, 0.8);
        assert_eq!(Settings { panel_opacity: 0.45, ..s }, Settings::default());
    }

    #[test]
    fn one_bad_field_keeps_the_good_ones() {
        let p = tmp().join("settings.json");
        fs::write(&p, r#"{"projectsRoot":"C:\\P","defaultShell":"bash","firstRunDone":true,"panelOpacity":"0.5"}"#).unwrap();
        let s = load_settings(&p);
        assert_eq!(s.value.projects_root, Some(PathBuf::from(r"C:\P")));
        assert!(s.value.first_run_done);
        assert_eq!(s.value.default_shell, ShellKind::PowerShell);
        assert_eq!(s.value.panel_opacity, 0.45);
        let w = s.warning.expect("a warning naming the bad fields");
        assert!(w.contains("defaultShell") && w.contains("panelOpacity"), "{w}");
        assert!(!w.contains("projectsRoot"), "{w}");
    }

    #[test]
    fn font_and_prompt_settings_have_defaults_and_limits() {
        let d = Settings::default();
        assert_eq!(d.terminal_font, "JetBrains Mono");
        assert_eq!(d.font_size, 13);
        assert_eq!(d.line_spacing, LineSpacing::Normal);
        assert!(d.styled_prompt);
        let p = tmp().join("settings.json");
        fs::write(&p, r#"{"fontSize":40,"terminalFont":"   ","lineSpacing":"relaxed"}"#).unwrap();
        let s = load_settings(&p).value;
        assert_eq!(s.font_size, 20);
        assert_eq!(s.terminal_font, "JetBrains Mono");
        assert_eq!(s.line_spacing, LineSpacing::Relaxed);
        fs::write(&p, r#"{"fontSize":4,"terminalFont":"Cascadia Code"}"#).unwrap();
        let s = load_settings(&p).value;
        assert_eq!(s.font_size, 10);
        assert_eq!(s.terminal_font, "Cascadia Code");
    }

    #[test]
    fn global_hotkey_is_unbound_by_default() {
        assert_eq!(Settings::default().global_hotkey, "");
        let p = tmp().join("settings.json");
        fs::write(&p, r#"{"globalHotkey":"  Ctrl+Alt+Backquote "}"#).unwrap();
        assert_eq!(load_settings(&p).value.global_hotkey, "Ctrl+Alt+Backquote");
    }

    #[test]
    fn blur_is_clamped() {
        let p = tmp().join("settings.json");
        fs::write(&p, r#"{"wallpaperBlur":250,"panelOpacity":3.0}"#).unwrap();
        let s = load_settings(&p).value;
        assert_eq!(s.wallpaper_blur, 100);
        assert_eq!(s.panel_opacity, 1.0);
    }

    #[test]
    fn save_then_load_round_trips() {
        let p = tmp().join("sub").join("settings.json");
        let mut s = Settings::default();
        s.projects_root = Some(PathBuf::from(r"C:\Projects"));
        s.default_shell = ShellKind::GitBash;
        s.input_mode = InputMode::Keys;
        save_settings(&p, &s).unwrap();
        assert_eq!(load_settings(&p).value, s);
    }

    #[test]
    fn data_paths_layout() {
        let d = crate::paths::DataPaths { root: PathBuf::from("/data") };
        assert_eq!(d.settings(), PathBuf::from("/data/settings.json"));
        assert_eq!(d.shortcuts(), PathBuf::from("/data/shortcuts.json"));
        assert_eq!(d.shell_dir(), PathBuf::from("/data/shell"));
    }
}
