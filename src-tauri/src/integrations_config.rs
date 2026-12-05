//! `<app config dir>/integrations.json`: the user's own API keys and client
//! IDs for integrations (Hevy, Spotify, …).
//!
//! Keys live here instead of in the build's env so release builds carry none
//! of the developer's keys, and every user brings their own. The file never
//! leaves the machine: it isn't synced and isn't in localStorage. Users can
//! edit it in Settings (form or JSON editor) or in any text editor.

use std::fs;
use std::io::Write;
use std::path::PathBuf;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const FILE_NAME: &str = "integrations.json";
/// Far larger than any real config; stops a stray paste from bloating it.
const MAX_BYTES: usize = 256 * 1024;

const TEMPLATE: &str = r#"{
  "version": 1,
  "hevy": {
    "apiKey": ""
  },
  "spotify": {
    "clientId": ""
  }
}
"#;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrationsConfigFile {
    pub path: String,
    pub text: String,
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(FILE_NAME))
}

/// Only the signed-in OS user can read it: it holds API keys.
#[cfg(unix)]
fn restrict_permissions(path: &PathBuf) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn restrict_permissions(_path: &PathBuf) -> Result<(), String> {
    // Files under the per-user AppData folder are already private to the user.
    Ok(())
}

/// Writes through a temp file and a rename, so a crash mid-write never leaves
/// a half-written config behind.
fn write_atomically(path: &PathBuf, text: &str) -> Result<(), String> {
    let tmp = path.with_extension("json.tmp");
    {
        let mut file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        file.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }
    restrict_permissions(&tmp)?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// Returns the file's raw text (the frontend parses it, so a hand-edit with a
/// typo shows up as an error to fix rather than being silently replaced).
/// Creates the file from the template on first use.
#[tauri::command]
pub fn read_integrations_config(app: AppHandle) -> Result<IntegrationsConfigFile, String> {
    let path = config_path(&app)?;
    if !path.exists() {
        write_atomically(&path, TEMPLATE)?;
    }
    let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    Ok(IntegrationsConfigFile {
        path: path.to_string_lossy().into_owned(),
        text,
    })
}

/// Saves the whole file. Refuses anything that isn't a JSON object, so the
/// app can't write a config it can't read back.
#[tauri::command]
pub fn write_integrations_config(app: AppHandle, text: String) -> Result<(), String> {
    if text.len() > MAX_BYTES {
        return Err("integrations.json is too large.".into());
    }
    let value: Value =
        serde_json::from_str(&text).map_err(|e| format!("Invalid JSON: {e}"))?;
    if !value.is_object() {
        return Err("integrations.json must be a JSON object.".into());
    }
    let path = config_path(&app)?;
    let mut out = text;
    if !out.ends_with('\n') {
        out.push('\n');
    }
    write_atomically(&path, &out)
}

/// Shows the file in Finder / Explorer so it can be opened in any editor.
#[tauri::command]
pub fn reveal_integrations_config(app: AppHandle) -> Result<(), String> {
    let path = config_path(&app)?;
    if !path.exists() {
        write_atomically(&path, TEMPLATE)?;
    }
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|e| e.to_string())
}
