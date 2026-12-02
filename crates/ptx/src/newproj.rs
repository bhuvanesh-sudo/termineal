//! `ptx newproj <name> py|js`

use crate::runner::Runner;
use std::fs;
use std::path::{Path, PathBuf};

pub const PY_GITIGNORE: &str = "__pycache__/\n*.pyc\n.venv/\nvenv/\n.env\ndist/\nbuild/\n*.egg-info/\n";
pub const NODE_GITIGNORE: &str = "node_modules/\ndist/\n.env\nnpm-debug.log*\n";

fn fill_project(dir: &Path, kind: &str, gitignore: &str, r: &mut dyn Runner) -> Result<(), String> {
    fs::write(dir.join(".gitignore"), gitignore).map_err(|e| format!("Couldn't write .gitignore: {e}."))?;
    let ok = |res: std::io::Result<i32>, what: &str| match res {
        Ok(0) => Ok(()),
        Ok(_) => Err(format!("{what} failed.")),
        Err(_) => Err(format!("{what} failed: the program wasn't found.")),
    };
    ok(r.run("git", &["init"], dir), "git init")?;
    match kind {
        "py" => ok(r.run("python", &["-m", "venv", ".venv"], dir), "python -m venv .venv"),
        _ => ok(r.run_line("npm init -y", dir), "npm init -y"),
    }
}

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
    if let Err(e) = fill_project(&dir, kind, gitignore, r) {
        // The folder didn't exist before this run, so removing it only
        // undoes what this run made, and a retry starts clean.
        return Err(match fs::remove_dir_all(&dir) {
            Ok(()) => format!("{e} Nothing was left behind."),
            Err(re) => format!("{e} The half-made folder {} couldn't be removed ({re}); delete it before trying again.", dir.display()),
        });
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
    fn a_failed_step_removes_the_half_made_folder() {
        let root = tmp();
        let mut r = FakeRunner::default();
        r.fail("python");
        let e = newproj(&root, "chat-v2", "py", &mut r).unwrap_err();
        assert!(e.starts_with("python -m venv .venv failed."), "{e}");
        assert!(e.contains("Nothing was left behind"), "{e}");
        assert!(!root.join("chat-v2").exists(), "half-made folder left behind");
        // ...so trying again works instead of saying "already exists".
        let mut r2 = FakeRunner::default();
        assert!(newproj(&root, "chat-v2", "py", &mut r2).is_ok());
    }

    #[test]
    fn missing_git_also_cleans_up() {
        let root = tmp();
        let mut r = FakeRunner::default();
        r.not_installed("git");
        assert!(newproj(&root, "site", "js", &mut r).unwrap_err().starts_with("git init failed: the program wasn't found."));
        assert!(!root.join("site").exists());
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
