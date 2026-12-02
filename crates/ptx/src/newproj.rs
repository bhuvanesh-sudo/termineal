//! `ptx newproj <name> py|js`

use crate::runner::Runner;
use std::fs;
use std::path::{Path, PathBuf};

pub const PY_GITIGNORE: &str = "__pycache__/\n*.pyc\n.venv/\nvenv/\n.env\ndist/\nbuild/\n*.egg-info/\n";
pub const NODE_GITIGNORE: &str = "node_modules/\ndist/\n.env\nnpm-debug.log*\n";

/// Creates `<root>/<name>` with git, a .gitignore and a venv (py) or package.json (js).
pub fn newproj(root: &Path, name: &str, kind: &str, r: &mut dyn Runner) -> Result<PathBuf, String> {
    let name = name.trim();
    if name.is_empty() || name == "." || name == ".." || name.chars().any(|c| "<>:\"/\\|?*".contains(c)) {
        return Err("Project names can't contain < > : \" / \\ | ? *".into());
    }
    let gitignore = match kind {
        "py" => PY_GITIGNORE,
        "js" => NODE_GITIGNORE,
        _ => return Err("Kind must be py or js.".into()),
    };
    let dir = root.join(name);
    if dir.exists() {
        return Err(format!("A project named {name} already exists."));
    }
    fs::create_dir_all(&dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    fs::write(dir.join(".gitignore"), gitignore).map_err(|e| e.to_string())?;

    let ok = |res: std::io::Result<i32>, what: &str| match res {
        Ok(0) => Ok(()),
        Ok(_) => Err(format!("{what} failed.")),
        Err(_) => Err(format!("{what} failed: the program wasn't found.")),
    };
    ok(r.run("git", &["init"], &dir), "git init")?;
    match kind {
        "py" => ok(r.run("python", &["-m", "venv", ".venv"], &dir), "python -m venv .venv")?,
        _ => ok(r.run_line("npm init -y", &dir), "npm init -y")?,
    }
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::FakeRunner;
    use std::fs;

    fn tmp() -> std::path::PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptx-np-{n}"));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn newproj_py_creates_and_opens_tab() {
        let root = tmp();
        let mut r = FakeRunner::default();
        let p = newproj(&root, "chat-v2", "py", &mut r).unwrap();
        assert_eq!(p, root.join("chat-v2"));
        assert_eq!(r.calls, [vec!["git", "init"], vec!["python", "-m", "venv", ".venv"]]);
        assert!(fs::read_to_string(p.join(".gitignore")).unwrap().contains(".venv/"));
    }

    #[test]
    fn newproj_js_runs_npm_init() {
        let root = tmp();
        let mut r = FakeRunner::default();
        let p = newproj(&root, "site", "js", &mut r).unwrap();
        // npm is npm.cmd on Windows, which Command::new("npm") never finds; the shell does.
        assert_eq!(r.calls, [vec!["git", "init"], vec!["<shell>", "npm init -y"]]);
        assert!(fs::read_to_string(p.join(".gitignore")).unwrap().contains("node_modules/"));
    }

    #[test]
    fn newproj_rejects_existing_and_bad_names() {
        let root = tmp();
        fs::create_dir(root.join("taken")).unwrap();
        let mut r = FakeRunner::default();
        assert_eq!(newproj(&root, "taken", "py", &mut r).unwrap_err(), "A project named taken already exists.");
        assert_eq!(newproj(&root, "a:b", "py", &mut r).unwrap_err(), "Project names can't contain < > : \" / \\ | ? *");
        assert_eq!(newproj(&root, "ok", "rust", &mut r).unwrap_err(), "Kind must be py or js.");
        assert!(r.calls.is_empty());
    }
}
