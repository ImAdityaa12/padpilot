//! Showing and hiding the overlay and on-screen keyboard windows.

use crate::engine::SharedState;
use crate::system;
use parking_lot::Mutex;
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

/// The window that was in front before the overlay opened, so focus can go back to it.
fn previous() -> &'static Mutex<Option<isize>> {
    static P: OnceLock<Mutex<Option<isize>>> = OnceLock::new();
    P.get_or_init(|| Mutex::new(None))
}

fn hwnd_of(w: &WebviewWindow) -> Option<isize> {
    w.hwnd().ok().map(|h| h.0 as isize)
}

fn own_window(app: &AppHandle, hwnd: isize) -> bool {
    app.webview_windows().values().any(|w| hwnd_of(w) == Some(hwnd))
}

pub fn show_overlay(app: &AppHandle, page: Option<String>) {
    let Some(win) = app.get_webview_window("overlay") else { return };
    let shared = app.state::<SharedState>();
    let fg = system::foreground();
    if fg.hwnd != 0 && !own_window(app, fg.hwnd) {
        *previous().lock() = Some(fg.hwnd);
    }
    let (x, y, w, h) = system::monitor_rect(if fg.hwnd != 0 { Some(fg.hwnd) } else { None });
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
    shared.write().overlay_visible = true;
    let _ = win.show();
    let _ = win.set_always_on_top(true);
    if let Some(hwnd) = hwnd_of(&win) {
        system::focus_window(hwnd);
    }
    let _ = win.set_focus();
    let _ = app.emit_to("overlay", "overlay-shown", page);
}

pub fn hide_overlay(app: &AppHandle, restore_focus: bool) {
    let Some(win) = app.get_webview_window("overlay") else { return };
    let shared = app.state::<SharedState>();
    let keyboard = shared.read().keyboard_visible;
    if keyboard {
        hide_keyboard(app);
    }
    shared.write().overlay_visible = false;
    let _ = app.emit_to("overlay", "overlay-hidden", ());
    let _ = win.hide();
    if restore_focus {
        if let Some(h) = previous().lock().take() {
            system::focus_window(h);
        }
    }
}

pub fn toggle_overlay(app: &AppHandle) {
    let visible = app.state::<SharedState>().read().overlay_visible;
    if visible {
        hide_overlay(app, true);
    } else {
        show_overlay(app, None);
    }
}

pub fn setup_keyboard(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("keyboard") {
        if let Some(h) = hwnd_of(&win) {
            system::make_no_activate(h);
        }
    }
}

pub fn show_keyboard(app: &AppHandle) {
    let Some(win) = app.get_webview_window("keyboard") else { return };
    let overlay = app.state::<SharedState>().read().overlay_visible;
    let anchor = if overlay {
        app.get_webview_window("overlay").and_then(|w| hwnd_of(&w))
    } else {
        Some(system::foreground().hwnd).filter(|h| *h != 0)
    };
    let (mx, my, mw, mh) = system::monitor_rect(anchor);
    let width = ((mw as f32) * 0.62).clamp(720.0, 1600.0).min(mw as f32 - 32.0) as i32;
    let height = (width as f32 * 0.4) as i32;
    let x = mx + (mw - width) / 2;
    let y = my + mh - height - (mh as f32 * 0.04) as i32;
    let _ = win.set_size(PhysicalSize::new(width as u32, height as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
    app.state::<SharedState>().write().keyboard_visible = true;
    if let Some(h) = hwnd_of(&win) {
        system::make_no_activate(h);
        system::show_no_activate(h);
    }
    let _ = app.emit_to("keyboard", "keyboard-shown", ());
}

pub fn hide_keyboard(app: &AppHandle) {
    let Some(win) = app.get_webview_window("keyboard") else { return };
    app.state::<SharedState>().write().keyboard_visible = false;
    match hwnd_of(&win) {
        Some(h) => system::hide_native(h),
        None => {
            let _ = win.hide();
        }
    }
    let _ = app.emit_to("overlay", "keyboard-hidden", ());
}

pub fn toggle_keyboard(app: &AppHandle) {
    let visible = app.state::<SharedState>().read().keyboard_visible;
    if visible {
        hide_keyboard(app);
    } else {
        show_keyboard(app);
    }
}
