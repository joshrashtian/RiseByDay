//! First-run welcome window.
//!
//! The main window starts hidden (`"visible": false` in tauri.conf.json). On
//! the first launch we open a small "welcome" window instead; when the user
//! finishes it calls `finish_welcome`, which reveals the main window, closes
//! this one and leaves a marker file so later launches go straight to the app.
//!
//! DEV: run with `RISEBYDAY_WELCOME=1` to open the flow anyway (debug builds).

use std::{fs, path::PathBuf};

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const LABEL: &str = "welcome";
const MAIN_LABEL: &str = "main";

/// Empty file in the app config dir; it exists once the flow has been finished.
const DONE_MARKER: &str = "welcome-done";

fn done_marker(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join(DONE_MARKER))
}

fn should_show(app: &AppHandle) -> bool {
    if cfg!(debug_assertions) && std::env::var_os("RISEBYDAY_WELCOME").is_some() {
        return true;
    }
    !done_marker(app).is_ok_and(|path| path.exists())
}

fn mark_done(app: &AppHandle) -> tauri::Result<()> {
    let path = done_marker(app)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    fs::write(path, "")?;
    Ok(())
}

/// Called from `setup`: opens the welcome window, or shows the main window
/// directly when the welcome flow has already been finished.
pub fn open_on_launch(app: &AppHandle) -> tauri::Result<()> {
    if !should_show(app) {
        show_main(app)?;
        return Ok(());
    }

    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html#/welcome".into()))
        .title("Welcome to RiseByDay")
        .inner_size(600.0, 580.0)
        .resizable(false)
        .maximizable(false)
        .center()
        .focused(true);
    // Same borderless look as the main window (macOS only APIs).
    #[cfg(target_os = "macos")]
    let builder = builder
        .hidden_title(true)
        .title_bar_style(tauri::TitleBarStyle::Overlay);
    let win = builder.build()?;

    // Closing the welcome window before finishing would leave the app running
    // with no visible window, so quit instead. After `finish_welcome` the main
    // window is visible and this is a no-op.
    let app_handle = app.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            let main_visible = app_handle
                .get_webview_window(MAIN_LABEL)
                .and_then(|w| w.is_visible().ok())
                .unwrap_or(false);
            if !main_visible {
                app_handle.exit(0);
            }
        }
    });

    Ok(())
}

fn show_main(app: &AppHandle) -> tauri::Result<()> {
    if let Some(main) = app.get_webview_window(MAIN_LABEL) {
        main.show()?;
        main.set_focus()?;
    }
    Ok(())
}

/// Records that the flow is done, reveals the main window and closes the
/// welcome window.
#[tauri::command]
pub fn finish_welcome(app: AppHandle) -> Result<(), String> {
    // Not fatal: without the marker the flow just shows again next launch.
    if let Err(e) = mark_done(&app) {
        eprintln!("could not save welcome marker: {e}");
    }
    show_main(&app).map_err(|e| e.to_string())?;
    if let Some(win) = app.get_webview_window(LABEL) {
        win.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}
