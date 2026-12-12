//! Synthetic keyboard and mouse input through SendInput.

use crate::config::MouseButton;
use crate::keys;
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
};

fn send(inputs: &[INPUT]) {
    if inputs.is_empty() {
        return;
    }
    unsafe {
        SendInput(inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn key_input(vk: u16, up: bool) -> INPUT {
    let def = keys::find_vk(vk);
    let extended = def.map(|d| d.extended).unwrap_or(false);
    let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    if extended {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 },
        },
    }
}

/// Resolves key names to virtual-key codes, skipping unknown names.
pub fn resolve(names: &[String]) -> Vec<u16> {
    names.iter().filter_map(|n| keys::find(n).map(|k| k.vk)).collect()
}

pub fn keys_down(vks: &[u16]) {
    let v: Vec<INPUT> = vks.iter().map(|vk| key_input(*vk, false)).collect();
    send(&v);
}

pub fn keys_up(vks: &[u16]) {
    let v: Vec<INPUT> = vks.iter().rev().map(|vk| key_input(*vk, true)).collect();
    send(&v);
}

pub fn keys_tap(vks: &[u16]) {
    let mut v: Vec<INPUT> = vks.iter().map(|vk| key_input(*vk, false)).collect();
    v.extend(vks.iter().rev().map(|vk| key_input(*vk, true)));
    send(&v);
}

pub fn tap_names(names: &[&str]) {
    let owned: Vec<String> = names.iter().map(|s| s.to_string()).collect();
    keys_tap(&resolve(&owned));
}

/// Types text as Unicode characters, independent of keyboard layout.
pub fn type_text(text: &str) {
    let mut v = Vec::new();
    for ch in text.chars() {
        if ch == '\n' {
            v.push(key_input(0x0D, false));
            v.push(key_input(0x0D, true));
            continue;
        }
        let mut buf = [0u16; 2];
        for unit in ch.encode_utf16(&mut buf).iter() {
            for up in [false, true] {
                let mut flags = KEYEVENTF_UNICODE;
                if up {
                    flags |= KEYEVENTF_KEYUP;
                }
                v.push(INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: *unit, dwFlags: flags, time: 0, dwExtraInfo: 0 },
                    },
                });
            }
        }
    }
    send(&v);
}

fn mouse_input(dx: i32, dy: i32, data: i32, flags: MOUSE_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT { dx, dy, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: 0 },
        },
    }
}

pub fn cursor_pos() -> (i32, i32) {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
    }
    (p.x, p.y)
}

/// Moves the cursor to an absolute position on the virtual desktop. Absolute moves skip
/// Windows pointer acceleration, so the stick response stays exactly as configured.
pub fn move_to(x: i32, y: i32) {
    unsafe {
        let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1);
        let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1);
        let x = x.clamp(vx, vx + vw - 1);
        let y = y.clamp(vy, vy + vh - 1);
        let nx = (((x - vx) as f64 + 0.5) * 65535.0 / vw as f64) as i32;
        let ny = (((y - vy) as f64 + 0.5) * 65535.0 / vh as f64) as i32;
        send(&[mouse_input(nx, ny, 0, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)]);
    }
}

pub fn mouse_button(button: MouseButton, down: bool) {
    let (flags, data) = match (button, down) {
        (MouseButton::Left, true) => (MOUSEEVENTF_LEFTDOWN, 0),
        (MouseButton::Left, false) => (MOUSEEVENTF_LEFTUP, 0),
        (MouseButton::Right, true) => (MOUSEEVENTF_RIGHTDOWN, 0),
        (MouseButton::Right, false) => (MOUSEEVENTF_RIGHTUP, 0),
        (MouseButton::Middle, true) => (MOUSEEVENTF_MIDDLEDOWN, 0),
        (MouseButton::Middle, false) => (MOUSEEVENTF_MIDDLEUP, 0),
        (MouseButton::Back, true) => (MOUSEEVENTF_XDOWN, 1),
        (MouseButton::Back, false) => (MOUSEEVENTF_XUP, 1),
        (MouseButton::Forward, true) => (MOUSEEVENTF_XDOWN, 2),
        (MouseButton::Forward, false) => (MOUSEEVENTF_XUP, 2),
    };
    send(&[mouse_input(0, 0, data, flags)]);
}

pub fn scroll(delta: i32, horizontal: bool) {
    if delta == 0 {
        return;
    }
    let flags = if horizontal { MOUSEEVENTF_HWHEEL } else { MOUSEEVENTF_WHEEL };
    send(&[mouse_input(0, 0, delta, flags)]);
}

/// An empty input event. Windows only lets the process that produced the last input
/// bring a window to the foreground, so this is sent right before focusing the overlay.
pub fn nudge() {
    send(&[mouse_input(0, 0, 0, MOUSE_EVENT_FLAGS(0))]);
}
