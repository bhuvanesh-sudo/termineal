//! `ptx exec <name> <args…>`: runs a shortcut's steps with its arguments
//! filled in. CMD uses this for shortcuts with named arguments, because
//! doskey's $1..$9 split on spaces and lose quotes.

use crate::confirm::display_step;
use crate::runner::Runner;
use ptcore::shortcuts::Shortcut;
use std::path::Path;

/// The shortcut's steps with arguments filled in (arguments with spaces are
/// quoted). Errors with a usage line when a named argument is missing.
pub fn exec_lines(sc: &Shortcut, args: &[String]) -> Result<Vec<String>, String> {
    if args.len() < sc.params.len() {
        let usage: Vec<String> = sc.params.iter().map(|p| format!("<{p}>")).collect();
        return Err(format!("usage: {} {}", sc.name, usage.join(" ")));
    }
    Ok(sc
        .steps
        .iter()
        .filter(|s| !s.trim().is_empty() && s.trim() != "@activate-venv")
        .map(|s| display_step(s, &sc.params, args))
        .collect())
}

/// Runs each line through the system shell, stopping at the first failure.
/// Returns the last exit code.
pub fn run_lines(lines: &[String], cwd: &Path, r: &mut dyn Runner) -> Result<i32, String> {
    for line in lines {
        let code = r.run_line(line, cwd).map_err(|e| format!("Couldn't run `{line}`: {e}"))?;
        if code != 0 {
            return Ok(code);
        }
    }
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::FakeRunner;
    use ptcore::shortcuts::default_shortcuts;

    fn sc(name: &str) -> Shortcut {
        default_shortcuts().into_iter().find(|s| s.name == name).unwrap()
    }

    #[test]
    fn lines_keep_quoted_arguments_whole() {
        assert_eq!(
            exec_lines(&sc("save"), &["two words".into()]).unwrap(),
            ["git add -A", "git commit -m \"two words\"", "git push"]
        );
    }

    #[test]
    fn missing_argument_shows_usage() {
        assert_eq!(exec_lines(&sc("save"), &[]).unwrap_err(), "usage: save <msg>");
        assert_eq!(exec_lines(&sc("newproj"), &["x".into()]).unwrap_err(), "usage: newproj <name> <kind>");
    }

    #[test]
    fn runs_in_order_and_stops_at_first_failure() {
        let mut r = FakeRunner::default();
        r.reply("<shell> git commit -m \"two words\"", 1, "");
        let code = run_lines(&exec_lines(&sc("save"), &["two words".into()]).unwrap(), Path::new("."), &mut r).unwrap();
        assert_eq!(code, 1);
        assert_eq!(r.calls, [vec!["<shell>", "git add -A"], vec!["<shell>", "git commit -m \"two words\""]]);
    }
}
