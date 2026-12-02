//! Collects PTY output into chunks so the UI gets a few large writes instead
//! of thousands of tiny ones.

use std::time::{Duration, Instant};

/// Size used by the app: flush once this many bytes are waiting.
pub const MAX_BYTES: usize = 64 * 1024;
/// Delay used by the app: flush this long after the first unflushed byte.
pub const MAX_DELAY: Duration = Duration::from_millis(8);

pub struct Batcher {
    max_bytes: usize,
    max_delay: Duration,
    buf: Vec<u8>,
    first_at: Option<Instant>,
}

impl Batcher {
    pub fn new(max_bytes: usize, max_delay: Duration) -> Batcher {
        Batcher { max_bytes, max_delay, buf: Vec::new(), first_at: None }
    }

    /// Adds bytes; returns the whole buffer once it reaches `max_bytes`.
    pub fn push(&mut self, bytes: &[u8], now: Instant) -> Option<Vec<u8>> {
        if bytes.is_empty() {
            return None;
        }
        if self.first_at.is_none() {
            self.first_at = Some(now);
        }
        self.buf.extend_from_slice(bytes);
        if self.buf.len() >= self.max_bytes {
            return self.take();
        }
        None
    }

    /// Returns the buffer once `max_delay` has passed since its first byte.
    pub fn poll(&mut self, now: Instant) -> Option<Vec<u8>> {
        match self.next_deadline() {
            Some(deadline) if now >= deadline => self.take(),
            _ => None,
        }
    }

    /// Returns whatever is waiting, regardless of time (used at exit).
    pub fn take(&mut self) -> Option<Vec<u8>> {
        self.first_at = None;
        if self.buf.is_empty() {
            None
        } else {
            Some(std::mem::take(&mut self.buf))
        }
    }

    pub fn next_deadline(&self) -> Option<Instant> {
        self.first_at.map(|t| t + self.max_delay)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn flushes_when_size_reached() {
        let mut b = Batcher::new(8, Duration::from_millis(8));
        let t0 = Instant::now();
        assert_eq!(b.push(b"abcd", t0), None);
        assert_eq!(b.push(b"efghij", t0), Some(b"abcdefghij".to_vec()));
        assert_eq!(b.next_deadline(), None);
    }

    #[test]
    fn flushes_after_delay_from_first_unflushed_byte() {
        let mut b = Batcher::new(1024, Duration::from_millis(8));
        let t0 = Instant::now();
        b.push(b"a", t0);
        b.push(b"b", t0 + Duration::from_millis(5));
        assert_eq!(b.poll(t0 + Duration::from_millis(7)), None);
        assert_eq!(b.poll(t0 + Duration::from_millis(8)), Some(b"ab".to_vec()));
    }

    #[test]
    fn poll_empty_returns_none() {
        let mut b = Batcher::new(8, Duration::from_millis(8));
        assert_eq!(b.poll(Instant::now()), None);
    }
}
