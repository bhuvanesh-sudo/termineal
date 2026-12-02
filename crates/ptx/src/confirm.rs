//! `ptx confirm <name> <args…>`: show what a shortcut will run, wait for Enter.

use ptcore::shortcuts::Shortcut;

fn show_arg(a: &str) -> String {
    if a.is_empty() || a.contains(char::is_whitespace) {
        format!("\"{a}\"")
    } else {
        a.to_string()
    }
}

/// Fills a step's `{param}` / `{*}` with the real arguments, for display.
pub fn display_step(step: &str, params: &[String], args: &[String]) -> String {
    let mut out = String::new();
    let mut rest = step;
    while let Some(open) = rest.find('{') {
        let Some(rel) = rest[open..].find('}') else { break };
        let close = open + rel;
        let key = &rest[open + 1..close];
        out.push_str(&rest[..open]);
        if key == "*" {
            out.push_str(&args.iter().map(|a| show_arg(a)).collect::<Vec<_>>().join(" "));
        } else if let Some(i) = params.iter().position(|p| p == key) {
            match args.get(i) {
                Some(a) => out.push_str(&show_arg(a)),
                None => out.push_str(&format!("<{key}>")),
            }
        } else {
            out.push_str(&rest[open..=close]);
        }
        rest = &rest[close + 1..];
    }
    out.push_str(rest);
    out.trim_end().to_string()
}

/// "This will run:" followed by the commands, one per line.
pub fn plan_text(lines: &[String]) -> String {
    let mut t = String::from("This will run:\n");
    for l in lines {
        t.push_str("  ");
        t.push_str(l);
        t.push('\n');
    }
    t.push_str("Press Enter to continue, Esc to cancel.");
    t
}

pub fn confirm_text(sc: &Shortcut, args: &[String]) -> String {
    let lines: Vec<String> = sc
        .steps
        .iter()
        .filter(|s| s.trim() != "@activate-venv")
        .map(|s| display_step(s, &sc.params, args))
        .collect();
    plan_text(&lines)
}

/// Prints `text`, then waits for Enter (true) or Esc / Ctrl+C (false).
pub fn ask(text: &str) -> bool {
    use crossterm::event::{read, Event, KeyCode, KeyEventKind, KeyModifiers};
    use crossterm::terminal::{disable_raw_mode, enable_raw_mode};
    println!("{text}");
    if enable_raw_mode().is_err() {
        // No terminal to read keys from: don't run anything.
        return false;
    }
    let answer = loop {
        match read() {
            Ok(Event::Key(k)) if k.kind == KeyEventKind::Press => match k.code {
                KeyCode::Enter => break true,
                KeyCode::Esc => break false,
                KeyCode::Char('c') if k.modifiers.contains(KeyModifiers::CONTROL) => break false,
                _ => {}
            },
            Ok(_) => {}
            Err(_) => break false,
        }
    };
    let _ = disable_raw_mode();
    if !answer {
        println!("Cancelled.");
    }
    answer
}

#[cfg(test)]
mod tests {
    use super::*;
    use ptcore::shortcuts::default_shortcuts;

    fn save() -> ptcore::shortcuts::Shortcut {
        default_shortcuts().into_iter().find(|s| s.name == "save").unwrap()
    }

    #[test]
    fn confirm_text_substitutes_and_quotes() {
        assert_eq!(
            confirm_text(&save(), &["fix bug".into()]),
            "This will run:\n  git add -A\n  git commit -m \"fix bug\"\n  git push\nPress Enter to continue, Esc to cancel."
        );
    }

    #[test]
    fn confirm_text_single_word_is_not_quoted() {
        assert!(confirm_text(&save(), &["wip".into()]).contains("  git commit -m wip\n"));
    }

    #[test]
    fn confirm_text_shows_missing_argument() {
        assert!(confirm_text(&save(), &[]).contains("  git commit -m <msg>\n"));
    }
}
