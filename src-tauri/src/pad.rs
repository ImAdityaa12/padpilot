//! XInput controller reading. Uses the hidden XInputGetStateEx (ordinal 100) so the
//! Guide / Home button is visible, falling back to the public XInputGetState.

use crate::config::Button;
use serde::Serialize;
use windows::Win32::Foundation::HMODULE;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::UI::Input::XboxController::*;
use windows::core::{PCSTR, w};

type GetStateFn = unsafe extern "system" fn(u32, *mut XINPUT_STATE) -> u32;

pub const GUIDE_BIT: u16 = 0x0400;

#[derive(Debug, Clone, Copy, Default, Serialize)]
pub struct PadState {
    pub connected: bool,
    pub buttons: u32,
    /// -1..1, up is positive
    pub lx: f32,
    pub ly: f32,
    pub rx: f32,
    pub ry: f32,
    /// 0..1
    pub lt: f32,
    pub rt: f32,
}

impl PadState {
    pub fn down(&self, b: Button) -> bool {
        self.buttons & (1 << b.index()) != 0
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Battery {
    /// "wired", "alkaline", "nimh", "unknown", "disconnected"
    pub kind: String,
    /// "empty", "low", "medium", "full"
    pub level: String,
}

pub struct Pad {
    get_state: Option<GetStateFn>,
    has_guide: bool,
    slot: Option<u32>,
    last_scan: std::time::Instant,
}

const TRIGGER_THRESHOLD: f32 = 0.35;

impl Pad {
    pub fn new() -> Self {
        let mut get_state: Option<GetStateFn> = None;
        let mut has_guide = false;
        unsafe {
            for dll in [w!("xinput1_4.dll"), w!("xinput1_3.dll")] {
                if let Ok(module) = LoadLibraryW(dll) {
                    if let Some(f) = load_ordinal(module, 100) {
                        get_state = Some(std::mem::transmute::<_, GetStateFn>(f));
                        has_guide = true;
                        break;
                    }
                }
            }
        }
        Self { get_state, has_guide, slot: None, last_scan: std::time::Instant::now() - std::time::Duration::from_secs(10) }
    }

    pub fn has_guide(&self) -> bool {
        self.has_guide
    }

    fn raw(&self, slot: u32) -> Option<XINPUT_STATE> {
        let mut st = XINPUT_STATE::default();
        let res = unsafe {
            match self.get_state {
                Some(f) => f(slot, &mut st),
                None => XInputGetState(slot, &mut st),
            }
        };
        if res == 0 { Some(st) } else { None }
    }

    pub fn slot(&self) -> Option<u32> {
        self.slot
    }

    pub fn poll(&mut self) -> PadState {
        if let Some(slot) = self.slot {
            if let Some(st) = self.raw(slot) {
                return convert(&st);
            }
            self.slot = None;
        }
        // Probing empty slots is slow, so only rescan once a second
        if self.last_scan.elapsed().as_millis() >= 1000 {
            self.last_scan = std::time::Instant::now();
            for slot in 0..4 {
                if let Some(st) = self.raw(slot) {
                    self.slot = Some(slot);
                    return convert(&st);
                }
            }
        }
        PadState::default()
    }

    pub fn battery(&self) -> Battery {
        let Some(slot) = self.slot else {
            return Battery { kind: "disconnected".into(), level: "empty".into() };
        };
        let mut info = XINPUT_BATTERY_INFORMATION::default();
        let res = unsafe { XInputGetBatteryInformation(slot, BATTERY_DEVTYPE_GAMEPAD, &mut info) };
        if res != 0 {
            return Battery { kind: "unknown".into(), level: "full".into() };
        }
        let kind = match info.BatteryType {
            BATTERY_TYPE_WIRED => "wired",
            BATTERY_TYPE_ALKALINE => "alkaline",
            BATTERY_TYPE_NIMH => "nimh",
            BATTERY_TYPE_DISCONNECTED => "disconnected",
            _ => "unknown",
        };
        let level = match info.BatteryLevel {
            BATTERY_LEVEL_EMPTY => "empty",
            BATTERY_LEVEL_LOW => "low",
            BATTERY_LEVEL_MEDIUM => "medium",
            _ => "full",
        };
        Battery { kind: kind.into(), level: level.into() }
    }

}

unsafe fn load_ordinal(module: HMODULE, ordinal: u16) -> Option<unsafe extern "system" fn() -> isize> {
    unsafe { GetProcAddress(module, PCSTR(ordinal as usize as *const u8)) }
}

fn axis(v: i16) -> f32 {
    if v < 0 { v as f32 / 32768.0 } else { v as f32 / 32767.0 }
}

fn convert(st: &XINPUT_STATE) -> PadState {
    let g = &st.Gamepad;
    let wb = g.wButtons.0;
    let lt = g.bLeftTrigger as f32 / 255.0;
    let rt = g.bRightTrigger as f32 / 255.0;
    let pairs: [(u16, Button); 15] = [
        (XINPUT_GAMEPAD_A.0, Button::A),
        (XINPUT_GAMEPAD_B.0, Button::B),
        (XINPUT_GAMEPAD_X.0, Button::X),
        (XINPUT_GAMEPAD_Y.0, Button::Y),
        (XINPUT_GAMEPAD_LEFT_SHOULDER.0, Button::LB),
        (XINPUT_GAMEPAD_RIGHT_SHOULDER.0, Button::RB),
        (XINPUT_GAMEPAD_BACK.0, Button::View),
        (XINPUT_GAMEPAD_START.0, Button::Menu),
        (XINPUT_GAMEPAD_LEFT_THUMB.0, Button::LS),
        (XINPUT_GAMEPAD_RIGHT_THUMB.0, Button::RS),
        (XINPUT_GAMEPAD_DPAD_UP.0, Button::Up),
        (XINPUT_GAMEPAD_DPAD_DOWN.0, Button::Down),
        (XINPUT_GAMEPAD_DPAD_LEFT.0, Button::Left),
        (XINPUT_GAMEPAD_DPAD_RIGHT.0, Button::Right),
        (GUIDE_BIT, Button::Guide),
    ];
    let mut buttons = 0u32;
    for (bit, b) in pairs {
        if wb & bit != 0 {
            buttons |= 1 << b.index();
        }
    }
    if lt > TRIGGER_THRESHOLD {
        buttons |= 1 << Button::LT.index();
    }
    if rt > TRIGGER_THRESHOLD {
        buttons |= 1 << Button::RT.index();
    }
    PadState {
        connected: true,
        buttons,
        lx: axis(g.sThumbLX),
        ly: axis(g.sThumbLY),
        rx: axis(g.sThumbRX),
        ry: axis(g.sThumbRY),
        lt,
        rt,
    }
}

/// Applies a radial deadzone and rescales so movement starts smoothly at the edge.
pub fn deadzone(x: f32, y: f32, dz: f32) -> (f32, f32, f32) {
    let mag = (x * x + y * y).sqrt();
    if mag <= dz {
        return (0.0, 0.0, 0.0);
    }
    let scaled = ((mag - dz) / (1.0 - dz)).min(1.0);
    (x / mag * scaled, y / mag * scaled, scaled)
}
