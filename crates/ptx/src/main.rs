//! ptx: the helper the shells call for shortcuts that need logic.
//!
//! Usage: ptx <command> [args…]. Errors go to stderr with exit code 1.

mod confirm;
mod exec;
mod killport;
mod newproj;
mod newrepo;
mod osc;
mod run;
mod runner;
mod venv;

use ptcore::paths::DataPaths;
use ptcore::shortcuts::load_shortcuts;
use ptcore::state::{load_state, save_state};
use runner::{Runner, SystemRunner};
use std::path::PathBuf;
use std::process::ExitCode;

fn data_paths() -> Result<DataPaths, String> {
    match std::env::var_os("PT_DATA_DIR") {
        Some(d) if !d.is_empty() => Ok(DataPaths { root: PathBuf::from(d) }),
        _ => Err("ptx is meant to run inside Project Terminal (PT_DATA_DIR isn't set).".into()),
    }
}

fn cwd() -> Result<PathBuf, String> {
    std::env::current_dir().map_err(|e| e.to_string())
}

fn virtual_env() -> Option<String> {
    std::env::var("VIRTUAL_ENV").ok()
}

fn run(args: &[String]) -> Result<ExitCode, String> {
    let cmd = args.first().map(String::as_str).unwrap_or("");
    let rest = if args.is_empty() { &[][..] } else { &args[1..] };
    let mut r = SystemRunner;
    match cmd {
        "confirm" => {
            let name = rest.first().ok_or("usage: ptx confirm <shortcut> [args…]")?;
            let shortcuts = load_shortcuts(&data_paths()?.shortcuts()).value;
            let sc = shortcuts.iter().find(|s| &s.name == name).ok_or(format!("No shortcut named {name}."))?;
            Ok(if confirm::ask(&confirm::confirm_text(sc, &rest[1..])) { ExitCode::SUCCESS } else { ExitCode::FAILURE })
        }
        "exec" => {
            let name = rest.first().ok_or("usage: ptx exec <shortcut> [args…]")?;
            let shortcuts = load_shortcuts(&data_paths()?.shortcuts()).value;
            let sc = shortcuts.iter().find(|s| &s.name == name).ok_or(format!("No shortcut named {name}."))?;
            let args = &rest[1..];
            let lines = exec::exec_lines(sc, args)?;
            if sc.confirm && !confirm::ask(&confirm::confirm_text(sc, args)) {
                return Ok(ExitCode::FAILURE);
            }
            let code = exec::run_lines(&lines, &cwd()?, &mut r)?;
            Ok(if code == 0 { ExitCode::SUCCESS } else { ExitCode::FAILURE })
        }
        "venv-create" => venv::venv_create(&cwd()?, &mut r).map(|_| ExitCode::SUCCESS),
        "venv-install" => venv::venv_install(&cwd()?, virtual_env().as_deref(), &mut r).map(|_| ExitCode::SUCCESS),
        "req" => venv::req(&cwd()?, virtual_env().as_deref(), &mut r).map(|_| {
            println!("Saved requirements.txt");
            ExitCode::SUCCESS
        }),
        "newproj" => {
            let (name, kind) = match rest {
                [n, k, ..] => (n.as_str(), k.as_str()),
                _ => return Err("usage: newproj <name> py|js".into()),
            };
            let root = std::env::var_os("PT_PROJECTS_ROOT")
                .filter(|r| !r.is_empty())
                .ok_or("PT_PROJECTS_ROOT isn't set. Pick a projects folder in Settings.")?;
            let dir = newproj::newproj(std::path::Path::new(&root), name, kind, &mut r)?;
            println!("Created {}", dir.display());
            print!("{}", osc::open_tab(&dir));
            Ok(ExitCode::SUCCESS)
        }
        "newrepo" => {
            let private = rest.iter().any(|a| a == "--private");
            if let Some(bad) = rest.iter().find(|a| *a != "--private") {
                return Err(format!("Unknown option {bad}. Usage: newrepo [--private]"));
            }
            let dir = cwd()?;
            let plan = newrepo::newrepo_plan(&dir, private, &mut r)?;
            let lines: Vec<String> = plan.iter().map(|c| newrepo::show(c)).collect();
            if !confirm::ask(&confirm::plan_text(&lines)) {
                return Ok(ExitCode::FAILURE);
            }
            newrepo::run_plan(&dir, &plan, &mut r).map(|_| ExitCode::SUCCESS)
        }
        "run" => {
            let dir = cwd()?;
            let root = std::env::var_os("PT_PROJECTS_ROOT").filter(|r| !r.is_empty()).map(PathBuf::from);
            let key = run::project_key(&dir, root.as_deref());
            let paths = data_paths()?;
            let mut state = load_state(&paths.state()).value;
            if rest.first().map(String::as_str) == Some("--set") {
                let cmd = run::joined_command(&rest[1..]);
                if cmd.trim().is_empty() {
                    return Err("usage: run --set \"<command>\"".into());
                }
                state.run_overrides.insert(key, cmd.clone());
                save_state(&paths.state(), &state).map_err(|e| e.to_string())?;
                println!("Saved. 'run' now runs: {cmd}");
                return Ok(ExitCode::SUCCESS);
            }
            let project = run::project_dir(&dir, root.as_deref());
            let cmd = run::resolve_run(&project, state.run_overrides.get(&key).map(String::as_str))?;
            println!("> {cmd}");
            let code = run::start(&project, &cmd, &mut r)?;
            Ok(if code == 0 { ExitCode::SUCCESS } else { ExitCode::FAILURE })
        }
        "killport" => {
            let port = killport::parse_port(rest.first().map(String::as_str).unwrap_or(""))?;
            let dir = cwd()?;
            let (_, out) = r.output("netstat", &["-ano"], &dir).map_err(|e| e.to_string())?;
            let Some(pid) = killport::parse_netstat(&out, port) else {
                println!("Nothing is listening on port {port}.");
                return Ok(ExitCode::SUCCESS);
            };
            let filter = format!("PID eq {pid}");
            let name = r
                .output("tasklist", &["/FI", &filter, "/FO", "CSV", "/NH"], &dir)
                .ok()
                .and_then(|(_, o)| killport::parse_tasklist_csv(&o))
                .unwrap_or_else(|| "a process".into());
            let question = format!("End {name} (PID {pid}) on port {port}?\nPress Enter to continue, Esc to cancel.");
            if !confirm::ask(&question) {
                return Ok(ExitCode::FAILURE);
            }
            let pid_s = pid.to_string();
            match r.run("taskkill", &["/PID", &pid_s, "/F"], &dir) {
                Ok(0) => Ok(ExitCode::SUCCESS),
                _ => Err(format!("Couldn't end PID {pid}.")),
            }
        }
        "" | "help" | "--help" => {
            println!("ptx: helper for Project Terminal shortcuts. Edit shortcuts in shortcuts.json.");
            Ok(ExitCode::SUCCESS)
        }
        other => Err(format!("Unknown ptx command: {other}")),
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(code) => code,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
