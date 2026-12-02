//! `ptx newrepo [--private]`

use crate::runner::Runner;
use std::path::Path;

fn v(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|s| s.to_string()).collect()
}

/// Works out the commands that create the GitHub repo. Runs only checks.
pub fn newrepo_plan(cwd: &Path, private: bool, r: &mut dyn Runner) -> Result<Vec<Vec<String>>, String> {
    match r.output("gh", &["--version"], cwd) {
        Ok((0, _)) => {}
        _ => return Err("GitHub CLI (gh) isn't installed. Install it with: winget install GitHub.cli".into()),
    }
    match r.output("gh", &["auth", "status"], cwd) {
        Ok((0, _)) => {}
        _ => return Err("You're not logged in to GitHub CLI. Run: gh auth login".into()),
    }
    let name = cwd
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or("Run newrepo inside a project folder.")?;

    let mut plan = Vec::new();
    let has_git = cwd.join(".git").exists();
    if has_git {
        if let Ok((0, url)) = r.output("git", &["remote", "get-url", "origin"], cwd) {
            return Err(format!("This folder already has an origin remote: {}", url.trim()));
        }
    } else {
        plan.push(v(&["git", "init"]));
    }
    let has_commits = has_git && matches!(r.output("git", &["rev-parse", "HEAD"], cwd), Ok((0, _)));
    if !has_commits {
        plan.push(v(&["git", "add", "-A"]));
        plan.push(v(&["git", "commit", "-m", "Initial commit"]));
    }
    let visibility = if private { "--private" } else { "--public" };
    plan.push(v(&["gh", "repo", "create", &name, "--source", ".", "--remote", "origin", "--push", visibility]));
    Ok(plan)
}

/// How a planned command is shown to the owner.
pub fn show(cmd: &[String]) -> String {
    cmd.iter()
        .map(|a| if a.contains(' ') { format!("\"{a}\"") } else { a.clone() })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Runs the plan in order, stopping at the first failure.
pub fn run_plan(cwd: &Path, plan: &[Vec<String>], r: &mut dyn Runner) -> Result<(), String> {
    for cmd in plan {
        let args: Vec<&str> = cmd[1..].iter().map(String::as_str).collect();
        match r.run(&cmd[0], &args, cwd) {
            Ok(0) => {}
            _ => return Err(format!("Stopped: `{}` failed.", show(cmd))),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::FakeRunner;
    use std::fs;

    fn tmp(name: &str) -> std::path::PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptx-nr-{n}")).join(name);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn newrepo_plan_fresh_folder_private() {
        let d = tmp("chat-app");
        let mut r = FakeRunner::default();
        let plan = newrepo_plan(&d, true, &mut r).unwrap();
        assert_eq!(
            plan,
            [
                vec!["git", "init"],
                vec!["git", "add", "-A"],
                vec!["git", "commit", "-m", "Initial commit"],
                vec!["gh", "repo", "create", "chat-app", "--source", ".", "--remote", "origin", "--push", "--private"],
            ]
        );
    }

    #[test]
    fn newrepo_plan_existing_repo_with_commits_is_public_by_default() {
        let d = tmp("site");
        fs::create_dir(d.join(".git")).unwrap();
        let mut r = FakeRunner::default();
        r.reply("git remote get-url origin", 2, "");
        let plan = newrepo_plan(&d, false, &mut r).unwrap();
        assert_eq!(plan, [vec!["gh", "repo", "create", "site", "--source", ".", "--remote", "origin", "--push", "--public"]]);
    }

    #[test]
    fn newrepo_refuses_existing_origin() {
        let d = tmp("site");
        fs::create_dir(d.join(".git")).unwrap();
        let mut r = FakeRunner::default();
        r.reply("git remote get-url origin", 0, "https://github.com/me/site.git\n");
        assert_eq!(
            newrepo_plan(&d, false, &mut r).unwrap_err(),
            "This folder already has an origin remote: https://github.com/me/site.git"
        );
    }

    #[test]
    fn newrepo_reports_missing_gh_and_login() {
        let d = tmp("x");
        let mut r = FakeRunner::default();
        r.not_installed("gh");
        assert_eq!(newrepo_plan(&d, false, &mut r).unwrap_err(), "GitHub CLI (gh) isn't installed. Install it with: winget install GitHub.cli");
        let mut r2 = FakeRunner::default();
        r2.reply("gh auth status", 1, "");
        assert_eq!(newrepo_plan(&d, false, &mut r2).unwrap_err(), "You're not logged in to GitHub CLI. Run: gh auth login");
    }
}
