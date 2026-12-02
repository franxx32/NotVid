//! Reading and writing `notvid.json` safely.
//!
//! The review page and the agent's CLI can write at the same moment. So every
//! change:
//! 1. takes a file lock (`.notvid/lock`),
//! 2. reads the file again,
//! 3. applies the change,
//! 4. bumps `revision`,
//! 5. writes a temporary file and renames it over the old one, so nobody ever
//!    reads a half-written file.

use crate::model::Project;
use anyhow::{Context, Result, bail};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

/// The notes file, in the reviewed folder.
pub const NOTES_FILE: &str = "notvid.json";
/// NotVid's own working folder, next to the notes file.
pub const DATA_DIR: &str = ".notvid";

/// The reviewed folder and its notes file.
#[derive(Debug, Clone)]
pub struct Store {
    /// Always an absolute path.
    dir: PathBuf,
}

impl Store {
    /// Open a folder for review. Errors if it doesn't exist.
    ///
    /// `impl AsRef<Path>` accepts anything that can be seen as a path:
    /// `&str`, `String`, `PathBuf`, `&Path`…
    pub fn open(dir: impl AsRef<Path>) -> Result<Self> {
        let dir = dir.as_ref();
        let absolute = fs::canonicalize(dir).with_context(|| format!("folder not found: {}", dir.display()))?;
        if !absolute.is_dir() {
            bail!("not a folder: {}", absolute.display());
        }
        Ok(Store { dir: absolute })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// The folder's name, e.g. `samples`.
    pub fn name(&self) -> String {
        self.dir.file_name().map(|name| name.to_string_lossy().to_string()).unwrap_or_default()
    }

    pub fn notes_file(&self) -> PathBuf {
        self.dir.join(NOTES_FILE)
    }

    pub fn data_dir(&self) -> PathBuf {
        self.dir.join(DATA_DIR)
    }

    pub fn snapshots_dir(&self) -> PathBuf {
        self.data_dir().join("snapshots")
    }

    /// Read the notes without locking. A missing file is an empty project.
    pub fn read(&self) -> Result<Project> {
        let path = self.notes_file();
        match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).with_context(|| format!("can't parse {}", path.display())),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Project::default()),
            Err(e) => Err(e).with_context(|| format!("can't read {}", path.display())),
        }
    }

    /// Change the project while holding the lock, and save it if anything changed.
    ///
    /// `change` is a function (closure) that receives the project to edit.
    /// Whatever it returns is handed back, together with the saved project.
    ///
    /// ```ignore
    /// let (note, project) = store.update(|project| notes::add_note(project, new_note))?;
    /// ```
    pub fn update<T>(&self, change: impl FnOnce(&mut Project) -> Result<T>) -> Result<(T, Project)> {
        let mut lock = fd_lock::RwLock::new(self.open_lock_file()?);
        let _held = lock.write()?; // the lock is released when `_held` goes away at the end of this function

        let mut project = self.read()?;
        let before = project.clone();
        let result = change(&mut project)?;
        if project != before {
            project.revision = before.revision + 1;
            self.write_atomically(&project)?;
        }
        Ok((result, project))
    }

    fn open_lock_file(&self) -> Result<fs::File> {
        fs::create_dir_all(self.data_dir())?;
        let file = OpenOptions::new().create(true).truncate(false).write(true).open(self.data_dir().join("lock"))?;
        Ok(file)
    }

    fn write_atomically(&self, project: &Project) -> Result<()> {
        let mut temp = tempfile::Builder::new().prefix(".notvid-").suffix(".tmp").tempfile_in(&self.dir)?;
        serde_json::to_writer_pretty(&mut temp, project)?;
        temp.write_all(b"\n")?;
        temp.as_file().sync_all()?;
        temp.persist(self.notes_file()).map_err(|e| e.error)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_bumps_revision_only_on_change() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path()).unwrap();
        assert_eq!(store.read().unwrap().revision, 0);

        let (_, project) = store
            .update(|project| {
                project.session.round = 1;
                Ok(())
            })
            .unwrap();
        assert_eq!(project.revision, 1);

        let (_, project) = store.update(|_| Ok(())).unwrap();
        assert_eq!(project.revision, 1, "nothing changed, so no new revision");
        assert_eq!(store.read().unwrap().session.round, 1);
    }
}
