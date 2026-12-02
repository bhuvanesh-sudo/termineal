//! `ptx killport <port>`

pub fn parse_port(s: &str) -> Result<u16, String> {
    s.trim().parse::<u16>().map_err(|_| "Port must be a number, like 3000.".to_string())
}

/// The PID listening on `port` in `netstat -ano` output (TCP, IPv4 or IPv6).
pub fn parse_netstat(out: &str, port: u16) -> Option<u32> {
    let want = format!(":{port}");
    out.lines().find_map(|line| {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 5 || !cols[0].eq_ignore_ascii_case("TCP") || !cols[3].eq_ignore_ascii_case("LISTENING") {
            return None;
        }
        if cols[1].ends_with(&want) {
            cols[4].parse().ok()
        } else {
            None
        }
    })
}

/// The image name from `tasklist /FO CSV /NH` output.
pub fn parse_tasklist_csv(out: &str) -> Option<String> {
    let line = out.lines().next()?.trim();
    let rest = line.strip_prefix('"')?;
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_netstat_finds_listener_only() {
        let out = "  TCP    0.0.0.0:3000   0.0.0.0:0   LISTENING   1234\n  TCP    127.0.0.1:52144   127.0.0.1:3000   ESTABLISHED   99\n  TCP    [::]:30000   [::]:0   LISTENING   5\n";
        assert_eq!(parse_netstat(out, 3000), Some(1234));
        assert_eq!(parse_netstat(out, 300), None);
    }

    #[test]
    fn parse_netstat_ipv6() {
        let out = "  Proto  Local Address  Foreign Address  State  PID\n  TCP    [::1]:5173   [::]:0   LISTENING   77\n  UDP    0.0.0.0:5173   *:*   88\n";
        assert_eq!(parse_netstat(out, 5173), Some(77));
    }

    #[test]
    fn parse_tasklist_csv_name() {
        assert_eq!(parse_tasklist_csv("\"node.exe\",\"1234\",\"Console\",\"1\",\"40,000 K\"\n").as_deref(), Some("node.exe"));
        assert_eq!(parse_tasklist_csv("INFO: No tasks are running which match the specified criteria.\n"), None);
    }

    #[test]
    fn port_must_be_a_number() {
        assert_eq!(parse_port("abc").unwrap_err(), "Port must be a number, like 3000.");
        assert_eq!(parse_port("3000").unwrap(), 3000);
    }
}
