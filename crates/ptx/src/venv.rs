//! `ptx venv-create`, `ptx venv-install`, `ptx req`.

use crate::runner::Runner;
use std::path::Path;

fn active(virtual_env: Option<&str>) -> bool {
    virtual_env.is_some_and(|v| !v.trim().is_empty())
}

/// Creates `.venv` unless `.venv` or `venv` already exists.
pub fn venv_create(cwd: &Path, r: &mut dyn Runner) -> Result<(), String> {
    if cwd.join(".venv").is_dir() || cwd.join("venv").is_dir() {
        return Ok(());
    }
    match r.run("python", &["-m", "venv", ".venv"], cwd) {
        Ok(0) => Ok(()),
        Ok(_) => Err("Creating the venv failed (python -m venv .venv).".into()),
        Err(_) => Err("Python wasn't found. Install it, or check it's on PATH.".into()),
    }
}

/// Installs requirements.txt into the active venv, if the file exists.
pub fn venv_install(cwd: &Path, virtual_env: Option<&str>, r: &mut dyn Runner) -> Result<(), String> {
    if !cwd.join("requirements.txt").is_file() {
        return Ok(());
    }
    if !active(virtual_env) {
        return Err("The venv isn't active, so requirements.txt wasn't installed.".into());
    }
    match r.run("python", &["-m", "pip", "install", "-r", "requirements.txt"], cwd) {
        Ok(0) => Ok(()),
        _ => Err("Installing requirements.txt failed.".into()),
    }
}

/// Writes `pip freeze` of the active venv to requirements.txt.
pub fn req(cwd: &Path, virtual_env: Option<&str>, r: &mut dyn Runner) -> Result<(), String> {
    if !active(virtual_env) {
        return Err("Activate a venv first (run: venv)".into());
    }
    match r.output("python", &["-m", "pip", "freeze"], cwd) {
        Ok((0, out)) => std::fs::write(cwd.join("requirements.txt"), out).map_err(|e| e.to_string()),
        _ => Err("pip freeze failed.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::FakeRunner;
    use std::fs;

    fn tmp() -> std::path::PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptx-venv-{n}"));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn venv_create_only_when_missing() {
        let d = tmp();
        let mut r = FakeRunner::default();
        venv_create(&d, &mut r).unwrap();
        assert_eq!(r.calls, [vec!["python", "-m", "venv", ".venv"]]);

        let d2 = tmp();
        fs::create_dir(d2.join("venv")).unwrap();
        let mut r2 = FakeRunner::default();
        venv_create(&d2, &mut r2).unwrap();
        assert!(r2.calls.is_empty());
    }

    #[test]
    fn venv_create_reports_python_failure() {
        let mut r = FakeRunner::default();
        r.fail("python");
        assert_eq!(venv_create(&tmp(), &mut r).unwrap_err(), "Creating the venv failed (python -m venv .venv).");
    }

    #[test]
    fn venv_install_needs_requirements() {
        let d = tmp();
        let mut r = FakeRunner::default();
        venv_install(&d, Some("x"), &mut r).unwrap();
        assert!(r.calls.is_empty());
        fs::write(d.join("requirements.txt"), "requests\n").unwrap();
        venv_install(&d, Some("x"), &mut r).unwrap();
        assert_eq!(r.calls, [vec!["python", "-m", "pip", "install", "-r", "requirements.txt"]]);
    }

    #[test]
    fn req_requires_active_venv() {
        let mut r = FakeRunner::default();
        assert_eq!(req(&tmp(), None, &mut r).unwrap_err(), "Activate a venv first (run: venv)");
        assert_eq!(req(&tmp(), Some(""), &mut r).unwrap_err(), "Activate a venv first (run: venv)");
    }

    #[test]
    fn req_writes_freeze_output() {
        let d = tmp();
        let mut r = FakeRunner::default();
        r.reply("python -m pip freeze", 0, "requests==2.32.0\n");
        req(&d, Some("C:/p/.venv"), &mut r).unwrap();
        assert_eq!(fs::read_to_string(d.join("requirements.txt")).unwrap(), "requests==2.32.0\n");
    }
}
