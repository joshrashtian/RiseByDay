//! First-run welcome window.
//!
//! The main window starts hidden (`"visible": false` in tauri.conf.json). On
//! launch we open a small "welcome" window instead; when the user finishes it
//! calls `finish_welcome`, which reveals the main window and closes this one.
//!
//! DEV: `ALWAYS_SHOW_WELCOME` forces the window on every launch so the flow can
//! be designed. Before beta, replace it with a "welcome done" check.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const LABEL: &str = "welcome";
const MAIN_LABEL: &str = "main";

/// Show the welcome flow on every launch (development only).
const ALWAYS_SHOW_WELCOME: bool = true;

/// Called from `setup`: opens the welcome window, or shows the main window
/// directly when the welcome flow should be skipped.
pub fn open_on_launch(app: &AppHandle) -> tauri::Result<()> {
    if !ALWAYS_SHOW_WELCOME {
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

/// Reveals the main window and closes the welcome window.
#[tauri::command]
pub fn finish_welcome(app: AppHandle) -> Result<(), String> {
    show_main(&app).map_err(|e| e.to_string())?;
    if let Some(win) = app.get_webview_window(LABEL) {
        win.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}
