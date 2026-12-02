//! Messages to the app, sent as escape sequences through the terminal.

use std::path::Path;

/// Asks the app to open a new tab in `path` (OSC 7700, the app's own code).
pub fn open_tab(path: &Path) -> String {
    format!("\x1b]7700;open-tab;{}\x07", path.display())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn open_tab_sequence() {
        assert_eq!(open_tab(std::path::Path::new(r"C:\P\chat-v2")), "\x1b]7700;open-tab;C:\\P\\chat-v2\x07");
    }
}
