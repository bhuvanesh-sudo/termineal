//! Reading and writing the app's JSON files safely.

use serde::de::DeserializeOwned;
use serde::Serialize;
use std::fs;
use std::io;
use std::path::Path;

/// A loaded value plus a message for the owner when something was off.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Loaded<T> {
    pub value: T,
    pub warning: Option<String>,
}

fn file_name(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Missing file → default, no warning. Unreadable file → backed up to
/// `<file>.bak`, default returned, with a warning.
pub fn load_json_or_default<T: DeserializeOwned + Default>(path: &Path) -> Loaded<T> {
    let text = match fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Loaded { value: T::default(), warning: None },
        Err(e) => {
            return Loaded {
                value: T::default(),
                warning: Some(format!("{} couldn't be read ({e}), so defaults are being used.", file_name(path))),
            }
        }
    };
    match serde_json::from_str(&text) {
        Ok(value) => Loaded { value, warning: None },
        Err(_) => {
            let name = file_name(path);
            let bak = path.with_file_name(format!("{name}.bak"));
            let _ = fs::copy(path, &bak);
            Loaded {
                value: T::default(),
                warning: Some(format!(
                    "{name} couldn't be read, so defaults are being used. Your old file was saved as {name}.bak"
                )),
            }
        }
    }
}

/// Writes to a temporary file next to `path`, then renames it into place.
pub fn save_json_atomic<T: Serialize>(path: &Path, v: &T) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_string_pretty(v).map_err(io::Error::other)?;
    let tmp = path.with_file_name(format!("{}.tmp", file_name(path)));
    fs::write(&tmp, text)?;
    fs::rename(&tmp, path)
}
