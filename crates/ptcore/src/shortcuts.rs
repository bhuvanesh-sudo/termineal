//! Shortcut commands: defined once in shortcuts.json, rendered for each shell.
//!
//! Step syntax:
//! - `{param}` is the argument at that param's position,
//! - `{*}` is all arguments,
//! - the step `@activate-venv` activates the folder's venv in the current shell.

use crate::jsonfile::{save_json_atomic, Loaded};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shortcut {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub params: Vec<String>,
    #[serde(default)]
    pub confirm: bool,
    pub steps: Vec<String>,
}

fn sc(name: &str, description: &str, params: &[&str], confirm: bool, steps: &[&str]) -> Shortcut {
    Shortcut {
        name: name.into(),
        description: description.into(),
        params: params.iter().map(|s| s.to_string()).collect(),
        confirm,
        steps: steps.iter().map(|s| s.to_string()).collect(),
    }
}

pub fn default_shortcuts() -> Vec<Shortcut> {
    vec![
        sc("newproj", "New project in the projects folder (py or js)", &["name", "kind"], false, &["ptx newproj {name} {kind}"]),
        sc("newrepo", "Create a GitHub repo for this folder and push (--private optional)", &[], false, &["ptx newrepo {*}"]),
        sc("venv", "Create and activate .venv, install requirements.txt", &[], false, &["ptx venv-create", "@activate-venv", "ptx venv-install"]),
        sc("req", "Save installed packages to requirements.txt", &[], false, &["ptx req"]),
        sc("save", "Add all, commit with a message, push", &["msg"], true, &["git add -A", "git commit -m {msg}", "git push"]),
        sc("sync", "Pull with rebase, then push", &[], true, &["git pull --rebase", "git push"]),
        sc("br", "Create a branch and switch to it", &["name"], false, &["git switch -c {name}"]),
        sc("undo", "Undo the last commit, keep the changes", &[], true, &["git reset --soft HEAD~1"]),
        sc("killport", "End whatever is listening on a port", &["port"], false, &["ptx killport {port}"]),
        sc("here", "Open this folder in File Explorer", &[], false, &["explorer ."]),
        sc("run", "Run the project the usual way (run --set \"cmd\" to change it)", &[], false, &["ptx run {*}"]),
    ]
}

const ACTIVATE: &str = "@activate-venv";

#[derive(Clone, Copy)]
enum Shell {
    Ps,
    Bash,
    Doskey,
}

/// Replaces `{param}` / `{*}` with each shell's argument syntax.
fn substitute(step: &str, params: &[String], shell: Shell) -> String {
    let literal = |t: &str| match shell {
        Shell::Doskey => t.replace('$', "$$"),
        _ => t.to_string(),
    };
    let mut out = String::new();
    let mut rest = step;
    while let Some(open) = rest.find('{') {
        let Some(close_rel) = rest[open..].find('}') else { break };
        let close = open + close_rel;
        let key = &rest[open + 1..close];
        let replacement = if key == "*" {
            Some(match shell {
                Shell::Ps => "@args".to_string(),
                Shell::Bash => "\"$@\"".to_string(),
                Shell::Doskey => "$*".to_string(),
            })
        } else {
            params.iter().position(|p| p == key).map(|i| match shell {
                Shell::Ps => format!("$args[{i}]"),
                Shell::Bash => format!("\"${}\"", i + 1),
                Shell::Doskey => format!("${}", i + 1),
            })
        };
        out.push_str(&literal(&rest[..open]));
        match replacement {
            Some(r) => out.push_str(&r),
            None => out.push_str(&literal(&rest[open..=close])),
        }
        rest = &rest[close + 1..];
    }
    out.push_str(&literal(rest));
    out
}

fn step_for(step: &str, s: &Shortcut, shell: Shell) -> String {
    if step.trim() == ACTIVATE {
        return match shell {
            Shell::Ps | Shell::Bash => "__pt_activate_venv".into(),
            Shell::Doskey => "call \"%PT_SHELL_DIR%\\activate-venv.cmd\"".into(),
        };
    }
    substitute(step, &s.params, shell)
}

fn confirm_step(s: &Shortcut, shell: Shell) -> String {
    let all = match shell {
        Shell::Ps => "@args",
        Shell::Bash => "\"$@\"",
        Shell::Doskey => "$*",
    };
    format!("ptx confirm {} {}", s.name, all)
}

