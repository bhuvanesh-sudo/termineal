//! The projects in the projects folder.

use crate::state::AppState;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ProjectKind {
    Js,
    Python,
    Other,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub name: String,
    pub path: PathBuf,
    pub kind: ProjectKind,
    pub color: Option<String>,
    pub last_opened: Option<i64>,
    pub pinned: bool,
    pub hidden: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ProjectsError {
    RootMissing(PathBuf),
}

impl std::fmt::Display for ProjectsError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ProjectsError::RootMissing(p) => write!(f, "Projects folder not found: {}", p.display()),
        }
    }
}

pub fn detect_kind(dir: &Path) -> ProjectKind {
    if dir.join("package.json").is_file() {
        return ProjectKind::Js;
    }
    if dir.join("requirements.txt").is_file() || dir.join("pyproject.toml").is_file() {
        return ProjectKind::Python;
    }
    let has_py = fs::read_dir(dir)
        .map(|entries| {
            entries.flatten().any(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("py")) && e.path().is_file())
        })
        .unwrap_or(false);
    if has_py {
        ProjectKind::Python
    } else {
        ProjectKind::Other
    }
}

/// Every top-level folder of `root` (except dot-folders), most recently opened first.
pub fn scan_projects(root: &Path, st: &AppState) -> Result<Vec<Project>, ProjectsError> {
    let entries = fs::read_dir(root).map_err(|_| ProjectsError::RootMissing(root.to_path_buf()))?;
    let mut projects: Vec<Project> = entries
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                return None;
            }
            let key = name.to_lowercase();
            let path = e.path();
            Some(Project {
                kind: detect_kind(&path),
                color: st.colors.get(&key).cloned(),
                last_opened: st.recents.get(&key).copied(),
                pinned: st.pinned.contains(&key),
                hidden: st.hidden.contains(&key),
                name,
                path,
            })
        })
        .collect();
    projects.sort_by(|a, b| {
        b.pinned
            .cmp(&a.pinned)
            .then_with(|| b.last_opened.unwrap_or(i64::MIN).cmp(&a.last_opened.unwrap_or(i64::MIN)))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(projects)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::AppState;
    use std::fs;
    use std::path::PathBuf;

    fn tmp() -> PathBuf {
        let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let d = std::env::temp_dir().join(format!("ptcore-proj-{n}"));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn dir_with(files: &[&str]) -> PathBuf {
        let d = tmp();
        for f in files {
            fs::write(d.join(f), "").unwrap();
        }
        d
    }

    #[test]
    fn detect_kind_rules() {
        assert_eq!(detect_kind(&dir_with(&["package.json"])), ProjectKind::Js);
        assert_eq!(detect_kind(&dir_with(&["requirements.txt"])), ProjectKind::Python);
        assert_eq!(detect_kind(&dir_with(&["pyproject.toml"])), ProjectKind::Python);
        assert_eq!(detect_kind(&dir_with(&["main.py"])), ProjectKind::Python);
        assert_eq!(detect_kind(&dir_with(&["package.json", "main.py"])), ProjectKind::Js);
        assert_eq!(detect_kind(&dir_with(&[])), ProjectKind::Other);
    }

    #[test]
    fn scan_sorts_recent_first_and_skips_hidden_and_files() {
        let root = tmp();
        for d in ["b-proj", "A-proj", ".hidden"] {
            fs::create_dir(root.join(d)).unwrap();
        }
        fs::write(root.join("notes.txt"), "").unwrap();
        let names = |st: &AppState| scan_projects(&root, st).unwrap().into_iter().map(|p| p.name).collect::<Vec<_>>();
        assert_eq!(names(&AppState::default()), ["A-proj", "b-proj"]);
        let mut st = AppState::default();
        st.touch_recent("B-Proj", 200);
        assert_eq!(names(&st), ["b-proj", "A-proj"]);
        assert_eq!(scan_projects(&root, &st).unwrap()[0].last_opened, Some(200));
    }

    #[test]
    fn missing_root_is_an_error() {
        assert!(matches!(scan_projects(&tmp().join("gone"), &AppState::default()), Err(ProjectsError::RootMissing(_))));
    }

    #[test]
    fn colour_comes_from_state() {
        let root = tmp();
        fs::create_dir(root.join("Chat-App")).unwrap();
        fs::create_dir(root.join("other")).unwrap();
        let mut st = AppState::default();
        st.set_color("chat-app", Some("#7fd6e0")).unwrap();
        let ps = scan_projects(&root, &st).unwrap();
        let get = |n: &str| ps.iter().find(|p| p.name == n).unwrap().color.clone();
        assert_eq!(get("Chat-App").as_deref(), Some("#7fd6e0"));
        assert_eq!(get("other"), None);
    }

    #[test]
    fn set_colour_validates_hex() {
        let mut st = AppState::default();
        assert_eq!(st.set_color("x", Some("#12345")).unwrap_err(), "Colours are hex values like #ffb68a.");
        assert_eq!(st.set_color("x", Some("red")).unwrap_err(), "Colours are hex values like #ffb68a.");
        st.set_color("X", Some("#12ab9F")).unwrap();
        assert_eq!(st.colors.get("x").map(String::as_str), Some("#12ab9f"));
        st.set_color("x", None).unwrap();
        assert!(st.colors.is_empty());
    }

    #[test]
    fn pinned_come_first_and_hidden_are_marked() {
        let root = tmp();
        for n in ["alpha", "beta", "gamma", "delta"] {
            fs::create_dir_all(root.join(n)).unwrap();
        }
        let mut st = AppState::default();
        st.touch_recent("alpha", 300);
        st.touch_recent("beta", 200);
        st.set_pinned("Gamma", true);
        st.set_hidden("beta", true);
        let p = scan_projects(&root, &st).unwrap();
        let names: Vec<_> = p.iter().map(|x| x.name.as_str()).collect();
        assert_eq!(names, ["gamma", "alpha", "beta", "delta"]);
        assert!(p[0].pinned && !p[0].hidden);
        assert!(p.iter().find(|x| x.name == "beta").unwrap().hidden);
        st.set_pinned("gamma", false);
        st.set_hidden("beta", false);
        assert!(st.pinned.is_empty() && st.hidden.is_empty());
    }
}
