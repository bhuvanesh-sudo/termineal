use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// A program and its arguments, ready to start inside a PTY.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ShellLaunch {
    pub program: PathBuf,
    pub args: Vec<String>,
}
