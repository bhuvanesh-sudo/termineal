//! Running external programs (git, python, gh…), swappable in tests.

use std::io;
use std::path::Path;
use std::process::{Command, Stdio};

pub trait Runner {
    /// Runs with the terminal's stdin/stdout/stderr; returns the exit code.
    fn run(&mut self, program: &str, args: &[&str], cwd: &Path) -> io::Result<i32>;
    /// Runs and captures stdout; returns (exit code, stdout).
    fn output(&mut self, program: &str, args: &[&str], cwd: &Path) -> io::Result<(i32, String)>;
    /// Runs a whole command line through the system shell (cmd on Windows),
    /// passing it untouched so its own quoting is kept.
    fn run_line(&mut self, line: &str, cwd: &Path) -> io::Result<i32>;
}

pub struct SystemRunner;

impl Runner for SystemRunner {
    fn run(&mut self, program: &str, args: &[&str], cwd: &Path) -> io::Result<i32> {
        let status = Command::new(program).args(args).current_dir(cwd).status()?;
        Ok(status.code().unwrap_or(-1))
    }
    fn output(&mut self, program: &str, args: &[&str], cwd: &Path) -> io::Result<(i32, String)> {
        let out = Command::new(program).args(args).current_dir(cwd).stderr(Stdio::null()).output()?;
        Ok((out.status.code().unwrap_or(-1), String::from_utf8_lossy(&out.stdout).into_owned()))
    }
    fn run_line(&mut self, line: &str, cwd: &Path) -> io::Result<i32> {
        #[cfg(windows)]
        let status = {
            use std::os::windows::process::CommandExt;
            // /S: cmd strips exactly the outer quotes and keeps the rest as typed.
            Command::new("cmd").raw_arg(format!("/S /C \"{line}\"")).current_dir(cwd).status()?
        };
        #[cfg(not(windows))]
        let status = Command::new("sh").arg("-c").arg(line).current_dir(cwd).status()?;
        Ok(status.code().unwrap_or(-1))
    }
}

/// Records calls instead of running anything.
#[cfg(test)]
#[derive(Default)]
pub struct FakeRunner {
    pub calls: Vec<Vec<String>>,
    pub replies: std::collections::HashMap<String, (i32, String)>,
    pub missing: Vec<String>,
}

#[cfg(test)]
impl FakeRunner {
    /// Makes every call to `program` return exit code 1.
    pub fn fail(&mut self, program: &str) {
        self.replies.insert(format!("{program}*"), (1, String::new()));
    }
    /// Sets the reply for an exact command line, e.g. "gh auth status".
    pub fn reply(&mut self, cmdline: &str, code: i32, stdout: &str) {
        self.replies.insert(cmdline.to_string(), (code, stdout.to_string()));
    }
    /// Makes `program` behave as if it isn't installed.
    pub fn not_installed(&mut self, program: &str) {
        self.missing.push(program.to_string());
    }
    fn answer(&mut self, program: &str, args: &[&str]) -> io::Result<(i32, String)> {
        if self.missing.iter().any(|m| m == program) {
            return Err(io::Error::new(io::ErrorKind::NotFound, "not installed"));
        }
        let mut call = vec![program.to_string()];
        call.extend(args.iter().map(|a| a.to_string()));
        let line = call.join(" ");
        self.calls.push(call);
        Ok(self
            .replies
            .get(&line)
            .or_else(|| self.replies.get(&format!("{program}*")))
            .cloned()
            .unwrap_or((0, String::new())))
    }
}

#[cfg(test)]
impl Runner for FakeRunner {
    fn run(&mut self, program: &str, args: &[&str], _cwd: &Path) -> io::Result<i32> {
        self.answer(program, args).map(|(c, _)| c)
    }
    fn output(&mut self, program: &str, args: &[&str], _cwd: &Path) -> io::Result<(i32, String)> {
        self.answer(program, args)
    }
    fn run_line(&mut self, line: &str, _cwd: &Path) -> io::Result<i32> {
        self.answer("<shell>", &[line]).map(|(c, _)| c)
    }
}
