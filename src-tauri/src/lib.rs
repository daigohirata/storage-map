use serde::Serialize;
use std::collections::BTreeMap;
#[cfg(target_os = "linux")]
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager, State};
use walkdir::{DirEntry, WalkDir};

#[derive(Default)]
struct ScanControl(Mutex<Option<Arc<AtomicBool>>>);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScanProgress {
    files_seen: u64,
    directories_seen: u64,
    unreadable: u64,
    elapsed_seconds: f64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DirectorySize {
    path: String,
    name: String,
    bytes: u64,
    is_directory: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScanResult {
    root: String,
    items: Vec<DirectorySize>,
    files_seen: u64,
    directories_seen: u64,
    unreadable: u64,
    cancelled: bool,
    elapsed_seconds: f64,
}

fn excluded(path: &Path) -> bool {
    #[cfg(target_os = "linux")]
    {
        let first = path
            .components()
            .nth(1)
            .and_then(|c| c.as_os_str().to_str());
        if matches!(first, Some("proc" | "sys" | "dev" | "run")) {
            return true;
        }
    }
    #[cfg(target_os = "macos")]
    {
        let text = path.to_string_lossy();
        if text == "/System/Volumes/Data"
            || text.starts_with("/System/Volumes/Data/")
            || text == "/System/Volumes/Preboot"
            || text.starts_with("/System/Volumes/Preboot/")
            || text == "/System/Volumes/VM"
            || text.starts_with("/System/Volumes/VM/")
            || text == "/System/Volumes/Update"
            || text.starts_with("/System/Volumes/Update/")
        {
            return true;
        }
    }
    false
}

fn allocated_bytes(entry: &DirEntry) -> u64 {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        return entry
            .metadata()
            .map(|m| m.blocks().saturating_mul(512))
            .unwrap_or(0);
    }
    #[cfg(not(unix))]
    {
        entry.metadata().map(|m| m.len()).unwrap_or(0)
    }
}

#[tauri::command]
fn start_scan(root: String, app: AppHandle, control: State<'_, ScanControl>) -> Result<(), String> {
    let root = PathBuf::from(root)
        .canonicalize()
        .map_err(|error| format!("スキャン対象を開けません: {error}"))?;
    if !root.is_dir() {
        return Err("スキャン対象にフォルダを指定してください".into());
    }
    let cancelled = Arc::new(AtomicBool::new(false));
    {
        let mut active = control.0.lock().map_err(|e| e.to_string())?;
        if active.is_some() {
            return Err("スキャンはすでに実行中です".into());
        }
        *active = Some(cancelled.clone());
    }
    std::thread::spawn(move || {
        let result = scan_root(&app, root, cancelled.clone());
        if let Some(state) = app.try_state::<ScanControl>() {
            if let Ok(mut active) = state.0.lock() {
                *active = None;
            }
        }
        match result {
            Ok(result) => {
                let _ = app.emit("scan:complete", result);
            }
            Err(error) => {
                let _ = app.emit("scan:error", error);
            }
        }
    });
    Ok(())
}

#[tauri::command]
fn cancel_scan(control: State<'_, ScanControl>) -> Result<(), String> {
    if let Some(active) = control.0.lock().map_err(|e| e.to_string())?.as_ref() {
        active.store(true, Ordering::Relaxed);
    }
    Ok(())
}

fn scan_root(
    app: &AppHandle,
    root: PathBuf,
    cancelled: Arc<AtomicBool>,
) -> Result<ScanResult, String> {
    let started = Instant::now();
    let mut totals: BTreeMap<PathBuf, (u64, bool)> = BTreeMap::new();
    let mut files = 0_u64;
    let mut directories = 0_u64;
    let mut unreadable = 0_u64;

    #[cfg(target_os = "linux")]
    let mut seen_devices = HashSet::new();
    let walker = WalkDir::new(&root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if entry.path() != root
                && (root == Path::new("/") || cfg!(target_os = "linux"))
                && excluded(entry.path())
            {
                return false;
            }
            #[cfg(target_os = "linux")]
            {
                use std::os::unix::fs::MetadataExt;
                if let Ok(metadata) = entry.metadata() {
                    let device = metadata.dev();
                    let parent_device = entry
                        .path()
                        .parent()
                        .and_then(|parent| std::fs::metadata(parent).ok())
                        .map(|parent| parent.dev());
                    if entry.depth() == 0 {
                        seen_devices.insert(device);
                    } else if parent_device.is_some_and(|parent| parent != device)
                        && !seen_devices.insert(device)
                    {
                        return false;
                    }
                }
            }
            true
        });

    for next in walker {
        if cancelled.load(Ordering::Relaxed) {
            break;
        }
        let entry = match next {
            Ok(entry) => entry,
            Err(_) => {
                unreadable += 1;
                continue;
            }
        };
        let path = entry.path().to_path_buf();
        if entry.file_type().is_dir() {
            directories += 1;
            totals.entry(path.clone()).or_insert((0, true));
        } else if entry.file_type().is_file() {
            files += 1;
            let bytes = allocated_bytes(&entry);
            let mut parent = Some(path.as_path());
            while let Some(current) = parent {
                if !current.starts_with(&root) {
                    break;
                }
                let slot = totals
                    .entry(current.to_path_buf())
                    .or_insert((0, current == root));
                slot.0 = slot.0.saturating_add(bytes);
                if current == root {
                    break;
                }
                parent = current.parent();
            }
        }
        if (files + directories) % 2048 == 0 {
            let _ = app.emit(
                "scan:progress",
                ScanProgress {
                    files_seen: files,
                    directories_seen: directories,
                    unreadable,
                    elapsed_seconds: started.elapsed().as_secs_f64(),
                },
            );
        }
    }

    let items = totals
        .into_iter()
        .map(|(path, (bytes, is_directory))| {
            let name = if path == root {
                "/".to_string()
            } else {
                path.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string()
            };
            DirectorySize {
                path: path.to_string_lossy().to_string(),
                name,
                bytes,
                is_directory,
            }
        })
        .collect();

    Ok(ScanResult {
        root: root.to_string_lossy().to_string(),
        items,
        files_seen: files,
        directories_seen: directories,
        unreadable,
        cancelled: cancelled.load(Ordering::Relaxed),
        elapsed_seconds: started.elapsed().as_secs_f64(),
    })
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ScanControl::default())
        .invoke_handler(tauri::generate_handler![start_scan, cancel_scan])
        .run(tauri::generate_context!())
        .expect("failed to run Storage Map");
}
