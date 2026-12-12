//! Key names used in bindings, mapped to Windows virtual-key codes.
//! The same list is sent to the UI so the key picker and the engine never disagree.

use serde::Serialize;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct KeyDef {
    pub name: &'static str,
    pub vk: u16,
    pub group: &'static str,
    #[serde(skip)]
    pub extended: bool,
}

const fn k(name: &'static str, vk: u16, group: &'static str, extended: bool) -> KeyDef {
    KeyDef { name, vk, group, extended }
}

pub static KEYS: &[KeyDef] = &[
    // Modifiers
    k("Ctrl", 0x11, "Modifiers", false),
    k("Shift", 0x10, "Modifiers", false),
    k("Alt", 0x12, "Modifiers", false),
    k("Win", 0x5B, "Modifiers", true),
    k("RCtrl", 0xA3, "Modifiers", true),
    k("RShift", 0xA1, "Modifiers", false),
    k("RAlt", 0xA5, "Modifiers", true),
    // Editing and navigation
    k("Enter", 0x0D, "Editing", false),
    k("Esc", 0x1B, "Editing", false),
    k("Tab", 0x09, "Editing", false),
    k("Space", 0x20, "Editing", false),
    k("Backspace", 0x08, "Editing", false),
    k("Delete", 0x2E, "Editing", true),
    k("Insert", 0x2D, "Editing", true),
    k("Up", 0x26, "Navigation", true),
    k("Down", 0x28, "Navigation", true),
    k("Left", 0x25, "Navigation", true),
    k("Right", 0x27, "Navigation", true),
    k("Home", 0x24, "Navigation", true),
    k("End", 0x23, "Navigation", true),
    k("PageUp", 0x21, "Navigation", true),
    k("PageDown", 0x22, "Navigation", true),
    k("Menu", 0x5D, "Navigation", true),
    k("PrintScreen", 0x2C, "Navigation", true),
    k("CapsLock", 0x14, "Navigation", false),
    // Letters
    k("A", 0x41, "Letters", false), k("B", 0x42, "Letters", false), k("C", 0x43, "Letters", false),
    k("D", 0x44, "Letters", false), k("E", 0x45, "Letters", false), k("F", 0x46, "Letters", false),
    k("G", 0x47, "Letters", false), k("H", 0x48, "Letters", false), k("I", 0x49, "Letters", false),
    k("J", 0x4A, "Letters", false), k("K", 0x4B, "Letters", false), k("L", 0x4C, "Letters", false),
    k("M", 0x4D, "Letters", false), k("N", 0x4E, "Letters", false), k("O", 0x4F, "Letters", false),
    k("P", 0x50, "Letters", false), k("Q", 0x51, "Letters", false), k("R", 0x52, "Letters", false),
    k("S", 0x53, "Letters", false), k("T", 0x54, "Letters", false), k("U", 0x55, "Letters", false),
    k("V", 0x56, "Letters", false), k("W", 0x57, "Letters", false), k("X", 0x58, "Letters", false),
    k("Y", 0x59, "Letters", false), k("Z", 0x5A, "Letters", false),
    // Digits
    k("0", 0x30, "Digits", false), k("1", 0x31, "Digits", false), k("2", 0x32, "Digits", false),
    k("3", 0x33, "Digits", false), k("4", 0x34, "Digits", false), k("5", 0x35, "Digits", false),
    k("6", 0x36, "Digits", false), k("7", 0x37, "Digits", false), k("8", 0x38, "Digits", false),
    k("9", 0x39, "Digits", false),
    // Function keys
    k("F1", 0x70, "Function", false), k("F2", 0x71, "Function", false), k("F3", 0x72, "Function", false),
    k("F4", 0x73, "Function", false), k("F5", 0x74, "Function", false), k("F6", 0x75, "Function", false),
    k("F7", 0x76, "Function", false), k("F8", 0x77, "Function", false), k("F9", 0x78, "Function", false),
    k("F10", 0x79, "Function", false), k("F11", 0x7A, "Function", false), k("F12", 0x7B, "Function", false),
    // Symbols (US layout positions)
    k("-", 0xBD, "Symbols", false), k("=", 0xBB, "Symbols", false), k("[", 0xDB, "Symbols", false),
    k("]", 0xDD, "Symbols", false), k("\\", 0xDC, "Symbols", false), k(";", 0xBA, "Symbols", false),
    k("'", 0xDE, "Symbols", false), k(",", 0xBC, "Symbols", false), k(".", 0xBE, "Symbols", false),
    k("/", 0xBF, "Symbols", false), k("`", 0xC0, "Symbols", false),
    // Media and browser
    k("VolumeUp", 0xAF, "Media", true),
    k("VolumeDown", 0xAE, "Media", true),
    k("VolumeMute", 0xAD, "Media", true),
    k("MediaPlayPause", 0xB3, "Media", true),
    k("MediaNext", 0xB0, "Media", true),
    k("MediaPrev", 0xB1, "Media", true),
    k("MediaStop", 0xB2, "Media", true),
    k("BrowserBack", 0xA6, "Media", true),
    k("BrowserForward", 0xA7, "Media", true),
    k("BrowserRefresh", 0xA8, "Media", true),
    // Numpad
    k("Num0", 0x60, "Numpad", false), k("Num1", 0x61, "Numpad", false), k("Num2", 0x62, "Numpad", false),
    k("Num3", 0x63, "Numpad", false), k("Num4", 0x64, "Numpad", false), k("Num5", 0x65, "Numpad", false),
    k("Num6", 0x66, "Numpad", false), k("Num7", 0x67, "Numpad", false), k("Num8", 0x68, "Numpad", false),
    k("Num9", 0x69, "Numpad", false), k("Num*", 0x6A, "Numpad", false), k("Num+", 0x6B, "Numpad", false),
    k("Num-", 0x6D, "Numpad", false), k("Num.", 0x6E, "Numpad", false), k("Num/", 0x6F, "Numpad", true),
];

pub fn find(name: &str) -> Option<&'static KeyDef> {
    KEYS.iter().find(|k| k.name.eq_ignore_ascii_case(name))
}

pub fn find_vk(vk: u16) -> Option<&'static KeyDef> {
    KEYS.iter().find(|k| k.vk == vk)
}
