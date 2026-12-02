use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// A program and its arguments, ready to start inside a PTY.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ShellLaunch {
    pub program: PathBuf,
    pub args: Vec<String>,
}

use crate::paths::DataPaths;
use crate::settings::{PsPreference, Settings};
use crate::shell_scripts::ShellScripts;
use std::path::Path;

#[derive(Debug, Clone, PartialEq)]
pub enum ShellError {
    GitBashMissing(PathBuf),
}

impl std::fmt::Display for ShellError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ShellError::GitBashMissing(p) => {
                write!(f, "Git Bash wasn't found at {}. Change the path in Settings.", p.display())
            }
        }
    }
}

impl std::error::Error for ShellError {}

/// The program and arguments for a shell, with the app's init script loaded.
pub fn resolve_shell(kind: ShellKind, s: &Settings, scripts: &ShellScripts, has_pwsh: bool) -> Result<ShellLaunch, ShellError> {
    let launch = |program: &str, args: Vec<String>| ShellLaunch { program: PathBuf::from(program), args };
    match kind {
        ShellKind::PowerShell => {
            let use_pwsh = has_pwsh && s.powershell != PsPreference::Windows;
            let script = scripts.ps1.display().to_string().replace('\'', "''");
            Ok(launch(
                if use_pwsh { "pwsh.exe" } else { "powershell.exe" },
                vec!["-NoLogo".into(), "-NoExit".into(), "-ExecutionPolicy".into(), "Bypass".into(), "-Command".into(), format!(". '{script}'")],
            ))
        }
        ShellKind::GitBash => {
            if !s.git_bash_path.is_file() {
                return Err(ShellError::GitBashMissing(s.git_bash_path.clone()));
            }
            let rc = scripts.sh.display().to_string().replace('\\', "/");
            Ok(ShellLaunch { program: s.git_bash_path.clone(), args: vec!["--rcfile".into(), rc, "-i".into()] })
        }
        ShellKind::Cmd => Ok(launch("cmd.exe", vec!["/K".into(), scripts.cmd.display().to_string()])),
    }
}

/// Environment variables every shell gets (ptx reads these too).
pub fn shell_env(paths: &DataPaths, projects_root: Option<&Path>, ptx_dir: &Path, venv_auto: bool, styled_prompt: bool) -> Vec<(String, String)> {
    let mut env = vec![
        ("PT_PROMPT".to_string(), if styled_prompt { "1" } else { "0" }.to_string()),
        ("PT_DATA_DIR".to_string(), paths.root.display().to_string()),
        ("PT_SHELL_DIR".to_string(), paths.shell_dir().display().to_string()),
        ("PT_VENV_AUTO".to_string(), if venv_auto { "1" } else { "0" }.to_string()),
    ];
    if let Some(root) = projects_root {
        env.push(("PT_PROJECTS_ROOT".to_string(), root.display().to_string()));
    }
    let mut dirs = vec![ptx_dir.to_path_buf()];
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    if let Ok(joined) = std::env::join_paths(dirs) {
        env.push(("PATH".to_string(), joined.to_string_lossy().into_owned()));
    }
    env
}

