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

/// The window the on-screen keyboard is typing for.
#[derive(Clone, Copy, Default)]
struct KeyboardTarget {
    hwnd: isize,
    /// Text is collected in the keyboard and sent in one go (see `reads_pad_itself`)
    compose: bool,
    /// The target was Start or Windows search, which closes as soon as it loses focus
    start: bool,
}

fn keyboard_target() -> &'static Mutex<KeyboardTarget> {
    static T: OnceLock<Mutex<KeyboardTarget>> = OnceLock::new();
    T.get_or_init(|| Mutex::new(KeyboardTarget::default()))
}

fn is_start(exe: &str) -> bool {
    matches!(exe, "searchhost.exe" | "searchapp.exe" | "startmenuexperiencehost.exe")
}

/// Settings, Start, search and Store apps read the controller themselves: the D-pad moves
/// their focus and B goes back, so the text box loses focus while you pick keys. For these
/// the keyboard takes focus itself, which stops them seeing the pad, and types on send.
fn reads_pad_itself(fg: &system::Foreground) -> bool {
    let path = fg.path.to_lowercase();
    is_start(&fg.exe)
        || matches!(fg.exe.as_str(), "applicationframehost.exe" | "systemsettings.exe" | "shellexperiencehost.exe")
        || path.contains("\\windowsapps\\")
        || path.contains("\\systemapps\\")
}

pub fn show_keyboard(app: &AppHandle) {
    open_keyboard(app, None);
}

/// Opens the keyboard for `target`, or for the window in front when None.
fn open_keyboard(app: &AppHandle, target: Option<isize>) {
    let Some(win) = app.get_webview_window("keyboard") else { return };
    let (overlay, game) = {
        let s = app.state::<SharedState>();
        let s = s.read();
        (s.overlay_visible, s.status.mode == "game")
    };
    let info = system::describe(target.unwrap_or_else(|| system::foreground().hwnd));
    let t = if overlay || own_window(app, info.hwnd) {
        KeyboardTarget::default()
    } else {
        // In a game the keyboard never takes focus, a fullscreen game would minimize
        let compose = !game && reads_pad_itself(&info);
        KeyboardTarget { hwnd: info.hwnd, compose, start: compose && is_start(&info.exe) }
    };
    *keyboard_target().lock() = t;

    let anchor = if overlay {
        app.get_webview_window("overlay").and_then(|w| hwnd_of(&w))
    } else {
        Some(info.hwnd).filter(|h| *h != 0)
    };
    let (mx, my, mw, mh) = system::monitor_rect(anchor);
    let width = ((mw as f32) * 0.62).clamp(720.0, 1600.0).min(mw as f32 - 32.0) as i32;
    // Room for the text strip above the keys when composing
    let height = (width as f32 * if t.compose { 0.47 } else { 0.4 }) as i32;
    let x = mx + (mw - width) / 2;
    let y = my + mh - height - (mh as f32 * 0.04) as i32;
    let _ = win.set_size(PhysicalSize::new(width as u32, height as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
    app.state::<SharedState>().write().keyboard_visible = true;
    if let Some(h) = hwnd_of(&win) {
        system::make_no_activate(h);
        system::set_no_activate(h, !t.compose);
        system::show_no_activate(h);
        if t.compose {
            system::focus_window(h);
        }
    }
    let _ = app.emit_to("keyboard", "keyboard-shown", serde_json::json!({ "compose": t.compose, "start": t.start }));
}

pub fn hide_keyboard(app: &AppHandle) {
    let t = std::mem::take(&mut *keyboard_target().lock());
    close_keyboard(app);
    // Cancelled while composing: give focus back to the app it was opened for
    if t.compose && !t.start && t.hwnd != 0 {
        system::focus_window(t.hwnd);
    }
}

fn close_keyboard(app: &AppHandle) {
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

/// Sends text composed in the keyboard to the app it was opened for, then closes it.
pub fn submit_keyboard(app: &AppHandle, text: String, enter: bool) {
    let t = std::mem::take(&mut *keyboard_target().lock());
    close_keyboard(app);
    std::thread::spawn(move || {
        if t.start {
            // Start closed when the keyboard took focus. Typing into a fresh Start searches
            crate::input::tap_names(&["Win"]);
            std::thread::sleep(std::time::Duration::from_millis(700));
        } else if t.hwnd != 0 {
            system::focus_window(t.hwnd);
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
        crate::input::type_text(&text);
        if enter {
            std::thread::sleep(std::time::Duration::from_millis(60));
            crate::input::tap_names(&["Enter"]);
        }
    });
}

/// The gamebar's keyboard button: closes the gamebar and opens the keyboard for the app
/// that was in front of it, instead of typing into the gamebar.
pub fn keyboard_from_overlay(app: &AppHandle) {
    let prev = *previous().lock();
    hide_overlay(app, true);
    open_keyboard(app, prev);
}

pub fn toggle_keyboard(app: &AppHandle) {
    let visible = app.state::<SharedState>().read().keyboard_visible;
    if visible {
        hide_keyboard(app);
    } else {
        show_keyboard(app);
    }
}
