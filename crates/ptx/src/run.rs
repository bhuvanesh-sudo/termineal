//! `ptx run` and `ptx run --set "<command>"`

use std::path::{Path, PathBuf};

fn norm(p: &Path) -> String {
    let s = p.display().to_string().replace('\\', "/").to_ascii_lowercase();
    s.trim_end_matches('/').to_string()
}

/// For a folder inside the projects root, the byte range of the project's
/// folder name in `cwd`'s display string.
fn project_segment(cwd: &Path, root: Option<&Path>) -> Option<(String, usize, usize)> {
    let root = norm(root?);
    let raw = cwd.display().to_string();
    let c = raw.replace('\\', "/").to_ascii_lowercase();
    let start = root.len() + 1;
    if root.is_empty() || !c.starts_with(&format!("{root}/")) || c.len() <= start {
        return None;
    }
    let end = c[start..].find('/').map(|i| start + i).unwrap_or(c.len());
    Some((raw, start, end))
}

/// Key for state.json: the project folder name (lowercase) when inside the
/// projects root, else the whole path (lowercase).
pub fn project_key(cwd: &Path, root: Option<&Path>) -> String {
    match project_segment(cwd, root) {
        Some((raw, s, e)) => raw[s..e].to_ascii_lowercase(),
        None => cwd.display().to_string().to_ascii_lowercase(),
    }
}

/// The project's top folder: `<root>/<project>` when inside the root, else `cwd`.
pub fn project_dir(cwd: &Path, root: Option<&Path>) -> PathBuf {
    match (project_segment(cwd, root), root) {
        (Some((raw, s, e)), Some(r)) => r.join(&raw[s..e]),
        _ => cwd.to_path_buf(),
    }
}

/// The command `run` uses for a project folder.
pub fn resolve_run(dir: &Path, override_cmd: Option<&str>) -> Result<String, String> {
    if let Some(c) = override_cmd.filter(|c| !c.trim().is_empty()) {
        return Ok(c.to_string());
    }
    if let Ok(text) = std::fs::read_to_string(dir.join("package.json")) {
        let scripts = serde_json::from_str::<serde_json::Value>(&text).ok().and_then(|v| v.get("scripts").cloned());
        if let Some(s) = scripts {
            if s.get("dev").is_some() {
                return Ok("npm run dev".into());
            }
            if s.get("start").is_some() {
                return Ok("npm start".into());
            }
        }
    } else if dir.join("main.py").is_file()
        || dir.join("requirements.txt").is_file()
        || dir.join("pyproject.toml").is_file()
    {
        return Ok("python main.py".into());
    }
    Err("No run command for this project. Set one with: run --set \"<command>\"".into())
}

/// Runs the project's command through the system shell, keeping its quoting.
pub fn start(project: &Path, cmd: &str, r: &mut dyn crate::runner::Runner) -> Result<i32, String> {
    r.run_line(cmd, project).map_err(|e| format!("Couldn't run `{cmd}`: {e}"))
}

/// Turns `run --set` arguments back into one command line. A single
/// argument (the whole command in quotes) is used as typed; with several,
/// any argument containing spaces is put back in quotes.
pub fn joined_command(args: &[String]) -> String {
    if args.len() == 1 {
        return args[0].trim().to_string();
    }
    args.iter()
        .map(|a| if a.contains(char::is_whitespace) { format!("\"{a}\"") } else { a.clone() })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;

    fn tmp() -> std::path::PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptx-run-{n}"));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn resolve_run_rules() {
        let js = tmp();
        fs::write(js.join("package.json"), r#"{"scripts":{"dev":"vite","start":"node ."}}"#).unwrap();
        assert_eq!(resolve_run(&js, None).unwrap(), "npm run dev");
        let start = tmp();
        fs::write(start.join("package.json"), r#"{"scripts":{"start":"node ."}}"#).unwrap();
        assert_eq!(resolve_run(&start, None).unwrap(), "npm start");
        let py = tmp();
        fs::write(py.join("main.py"), "").unwrap();
        assert_eq!(resolve_run(&py, None).unwrap(), "python main.py");
        assert_eq!(resolve_run(&py, Some("python app.py --debug")).unwrap(), "python app.py --debug");
        assert_eq!(
            resolve_run(&tmp(), None).unwrap_err(),
            "No run command for this project. Set one with: run --set \"<command>\""
        );
    }

    #[test]
    fn project_key_uses_first_component() {
        assert_eq!(project_key(Path::new(r"C:\P\Chat-App\backend"), Some(Path::new(r"C:\P"))), "chat-app");
        assert_eq!(project_key(Path::new("/p/Chat-App/backend"), Some(Path::new("/p"))), "chat-app");
        assert_eq!(project_key(Path::new(r"c:\p\Site"), Some(Path::new(r"C:\P\"))), "site");
        assert_eq!(project_key(Path::new(r"D:\Other\Thing"), Some(Path::new(r"C:\P"))), r"d:\other\thing");
        assert_eq!(project_key(Path::new(r"D:\Other"), None), r"d:\other");
    }

    #[test]
    fn project_dir_is_root_child() {
        assert_eq!(project_dir(Path::new("/p/chat/backend/src"), Some(Path::new("/p"))), Path::new("/p/chat"));
        assert_eq!(project_dir(Path::new("/elsewhere/x"), Some(Path::new("/p"))), Path::new("/elsewhere/x"));
    }
}

#[cfg(test)]
mod start_tests {
    use super::*;
    use crate::runner::FakeRunner;

    #[test]
    fn command_runs_untouched_through_the_shell() {
        let mut r = FakeRunner::default();
        assert_eq!(start(Path::new("."), "python \"my app.py\"", &mut r).unwrap(), 0);
        assert_eq!(r.calls, [vec!["<shell>", "python \"my app.py\""]]);
    }

    #[test]
    fn set_command_keeps_spaced_args_quoted() {
        let args: Vec<String> = ["python", "my app.py", "--port", "8000"].iter().map(|s| s.to_string()).collect();
        assert_eq!(joined_command(&args), "python \"my app.py\" --port 8000");
        assert_eq!(joined_command(&["npm run dev".to_string()]), "npm run dev");
    }
}