/// Each shortcut is defined inside its own try/catch from a string, so one
/// broken shortcut can't stop the rest of init.ps1 (prompt hook, venv
/// activation, other shortcuts) from running: PowerShell parses a whole
/// script file before running any of it.
pub fn render_powershell(list: &[Shortcut]) -> String {
    let mut out = String::new();
    for s in list {
        let mut f = format!("function global:{} {{\n", s.name);
        if s.confirm {
            f.push_str(&format!("  {}; if (-not $?) {{ return }}\n", confirm_step(s, Shell::Ps)));
        }
        for step in &s.steps {
            f.push_str(&format!("  {}; if (-not $?) {{ return }}\n", step_for(step, s, Shell::Ps)));
        }
        f.push('}');
        out.push_str(&format!(
            "try {{ . ([scriptblock]::Create('{}')) }} catch {{ Write-Warning \"Shortcut '{}' couldn't be loaded: $_\" }}\n",
            f.replace('\'', "''"),
            s.name
        ));
    }
    out
}

/// Each definition goes through its own `eval`, so a syntax error in one
/// shortcut doesn't stop the rest of the rcfile. A same-named alias is
/// removed first (bash would expand it inside `name() {`).
pub fn render_bash(list: &[Shortcut]) -> String {
    let mut out = String::new();
    for s in list {
        let steps: Vec<String> = s.steps.iter().map(|st| step_for(st, s, Shell::Bash)).collect();
        let confirm = if s.confirm { format!("{} || return; ", confirm_step(s, Shell::Bash)) } else { String::new() };
        let def = format!("{}() {{ {}{}; }}", s.name, confirm, steps.join(" && "));
        out.push_str(&format!(
            "unalias {} 2>/dev/null\neval '{}' || echo \"Shortcut '{}' couldn't be loaded\" >&2\n",
            s.name,
            def.replace('\'', "'\\''"),
            s.name
        ));
    }
    out
}

/// True when a step refers to one of the shortcut's named arguments.
fn uses_named_args(s: &Shortcut) -> bool {
    s.steps.iter().any(|st| s.params.iter().any(|p| st.contains(&format!("{{{p}}}"))))
}

pub fn render_doskey(list: &[Shortcut]) -> String {
    let mut out = String::new();
    for s in list {
        // doskey's $1..$9 split on spaces and ignore quotes, which breaks
        // `save "two words"`; ptx gets the untouched line via $* instead.
        // Steps that must change this shell (activating a venv) stay inline.
        if uses_named_args(s) && !s.steps.iter().any(|st| st.trim() == ACTIVATE) {
            out.push_str(&format!("{}=ptx exec {} $*\n", s.name, s.name));
            continue;
        }
        let mut steps: Vec<String> = Vec::new();
        if s.confirm {
            steps.push(confirm_step(s, Shell::Doskey));
        }
        steps.extend(s.steps.iter().map(|st| step_for(st, s, Shell::Doskey)));
        out.push_str(&format!("{}={}\n", s.name, steps.join(" && ")));
    }
    out
}

/// Quotes come in pairs and brackets close, so a step can't break the
/// shell scripts it's rendered into.
fn balanced(step: &str) -> bool {
    if step.matches('"').count() % 2 != 0 || step.matches('\'').count() % 2 != 0 {
        return false;
    }
    let mut depth: Vec<char> = Vec::new();
    for c in step.chars() {
        match c {
            '(' | '{' | '[' => depth.push(c),
            ')' | '}' | ']' => {
                let want = match c { ')' => '(', '}' => '{', _ => '[' };
                if depth.pop() != Some(want) {
                    return false;
                }
            }
            _ => {}
        }
    }
    depth.is_empty()
}

