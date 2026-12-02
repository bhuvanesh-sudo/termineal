//! Runs shells inside pseudo-terminals and streams their output in batches.
//!
//! Each session has three threads:
//! - a reader that pulls raw bytes off the PTY,
//! - a waiter that blocks on the child process and reports its exit code,
//! - an aggregator that batches the bytes (see `batcher`) and calls the sink.
//!
//! The aggregator is the only caller of the sink, so `Exit` is always the
//! last event a sink sees.

use crate::batcher::{Batcher, MAX_BYTES, MAX_DELAY};
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use ptcore::shells::ShellLaunch;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, PartialEq)]
pub enum PtyEvent {
    Data(Vec<u8>),
    Exit(i32),
}

pub type Sink = Box<dyn Fn(PtyEvent) + Send + Sync>;

struct Session {
    master: Box<dyn MasterPty + Send>,
    /// Input goes to a per-session writer thread, so a terminal that stops
    /// reading its input can't block the caller (the UI) or other terminals,
    /// and keystrokes stay in order.
    input: mpsc::Sender<Vec<u8>>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

enum Msg {
    Data(Vec<u8>),
    Exit(i32),
}

/// How long to keep collecting output after the process exits, so its last
/// lines are not lost.
const DRAIN_AFTER_EXIT: Duration = Duration::from_millis(100);

#[derive(Default, Clone)]
pub struct PtyManager {
    sessions: Arc<Mutex<HashMap<String, Session>>>,
}

fn no_such(id: &str) -> String {
    format!("no such terminal: {id}")
}

impl PtyManager {
    pub fn new() -> PtyManager {
        PtyManager::default()
    }

    #[allow(clippy::too_many_arguments)]
    pub fn spawn(
        &self,
        id: &str,
        launch: ShellLaunch,
        cwd: PathBuf,
        env: Vec<(String, String)>,
        cols: u16,
        rows: u16,
        sink: Sink,
    ) -> Result<(), String> {
        if self.sessions.lock().unwrap().contains_key(id) {
            return Err(format!("terminal already exists: {id}"));
        }
        let pair = native_pty_system()
            .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
            .map_err(|e| format!("couldn't open a terminal: {e}"))?;

        let mut cmd = CommandBuilder::new(&launch.program);
        cmd.args(&launch.args);
        cmd.cwd(cwd);
        for (k, v) in env {
            cmd.env(k, v);
        }
        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("couldn't start {}: {e}", launch.program.display()))?;
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let mut writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let killer = child.clone_killer();

        let (input, input_rx) = mpsc::channel::<Vec<u8>>();
        std::thread::spawn(move || {
            // Ends when the session is dropped (sender gone) or the PTY closes.
            for data in input_rx {
                if writer.write_all(&data).and_then(|_| writer.flush()).is_err() {
                    break;
                }
            }
        });

        self.sessions
            .lock()
            .unwrap()
            .insert(id.to_string(), Session { master: pair.master, input, killer });

        let (tx, rx) = mpsc::channel::<Msg>();

        let tx_read = tx.clone();
        std::thread::spawn(move || {
            let mut buf = vec![0u8; 64 * 1024];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        if tx_read.send(Msg::Data(buf[..n].to_vec())).is_err() {
                            break;
                        }
                    }
                }
            }
        });

        std::thread::spawn(move || {
            let code = match child.wait() {
                Ok(status) => status.exit_code() as i32,
                Err(_) => -1,
            };
            let _ = tx.send(Msg::Exit(code));
        });

        let sessions = self.sessions.clone();
        let id_owned = id.to_string();
        std::thread::spawn(move || {
            let mut batcher = Batcher::new(MAX_BYTES, MAX_DELAY);
            let mut exit: Option<(i32, Instant)> = None;
            loop {
                let now = Instant::now();
                let wait = match (exit, batcher.next_deadline()) {
                    (Some((_, until)), _) => until.saturating_duration_since(now),
                    (None, Some(d)) => d.saturating_duration_since(now),
                    (None, None) => Duration::from_secs(3600),
                };
                match rx.recv_timeout(wait) {
                    Ok(Msg::Data(d)) => {
                        if let Some(chunk) = batcher.push(&d, Instant::now()) {
                            sink(PtyEvent::Data(chunk));
                        }
                    }
                    Ok(Msg::Exit(code)) => exit = Some((code, Instant::now() + DRAIN_AFTER_EXIT)),
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => {
                        if exit.is_none() {
                            exit = Some((-1, Instant::now()));
                        }
                    }
                }
                let now = Instant::now();
                if let Some((code, until)) = exit {
                    if now >= until {
                        if let Some(chunk) = batcher.take() {
                            sink(PtyEvent::Data(chunk));
                        }
                        // Take the session out first so the id is free, then
                        // report the exit, and only then close the PTY:
                        // closing a Windows ConPTY can block for a while, and
                        // it must never hold the lock or delay the Exit event.
                        let session = sessions.lock().unwrap().remove(&id_owned);
                        sink(PtyEvent::Exit(code));
                        drop(session);
                        return;
                    }
                }
                if let Some(chunk) = batcher.poll(now) {
                    sink(PtyEvent::Data(chunk));
                }
            }
        });
        Ok(())
    }

    /// Queues input for the terminal; never blocks.
    pub fn write(&self, id: &str, data: &[u8]) -> Result<(), String> {
        let map = self.sessions.lock().unwrap();
        let s = map.get(id).ok_or_else(|| no_such(id))?;
        s.input.send(data.to_vec()).map_err(|_| format!("terminal {id} has closed"))
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let map = self.sessions.lock().unwrap();
        let s = map.get(id).ok_or_else(|| no_such(id))?;
        s.master
            .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
            .map_err(|e| e.to_string())
    }

    pub fn kill(&self, id: &str) -> Result<(), String> {
        let mut map = self.sessions.lock().unwrap();
        let s = map.get_mut(id).ok_or_else(|| no_such(id))?;
        // Already-exited processes can't be killed; the exit is on its way.
        let _ = s.killer.kill();
        Ok(())
    }
}
