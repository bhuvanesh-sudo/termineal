//! PTY integration tests. The Windows versions are the plan's; the Unix twins
//! exercise the same code paths so they can run in CI-like Linux checks.

use termineal_lib::pty::{PtyEvent, PtyManager};
use ptcore::shells::ShellLaunch;
use std::sync::mpsc;
use std::time::{Duration, Instant};

fn launch(program: &str, args: &[&str]) -> ShellLaunch {
    ShellLaunch { program: program.into(), args: args.iter().map(|s| s.to_string()).collect() }
}

/// Collects events until Exit (or timeout). Returns (text, data event count, exit code).
///
/// Like a real terminal, it answers the cursor-position request (`ESC[6n`)
/// that Windows ConPTY sends at startup; ConPTY holds back all output until
/// that request is answered.
fn collect(mgr: &PtyManager, id: &str, rx: &mpsc::Receiver<PtyEvent>, timeout: Duration, until: impl Fn(&str) -> bool) -> (String, usize, Option<i32>) {
    let end = Instant::now() + timeout;
    let mut bytes = Vec::new();
    let mut n = 0;
    loop {
        let left = end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return (String::from_utf8_lossy(&bytes).into_owned(), n, None);
        }
        match rx.recv_timeout(left) {
            Ok(PtyEvent::Data(d)) => {
                n += 1;
                if d.windows(4).any(|w| w == b"\x1b[6n") {
                    let _ = mgr.write(id, b"\x1b[1;1R");
                }
                bytes.extend(d);
                if until(&String::from_utf8_lossy(&bytes)) {
                    return (String::from_utf8_lossy(&bytes).into_owned(), n, None);
                }
            }
            Ok(PtyEvent::Exit(c)) => return (String::from_utf8_lossy(&bytes).into_owned(), n, Some(c)),
            Err(_) => return (String::from_utf8_lossy(&bytes).into_owned(), n, None),
        }
    }
}

fn spawn(mgr: &PtyManager, id: &str, l: ShellLaunch) -> mpsc::Receiver<PtyEvent> {
    let (tx, rx) = mpsc::channel();
    let tx = std::sync::Mutex::new(tx);
    mgr.spawn(id, l, std::env::temp_dir(), vec![], 120, 30, Box::new(move |ev| {
        let _ = tx.lock().unwrap().send(ev);
    }))
    .unwrap();
    rx
}

#[cfg(windows)]
mod windows {
    use super::*;

    #[test]
    fn flood_is_batched_and_complete() {
        let mgr = PtyManager::new();
        let rx = spawn(&mgr, "t", launch("cmd.exe", &["/c", "for /L %i in (1,1,20000) do @echo line %i"]));
        let (text, data_events, code) = collect(&mgr, "t", &rx, Duration::from_secs(60), |_| false);
        assert!(code.is_some(), "no exit event");
        assert!(text.contains("line 20000"));
        assert!(data_events < 2000, "output was not batched: {data_events} events");
    }

    #[test]
    fn write_reaches_shell() {
        let mgr = PtyManager::new();
        let rx = spawn(&mgr, "t", launch("cmd.exe", &["/q", "/k"]));
        mgr.write("t", b"echo hello-pt\r\n").unwrap();
        let (text, _, _) = collect(&mgr, "t", &rx, Duration::from_secs(10), |t| t.contains("hello-pt\r\n"));
        assert!(text.contains("hello-pt"));
        mgr.kill("t").unwrap();
    }

    #[test]
    fn kill_during_flood_exits_cleanly() {
        let mgr = PtyManager::new();
        let rx = spawn(&mgr, "t", launch("cmd.exe", &["/c", "for /L %i in (1,0,2) do @echo x"]));
        std::thread::sleep(Duration::from_millis(300));
        mgr.kill("t").unwrap();
        let (_, _, code) = collect(&mgr, "t", &rx, Duration::from_secs(5), |_| false);
        assert!(code.is_some(), "no exit event after kill");
        assert_eq!(mgr.kill("t").unwrap_err(), "no such terminal: t");
    }
}

#[cfg(unix)]
mod unix {
    use super::*;

    #[test]
    fn flood_is_batched_and_complete() {
        let mgr = PtyManager::new();
        let rx = spawn(&mgr, "t", launch("sh", &["-c", "i=1; while [ $i -le 20000 ]; do echo line $i; i=$((i+1)); done"]));
        let (text, data_events, code) = collect(&mgr, "t", &rx, Duration::from_secs(60), |_| false);
        assert_eq!(code, Some(0));
        assert!(text.contains("line 20000"));
        assert!(data_events < 2000, "output was not batched: {data_events} events");
    }

    #[test]
    fn write_reaches_shell() {
        let mgr = PtyManager::new();
        let rx = spawn(&mgr, "t", launch("sh", &[]));
        mgr.write("t", b"echo hello-$((40+2))\n").unwrap();
        let (text, _, _) = collect(&mgr, "t", &rx, Duration::from_secs(10), |t| t.contains("hello-42"));
        assert!(text.contains("hello-42"));
        mgr.kill("t").unwrap();
    }

    #[test]
    fn kill_during_flood_exits_cleanly() {
        let mgr = PtyManager::new();
        let rx = spawn(&mgr, "t", launch("sh", &["-c", "while true; do echo x; done"]));
        std::thread::sleep(Duration::from_millis(300));
        mgr.kill("t").unwrap();
        let (_, _, code) = collect(&mgr, "t", &rx, Duration::from_secs(5), |_| false);
        assert!(code.is_some(), "no exit event after kill");
        assert_eq!(mgr.kill("t").unwrap_err(), "no such terminal: t");
    }

    #[test]
    fn a_stalled_terminal_never_blocks_writes_or_other_terminals() {
        let mgr = PtyManager::new();
        // `a` never reads its input, so its PTY input buffer fills up.
        let _rx_a = spawn(&mgr, "a", launch("sh", &["-c", "stty raw -echo; sleep 30"]));
        std::thread::sleep(Duration::from_millis(300));
        let rx_b = spawn(&mgr, "b", launch("sh", &[]));
        let (done_tx, done_rx) = mpsc::channel();
        let m = mgr.clone();
        std::thread::spawn(move || {
            let big = vec![b'x'; 4 * 1024 * 1024];
            let _ = m.write("a", &big);
            let _ = m.write("b", b"echo still-$((6*7))\n");
            let _ = m.resize("b", 100, 40);
            done_tx.send(()).unwrap();
        });
        assert!(done_rx.recv_timeout(Duration::from_secs(3)).is_ok(), "writes blocked behind a stalled terminal");
        let (text, _, _) = collect(&mgr, "b", &rx_b, Duration::from_secs(10), |t| t.contains("still-42"));
        assert!(text.contains("still-42"));
        mgr.kill("a").unwrap();
        mgr.kill("b").unwrap();
    }

    #[test]
    fn unknown_id_is_an_error() {
        let mgr = PtyManager::new();
        assert_eq!(mgr.write("nope", b"x").unwrap_err(), "no such terminal: nope");
        assert_eq!(mgr.resize("nope", 80, 24).unwrap_err(), "no such terminal: nope");
    }
}