fn valid_name(n: &str) -> bool {
    let mut chars = n.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Loads shortcuts.json. Missing → writes the defaults. Unparsable → backs it
/// up and uses the defaults. Bad entries are skipped one by one.
pub fn load_shortcuts(path: &Path) -> Loaded<Vec<Shortcut>> {
    let text = match fs::read_to_string(path) {
        Ok(t) => t,
        Err(_) => {
            let defaults = default_shortcuts();
            let _ = save_json_atomic(path, &defaults);
            return Loaded { value: defaults, warning: None };
        }
    };
    let entries: Vec<serde_json::Value> = match serde_json::from_str(&text) {
        Ok(v) => v,
        Err(_) => {
            let _ = fs::copy(path, path.with_file_name("shortcuts.json.bak"));
            return Loaded {
                value: default_shortcuts(),
                warning: Some(
                    "shortcuts.json couldn't be read, so the default shortcuts are being used. Your old file was saved as shortcuts.json.bak".into(),
                ),
            };
        }
    };
    let mut value: Vec<Shortcut> = Vec::new();
    let mut problems: Vec<String> = Vec::new();
    for (i, entry) in entries.into_iter().enumerate() {
        let n = i + 1;
        match serde_json::from_value::<Shortcut>(entry) {
            Err(e) => problems.push(format!("entry {n} ({e})")),
            Ok(s) if !valid_name(&s.name) => {
                problems.push(format!("entry {n} (name \"{}\" must be lowercase letters, digits and dashes)", s.name))
            }
            Ok(s) if s.steps.iter().all(|st| st.trim().is_empty()) => problems.push(format!("entry {n} (no steps)")),
            Ok(s) if s.steps.iter().any(|st| !balanced(st)) => {
                problems.push(format!("entry {n} (\"{}\" has a step with unbalanced quotes or brackets)", s.name))
            }
            Ok(s) if value.iter().any(|v| v.name == s.name) => {
                problems.push(format!("entry {n} (duplicate name \"{}\")", s.name))
            }
            Ok(mut s) => {
                s.steps.retain(|st| !st.trim().is_empty());
                value.push(s)
            }
        }
    }
    let warning = if problems.is_empty() { None } else { Some(format!("shortcuts.json: skipped {}", problems.join(", "))) };
    Loaded { value, warning }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn tmp() -> PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptcore-sc-{n}"));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn by_name(n: &str) -> Shortcut {
        default_shortcuts().into_iter().find(|s| s.name == n).unwrap()
    }

    #[test]
    fn defaults_contain_all_eleven_in_order() {
        let n: Vec<_> = default_shortcuts().into_iter().map(|s| s.name).collect();
        assert_eq!(n, ["newproj", "newrepo", "venv", "req", "save", "sync", "br", "undo", "killport", "here", "run"]);
    }

    #[test]
    fn confirm_flags_match_spec() {
        let confirmed: Vec<_> = default_shortcuts().into_iter().filter(|s| s.confirm).map(|s| s.name).collect();
        assert_eq!(confirmed, ["save", "sync", "undo"]);
    }

    #[test]
    fn render_powershell_save() {
        let ps = render_powershell(&[by_name("save")]);
        assert!(ps.contains("function global:save {"));
        assert!(ps.contains("ptx confirm save @args; if (-not $?) { return }"));
        assert!(ps.contains("git commit -m $args[0]; if (-not $?) { return }"));
    }

    #[test]
    fn render_bash_save() {
        assert!(render_bash(&[by_name("save")])
            .contains("save() { ptx confirm save \"$@\" || return; git add -A && git commit -m \"$1\" && git push; }"));
    }

    #[test]
    fn render_doskey_save() {
        // doskey splits $1..$9 on spaces and ignores quotes, so shortcuts with
        // named arguments are run by ptx, which gets the whole line via $*.
        assert_eq!(render_doskey(&[by_name("save")]).trim(), "save=ptx exec save $*");
    }

    #[test]
    fn doskey_keeps_inline_steps_without_named_args() {
        assert_eq!(render_doskey(&[by_name("sync")]).trim(), "sync=ptx confirm sync $* && git pull --rebase && git push");
    }

    #[test]
    fn blank_steps_are_dropped_and_unbalanced_quotes_rejected() {
        let dir = std::env::temp_dir().join(format!("pt-sc-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("shortcuts.json");
        fs::write(
            &p,
            r#"[{"name":"a","steps":["git add -A",""," "]},{"name":"b","steps":["echo \"oops"]},{"name":"c","steps":["echo {"]},{"name":"d","steps":["echo it's"]},{"name":"e","steps":["echo ok"]}]"#,
        )
        .unwrap();
        let l = load_shortcuts(&p);
        let names: Vec<_> = l.value.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["a", "e"]);
        assert_eq!(l.value[0].steps, ["git add -A"]);
        let w = l.warning.unwrap();
        assert!(w.contains("entry 2") && w.contains("entry 3") && w.contains("entry 4"), "{w}");
    }

    #[test]
    fn powershell_shortcuts_are_contained_one_by_one() {
        let ps = render_powershell(&[by_name("save"), by_name("sync")]);
        assert_eq!(ps.matches("try { . ([scriptblock]::Create('").count(), 2, "{ps}");
        assert!(ps.contains("catch { Write-Warning \"Shortcut 'save' couldn't be loaded"), "{ps}");
    }

    #[cfg(unix)]
    #[test]
    fn real_bash_defines_all_shortcuts_even_with_a_broken_one() {
        let broken = Shortcut { name: "broken".into(), description: String::new(), params: vec![], confirm: false, steps: vec!["echo (".into()] };
        let mut list = vec![broken];
        list.extend(default_shortcuts());
        let f = std::env::temp_dir().join(format!("pt-bash-{}.sh", std::process::id()));
        fs::write(&f, render_bash(&list)).unwrap();
        let names: Vec<String> = default_shortcuts().into_iter().map(|s| s.name).collect();
        let out = std::process::Command::new("bash")
            .arg("-c")
            .arg(format!("source '{}' 2>/dev/null; for n in {}; do type -t $n; done", f.display(), names.join(" ")))
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&out.stdout);
        assert_eq!(text.lines().filter(|l| *l == "function").count(), names.len(), "{text}");
    }

    #[test]
    fn bash_shortcuts_are_contained_one_by_one() {
        let b = render_bash(&[by_name("br")]);
        assert!(b.contains("unalias br 2>/dev/null"), "{b}");
        assert!(b.contains("eval 'br() {"), "{b}");
        assert!(b.contains("|| echo \"Shortcut 'br' couldn't be loaded\" >&2"), "{b}");
    }

    #[test]
    fn activate_step_per_shell() {
        let v = by_name("venv");
        assert!(render_powershell(&[v.clone()]).contains("__pt_activate_venv; if (-not $?) { return }"));
        assert!(render_bash(&[v.clone()]).contains("ptx venv-create && __pt_activate_venv && ptx venv-install"));
        assert!(render_doskey(&[v]).contains("call \"%PT_SHELL_DIR%\\activate-venv.cmd\""));
    }

    #[test]
    fn rest_placeholder_per_shell() {
        let r = by_name("newrepo");
        assert!(render_powershell(&[r.clone()]).contains("ptx newrepo @args"));
        assert!(render_bash(&[r.clone()]).contains("ptx newrepo \"$@\""));
        assert!(render_doskey(&[r]).contains("newrepo=ptx newrepo $*"));
    }

    #[test]
    fn literal_dollar_is_escaped_for_doskey() {
        let s = Shortcut { name: "cost".into(), description: String::new(), params: vec![], confirm: false, steps: vec!["echo $5".into()] };
        assert_eq!(render_doskey(&[s]).trim(), "cost=echo $$5");
    }

    #[test]
    fn invalid_entries_skipped_with_warning() {
        let p = tmp().join("shortcuts.json");
        fs::write(&p, r#"[{"name":"ok","steps":["echo hi"]},{"name":"Bad Name","steps":["x"]},{"name":"nosteps","steps":[]},{"name":"ok","steps":["echo again"]}]"#).unwrap();
        let l = load_shortcuts(&p);
        assert_eq!(l.value.len(), 1);
        assert_eq!(l.value[0].steps, ["echo hi"]);
        let w = l.warning.unwrap();
        assert!(w.contains("entry 2") && w.contains("entry 3") && w.contains("entry 4"), "{w}");
    }

    #[test]
    fn missing_file_writes_defaults() {
        let p = tmp().join("shortcuts.json");
        let l = load_shortcuts(&p);
        assert_eq!(l.value, default_shortcuts());
        assert!(l.warning.is_none());
        assert!(p.exists());
        assert_eq!(load_shortcuts(&p).value, default_shortcuts());
    }

    #[test]
    fn unparsable_file_backs_up_and_uses_defaults() {
        let p = tmp().join("shortcuts.json");
        fs::write(&p, "[oops").unwrap();
        let l = load_shortcuts(&p);
        assert_eq!(l.value, default_shortcuts());
        assert!(l.warning.unwrap().contains("shortcuts.json.bak"));
    }
}