/// The three shells the app can open.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum ShellKind {
    #[default]
    PowerShell,
    GitBash,
    Cmd,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::DataPaths;
    use crate::settings::{PsPreference, Settings};
    use crate::shell_scripts::ShellScripts;
    use std::fs;

    fn tmp() -> PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptcore-shells-{n}"));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn scripts_in(dir: &std::path::Path) -> ShellScripts {
        ShellScripts { ps1: dir.join("init.ps1"), sh: dir.join("init.sh"), cmd: dir.join("init.cmd") }
    }

    #[test]
    fn powershell_prefers_pwsh() {
        let s = Settings::default();
        let sc = scripts_in(&tmp());
        assert_eq!(resolve_shell(ShellKind::PowerShell, &s, &sc, true).unwrap().program, PathBuf::from("pwsh.exe"));
        assert_eq!(resolve_shell(ShellKind::PowerShell, &s, &sc, false).unwrap().program, PathBuf::from("powershell.exe"));
        let w = Settings { powershell: PsPreference::Windows, ..Settings::default() };
        assert_eq!(resolve_shell(ShellKind::PowerShell, &w, &sc, true).unwrap().program, PathBuf::from("powershell.exe"));
    }

    #[test]
    fn resolve_shell_keeps_spaces() {
        let dir = tmp().join("Bhavya S").join("shell");
        let sc = scripts_in(&dir);
        let ps = resolve_shell(ShellKind::PowerShell, &Settings::default(), &sc, false).unwrap();
        assert_eq!(ps.args, ["-NoLogo", "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", &format!(". '{}'", sc.ps1.display())]);

        let bash_exe = tmp().join("bash.exe");
        fs::write(&bash_exe, "").unwrap();
        let s = Settings { git_bash_path: bash_exe.clone(), ..Settings::default() };
        let gb = resolve_shell(ShellKind::GitBash, &s, &sc, false).unwrap();
        assert_eq!(gb.program, bash_exe);
        assert_eq!(gb.args[0], "--rcfile");
        assert!(gb.args[1].contains("Bhavya S/shell/init.sh") && !gb.args[1].contains('\\'));
        assert_eq!(gb.args[2], "-i");

        let cmd = resolve_shell(ShellKind::Cmd, &s, &sc, false).unwrap();
        assert_eq!(cmd.program, PathBuf::from("cmd.exe"));
        assert_eq!(cmd.args, ["/K".to_string(), sc.cmd.display().to_string()]);
    }

    #[test]
    fn single_quote_in_path_is_doubled_for_powershell() {
        let dir = tmp().join("O'Neil");
        let sc = scripts_in(&dir);
        let ps = resolve_shell(ShellKind::PowerShell, &Settings::default(), &sc, false).unwrap();
        assert!(ps.args[5].contains("O''Neil"));
    }

    #[test]
    fn git_bash_missing_is_reported() {
        let s = Settings { git_bash_path: tmp().join("nope.exe"), ..Settings::default() };
        let e = resolve_shell(ShellKind::GitBash, &s, &scripts_in(&tmp()), false).unwrap_err();
        assert!(matches!(e, ShellError::GitBashMissing(_)));
        assert!(e.to_string().starts_with("Git Bash wasn't found at "));
        assert!(e.to_string().ends_with(". Change the path in Settings."));
    }

    #[test]
    fn shell_env_puts_ptx_first_on_path() {
        let paths = DataPaths { root: PathBuf::from("/data") };
        let ptx = PathBuf::from("/opt/pt");
        let env = shell_env(&paths, Some(std::path::Path::new("/projects")), &ptx, true, true);
        let get = |k: &str| env.iter().find(|(a, _)| a == k).map(|(_, v)| v.clone()).unwrap();
        assert_eq!(get("PT_DATA_DIR"), "/data");
        assert_eq!(get("PT_PROJECTS_ROOT"), "/projects");
        assert_eq!(get("PT_SHELL_DIR"), paths.root.join("shell").display().to_string());
        assert_eq!(get("PT_VENV_AUTO"), "1");
        assert_eq!(get("PT_PROMPT"), "1");
        let first = std::env::split_paths(&get("PATH")).next().unwrap();
        assert_eq!(first, ptx);
        let off = shell_env(&paths, None, &ptx, false, false);
        assert!(off.iter().any(|(k, v)| k == "PT_VENV_AUTO" && v == "0"));
        assert!(off.iter().any(|(k, v)| k == "PT_PROMPT" && v == "0"));
        assert!(!off.iter().any(|(k, _)| k == "PT_PROJECTS_ROOT"));
    }
}

/// Picks the program to start from `where <name>` / `which <name>` output.
/// On Windows `where code` also lists an extension-less bash script; the
/// `.exe` or `.cmd` is the one that can be started directly (Rust escapes
/// arguments for `.cmd` files safely, unlike going through `cmd /C`).
pub fn pick_launcher(where_output: &str) -> Option<PathBuf> {
    let lines: Vec<&str> = where_output.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let by_ext = |ext: &str| lines.iter().find(|l| l.to_ascii_lowercase().ends_with(ext)).map(|l| PathBuf::from(*l));
    by_ext(".exe").or_else(|| by_ext(".cmd")).or_else(|| lines.first().map(|l| PathBuf::from(*l)))
}

#[cfg(test)]
mod launcher_tests {
    use super::*;

    #[test]
    fn picks_the_cmd_launcher_from_where_output() {
        let out = "C:\\Users\\B S\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code\r\nC:\\Users\\B S\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd\r\n";
        assert_eq!(
            pick_launcher(out),
            Some(PathBuf::from("C:\\Users\\B S\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd"))
        );
    }

    #[test]
    fn prefers_exe_and_handles_nothing_found() {
        assert_eq!(pick_launcher("C:\\x\\code.exe\r\nC:\\y\\code.cmd\r\n"), Some(PathBuf::from("C:\\x\\code.exe")));
        assert_eq!(pick_launcher(""), None);
        assert_eq!(pick_launcher("/usr/bin/code\n"), Some(PathBuf::from("/usr/bin/code")));
    }
}
