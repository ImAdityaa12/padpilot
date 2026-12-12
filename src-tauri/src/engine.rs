//! The controller loop: reads the pad, picks the profile for the window in front,
//! turns sticks and buttons into mouse and keyboard input, and drives the overlay.

use crate::config::*;
use crate::input;
use crate::pad::{self, Pad, PadState};
use crate::system;
use parking_lot::RwLock;
use serde::Serialize;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Status {
    pub connected: bool,
    pub has_guide: bool,
    pub mode: String,
    pub profile_id: String,
    pub profile_name: String,
    pub foreground_exe: String,
    pub paused: bool,
    pub elevated: bool,
}

pub struct Shared {
    pub config: Config,
    pub config_rev: u64,
    pub overlay_visible: bool,
    pub keyboard_visible: bool,
    pub paused: bool,
    /// Lowercased install folders of detected games, used to spot a running game
    pub game_dirs: Vec<String>,
    pub status: Status,
    /// Set by the UI while it records a button combination, so presses are not acted on
    pub capturing: bool,
    pub pad_slot: Option<u32>,
    /// Set by the UI to flip between desktop and game mode
    pub request_toggle_mode: bool,
}

pub type SharedState = Arc<RwLock<Shared>>;

impl Shared {
    pub fn new(config: Config) -> Self {
        Self {
            config,
            config_rev: 1,
            overlay_visible: false,
            keyboard_visible: false,
            paused: false,
            game_dirs: vec![],
            status: Status {
                connected: false,
                has_guide: false,
                mode: "desktop".into(),
                profile_id: "desktop".into(),
                profile_name: "Desktop".into(),
                foreground_exe: String::new(),
                paused: false,
                elevated: system::is_elevated(),
            },
            capturing: false,
            pad_slot: None,
            request_toggle_mode: false,
        }
    }
}

pub fn rumble_pulse(slot: Option<u32>, strength: f32, ms: u64) {
    let Some(slot) = slot else { return };
    std::thread::spawn(move || {
        use windows::Win32::UI::Input::XboxController::{XINPUT_VIBRATION, XInputSetState};
        let s = (strength.clamp(0.0, 1.0) * 65535.0) as u16;
        unsafe {
            let mut v = XINPUT_VIBRATION { wLeftMotorSpeed: s, wRightMotorSpeed: s };
            XInputSetState(slot, &mut v);
            std::thread::sleep(Duration::from_millis(ms));
            let mut off = XINPUT_VIBRATION::default();
            XInputSetState(slot, &mut off);
        }
    });
}

/// An action that is currently held down and must be released later.
#[derive(Clone)]
enum Held {
    Keys(Vec<u16>),
    Mouse(MouseButton),
    Precision,
    Turbo,
    Scroll(i32, bool),
}

#[derive(Default, Clone)]
struct BtnState {
    down_at: Option<Instant>,
    /// A chord or long press already used this press, so the single action is skipped
    consumed: bool,
    held: Option<(Held, bool)>,
    repeat_at: Option<Instant>,
    pending_tap: Option<Instant>,
}

struct ChordState {
    buttons: Vec<Button>,
    held: Option<Held>,
}

/// The Windows folder, lowercase with a trailing backslash, e.g. `c:\windows\`.
fn windows_dir() -> &'static str {
    static DIR: std::sync::LazyLock<String> = std::sync::LazyLock::new(|| {
        let mut d = std::env::var("WINDIR").unwrap_or_else(|_| r"C:\Windows".into()).to_lowercase();
        if !d.ends_with('\\') {
            d.push('\\');
        }
        d
    });
    &DIR
}

const NAV_DIRS: [(Button, &str); 4] = [(Button::Up, "up"), (Button::Down, "down"), (Button::Left, "left"), (Button::Right, "right")];

pub struct Engine {
    app: AppHandle,
    shared: SharedState,
    pad: Pad,
    config: Config,
    config_rev: u64,
    profile: Profile,
    prev: PadState,
    btn: Vec<BtnState>,
    chords: Vec<ChordState>,
    precision: bool,
    turbo: bool,
    frac: (f64, f64),
    scroll_acc: (f64, f64),
    stick_keys: [Option<u16>; 8],
    forced: Option<(String, ProfileKind)>,
    last_fg_check: Instant,
    fg_exe: String,
    nav_dir: Option<(&'static str, Instant)>,
    nav_scroll_acc: f32,
    last_pad_emit: Instant,
    ui_mode_prev: bool,
}

impl Engine {
    pub fn new(app: AppHandle, shared: SharedState) -> Self {
        let config = shared.read().config.clone();
        let profile = config.profile_of_kind(ProfileKind::Desktop).clone();
        Self {
            app,
            shared,
            pad: Pad::new(),
            config_rev: 0,
            config,
            profile,
            prev: PadState::default(),
            btn: vec![BtnState::default(); Button::ALL.len()],
            chords: vec![],
            precision: false,
            turbo: false,
            frac: (0.0, 0.0),
            scroll_acc: (0.0, 0.0),
            stick_keys: [None; 8],
            forced: None,
            last_fg_check: Instant::now() - Duration::from_secs(5),
            fg_exe: String::new(),
            nav_dir: None,
            nav_scroll_acc: 0.0,
            last_pad_emit: Instant::now(),
            ui_mode_prev: false,
        }
    }

    pub fn run(mut self) {
        let tick = Duration::from_millis(8);
        let mut last = Instant::now();
        loop {
            let started = Instant::now();
            let dt = started.duration_since(last).as_secs_f64().min(0.05);
            last = started;
            self.step(dt);
            let spent = started.elapsed();
            let wait = if self.prev.connected { tick } else { Duration::from_millis(100) };
            if spent < wait {
                std::thread::sleep(wait - spent);
            }
        }
    }

    fn step(&mut self, dt: f64) {
        self.sync_config();
        let state = self.pad.poll();
        let was_connected = self.prev.connected;
        if state.connected != was_connected {
            if !state.connected {
                self.release_all();
            }
            self.shared.write().pad_slot = self.pad.slot();
            self.update_status(|s| s.connected = state.connected);
            if state.connected && self.config.settings.vibration {
                rumble_pulse(self.pad.slot(), 0.35, 120);
            }
        }
        if !state.connected {
            self.prev = state;
            return;
        }

        let toggle = std::mem::take(&mut self.shared.write().request_toggle_mode);
        if toggle {
            self.toggle_mode_for(self.fg_exe.clone());
        }
        let (overlay, keyboard, paused, capturing) = {
            let s = self.shared.read();
            (s.overlay_visible, s.keyboard_visible, s.paused, s.capturing)
        };
        let ui_mode = overlay || keyboard;

        // Overlay toggle works in every mode
        if self.overlay_toggle_pressed(&state) {
            crate::windows::toggle_overlay(&self.app);
            self.release_all();
            self.prev = state;
            return;
        }

        if ui_mode != self.ui_mode_prev {
            self.release_all();
            self.nav_dir = None;
            self.ui_mode_prev = ui_mode;
        }

        if ui_mode {
            self.emit_pad(&state, overlay);
            if !capturing {
                self.ui_nav(&state, if keyboard { "keyboard" } else { "overlay" });
            }
        } else {
            if self.last_fg_check.elapsed() >= Duration::from_millis(400) {
                self.last_fg_check = Instant::now();
                self.pick_profile();
            }
            if !paused {
                self.sticks(&state, dt);
                self.buttons(&state);
            }
        }
        self.prev = state;
    }

    fn sync_config(&mut self) {
        let s = self.shared.read();
        if s.config_rev != self.config_rev {
            self.config = s.config.clone();
            self.config_rev = s.config_rev;
            drop(s);
            // Re-resolve the active profile from the new config
            let id = self.profile.id.clone();
            let p = self.config.profiles.iter().find(|p| p.id == id).cloned();
            self.release_all();
            match p {
                Some(p) => self.set_profile(p),
                None => self.set_profile(self.config.profile_of_kind(ProfileKind::Desktop).clone()),
            }
        }
    }

    fn update_status(&self, f: impl FnOnce(&mut Status)) {
        let snapshot = {
            let mut s = self.shared.write();
            let before = s.status.clone();
            f(&mut s.status);
            s.status.paused = s.paused;
            if s.status == before {
                return;
            }
            s.status.clone()
        };
        let _ = self.app.emit("status", snapshot);
    }

    fn set_profile(&mut self, p: Profile) {
        self.chords = p
            .bindings
            .iter()
            .filter(|b| b.buttons.len() >= 2)
            .map(|b| ChordState { buttons: b.buttons.clone(), held: None })
            .collect();
        let mode = match p.kind {
            ProfileKind::Desktop => "desktop",
            ProfileKind::Game => "game",
            ProfileKind::App => "app",
        };
        let (id, name) = (p.id.clone(), p.name.clone());
        self.profile = p;
        let fg = self.fg_exe.clone();
        let guide = self.pad.has_guide();
        self.update_status(|s| {
            s.mode = mode.into();
            s.profile_id = id;
            s.profile_name = name;
            s.foreground_exe = fg;
            s.has_guide = guide;
        });
    }

    // ---------- Profile selection ----------

    fn pick_profile(&mut self) {
        let fg = system::foreground();
        if fg.exe.is_empty() || fg.exe == "padpilot.exe" {
            return;
        }
        self.fg_exe = fg.exe.clone();
        if let Some((exe, _)) = &self.forced {
            if *exe != fg.exe {
                self.forced = None;
            }
        }
        let cfg = &self.config;
        let target = if let Some((_, kind)) = &self.forced {
            cfg.profile_of_kind(*kind).clone()
        } else if let Some(p) = cfg
            .profiles
            .iter()
            .find(|p| p.kind != ProfileKind::Desktop && p.match_exe.iter().any(|m| m.eq_ignore_ascii_case(&fg.exe)))
        {
            p.clone()
        } else if cfg.settings.auto_game_mode && self.looks_like_game(&fg) {
            cfg.profile_of_kind(ProfileKind::Game).clone()
        } else {
            cfg.profile_of_kind(ProfileKind::Desktop).clone()
        };
        if target.id != self.profile.id {
            self.release_all();
            let to_game = target.kind == ProfileKind::Game;
            self.set_profile(target);
            if self.config.settings.vibration {
                rumble_pulse(self.pad.slot(), if to_game { 0.25 } else { 0.4 }, 90);
            }
        } else {
            let exe = fg.exe.clone();
            self.update_status(|s| s.foreground_exe = exe);
        }
    }

    fn looks_like_game(&self, fg: &system::Foreground) -> bool {
        let s = &self.config.settings;
        if s.game_exes.iter().any(|e| e.eq_ignore_ascii_case(&fg.exe)) {
            return true;
        }
        let path = fg.path.to_lowercase();
        // Settings, the lock screen, Start, search and other parts of Windows are never games
        if path.starts_with(windows_dir()) {
            return false;
        }
        if !path.is_empty() && self.shared.read().game_dirs.iter().any(|d| !d.is_empty() && path.starts_with(d.as_str())) {
            return true;
        }
        s.fullscreen_is_game && fg.fullscreen && !s.fullscreen_exclude.iter().any(|e| e.eq_ignore_ascii_case(&fg.exe))
    }

    fn toggle_mode(&mut self) {
        let fg = system::foreground();
        self.toggle_mode_for(fg.exe);
    }

    fn toggle_mode_for(&mut self, exe: String) {
        let next = if self.profile.kind == ProfileKind::Game { ProfileKind::Desktop } else { ProfileKind::Game };
        self.forced = Some((exe.clone(), next));
        self.fg_exe = exe;
        self.release_all();
        let p = self.config.profile_of_kind(next).clone();
        self.set_profile(p);
        if self.config.settings.vibration {
            rumble_pulse(self.pad.slot(), 0.5, 140);
        }
    }

    // ---------- Overlay toggle ----------

    fn overlay_toggle_pressed(&mut self, st: &PadState) -> bool {
        let pressed = |b: Button| st.down(b) && !self.prev.down(b);
        let guide = self.config.settings.overlay_button == OverlayButton::Guide && pressed(Button::Guide);
        let both = st.down(Button::View) && st.down(Button::Menu);
        let chord = both && !(self.prev.down(Button::View) && self.prev.down(Button::Menu));
        if chord {
            // View and Menu are part of this chord, so their own actions must not fire
            self.btn[Button::View.index()].consumed = true;
            self.btn[Button::Menu.index()].consumed = true;
        }
        guide || chord
    }

    // ---------- UI navigation ----------

    fn emit_to(&self, label: &str, event: &str, payload: impl Serialize + Clone) {
        let _ = self.app.emit_to(label, event, payload);
    }

    fn emit_pad(&mut self, st: &PadState, overlay: bool) {
        if overlay && self.last_pad_emit.elapsed() >= Duration::from_millis(33) {
            self.last_pad_emit = Instant::now();
            self.emit_to("overlay", "pad", *st);
        }
    }

    fn ui_nav(&mut self, st: &PadState, target: &str) {
        let pressed = |b: Button| st.down(b) && !self.prev.down(b);
        let names: [(Button, &str); 12] = [
            (Button::A, "accept"),
            (Button::B, "back"),
            (Button::X, "x"),
            (Button::Y, "y"),
            (Button::LB, "lb"),
            (Button::RB, "rb"),
            (Button::LT, "lt"),
            (Button::RT, "rt"),
            (Button::Menu, "menu"),
            (Button::View, "view"),
            (Button::LS, "ls"),
            (Button::RS, "rs"),
        ];
        for (b, name) in names {
            if pressed(b) {
                if (b == Button::View || b == Button::Menu) && self.btn[b.index()].consumed {
                    continue;
                }
                self.emit_to(target, "nav", name);
            }
            if !st.down(b) {
                self.btn[b.index()].consumed = false;
            }
        }
        // Released-buttons also clear here
        for b in [Button::View, Button::Menu] {
            if !st.down(b) {
                self.btn[b.index()].consumed = false;
            }
        }

        // Direction from the D-pad or left stick, with key-like repeat
        let mut dir: Option<&'static str> = None;
        for (b, name) in NAV_DIRS {
            if st.down(b) {
                dir = Some(name);
            }
        }
        if dir.is_none() {
            let (x, y) = (st.lx, st.ly);
            if x.abs().max(y.abs()) > 0.55 {
                dir = Some(if x.abs() > y.abs() {
                    if x > 0.0 { "right" } else { "left" }
                } else if y > 0.0 {
                    "up"
                } else {
                    "down"
                });
            }
        }
        let now = Instant::now();
        match (dir, self.nav_dir) {
            (Some(d), Some((cur, next))) if d == cur => {
                if now >= next {
                    self.emit_to(target, "nav", d);
                    self.nav_dir = Some((d, now + Duration::from_millis(85)));
                }
            }
            (Some(d), _) => {
                self.emit_to(target, "nav", d);
                self.nav_dir = Some((d, now + Duration::from_millis(380)));
            }
            (None, _) => self.nav_dir = None,
        }

        // Right stick scrolls long pages
        let (_, ry, mag) = pad::deadzone(st.rx, st.ry, 0.2);
        if mag > 0.0 {
            self.nav_scroll_acc += -ry * 28.0;
            if self.nav_scroll_acc.abs() >= 4.0 {
                let v = self.nav_scroll_acc;
                self.nav_scroll_acc = 0.0;
                self.emit_to(target, "scroll", v);
            }
        }
    }

    // ---------- Sticks ----------

    fn sticks(&mut self, st: &PadState, dt: f64) {
        let (lm, rm) = (self.profile.left_stick, self.profile.right_stick);
        let mut moved = false;
        for (mode, x, y, side) in [(lm, st.lx, st.ly, 0usize), (rm, st.rx, st.ry, 1usize)] {
            match mode {
                StickMode::Mouse if !moved => {
                    self.mouse_move(x, y, dt);
                    moved = true;
                }
                StickMode::Scroll => self.scroll(x, y, dt, side),
                StickMode::Arrows => self.stick_as_keys(x, y, side, [0x26, 0x28, 0x25, 0x27]),
                StickMode::Wasd => self.stick_as_keys(x, y, side, [0x57, 0x53, 0x41, 0x44]),
                _ => self.stick_release(side),
            }
        }
    }

    fn mouse_move(&mut self, x: f32, y: f32, dt: f64) {
        let p = &self.config.settings.pointer;
        let (dx, dy, mag) = pad::deadzone(x, y, p.deadzone);
        if mag <= 0.0 {
            self.frac = (0.0, 0.0);
            return;
        }
        let screen_scale = unsafe {
            windows::Win32::UI::WindowsAndMessaging::GetSystemMetrics(windows::Win32::UI::WindowsAndMessaging::SM_CYSCREEN) as f64 / 1080.0
        }
        .max(0.5);
        let mut speed = p.speed as f64 * (mag as f64).powf(p.curve as f64) * screen_scale;
        if self.precision {
            speed *= p.precision_factor as f64;
        }
        if self.turbo {
            speed *= p.turbo_factor as f64;
        }
        let (ux, uy) = (dx as f64 / mag as f64, dy as f64 / mag as f64);
        self.frac.0 += ux * speed * dt;
        self.frac.1 += -uy * speed * dt;
        let (ix, iy) = (self.frac.0.trunc() as i32, self.frac.1.trunc() as i32);
        if ix != 0 || iy != 0 {
            self.frac.0 -= ix as f64;
            self.frac.1 -= iy as f64;
            let (cx, cy) = input::cursor_pos();
            input::move_to(cx + ix, cy + iy);
        }
    }

    fn scroll(&mut self, x: f32, y: f32, dt: f64, _side: usize) {
        let p = &self.config.settings.pointer;
        let (dx, dy, mag) = pad::deadzone(x, y, 0.2);
        if mag <= 0.0 {
            self.scroll_acc = (0.0, 0.0);
            return;
        }
        let speed = p.scroll_speed as f64 * (mag as f64).powf(2.0) * if self.turbo { 2.0 } else { 1.0 };
        let (ux, uy) = (dx as f64 / mag as f64, dy as f64 / mag as f64);
        // Lock to the dominant axis so diagonal pushes do not wobble the page sideways
        if uy.abs() >= ux.abs() * 0.6 {
            self.scroll_acc.1 += uy * speed * dt;
        }
        if ux.abs() > uy.abs() * 1.5 {
            self.scroll_acc.0 += ux * speed * dt;
        }
        let step = if p.smooth_scroll { 15.0 } else { 120.0 };
        for (axis, horizontal) in [(1usize, false), (0usize, true)] {
            let acc = if axis == 1 { &mut self.scroll_acc.1 } else { &mut self.scroll_acc.0 };
            if acc.abs() >= step {
                let n = (*acc / step).trunc() * step;
                *acc -= n;
                input::scroll(n as i32, horizontal);
            }
        }
    }

    fn stick_as_keys(&mut self, x: f32, y: f32, side: usize, vks: [u16; 4]) {
        let wants = [y > 0.5, y < -0.5, x < -0.5, x > 0.5];
        for i in 0..4 {
            let slot = side * 4 + i;
            match (wants[i], self.stick_keys[slot]) {
                (true, None) => {
                    input::keys_down(&[vks[i]]);
                    self.stick_keys[slot] = Some(vks[i]);
                }
                (false, Some(vk)) => {
                    input::keys_up(&[vk]);
                    self.stick_keys[slot] = None;
                }
                _ => {}
            }
        }
    }

    fn stick_release(&mut self, side: usize) {
        for i in 0..4 {
            if let Some(vk) = self.stick_keys[side * 4 + i].take() {
                input::keys_up(&[vk]);
            }
        }
    }

    // ---------- Buttons ----------

    fn single(&self, b: Button, trigger: Trigger) -> Option<Binding> {
        self.profile
            .bindings
            .iter()
            .find(|x| x.buttons.len() == 1 && x.buttons[0] == b && x.trigger == trigger)
            .cloned()
    }

    fn in_chord(&self, b: Button) -> bool {
        b == Button::View || b == Button::Menu || self.chords.iter().any(|c| c.buttons.contains(&b))
    }

    fn buttons(&mut self, st: &PadState) {
        let now = Instant::now();
        let long_ms = Duration::from_millis(self.config.settings.long_press_ms);
        let dbl_ms = Duration::from_millis(self.config.settings.double_tap_ms);

        // Chords, longest first
        let mut order: Vec<usize> = (0..self.chords.len()).collect();
        order.sort_by_key(|i| std::cmp::Reverse(self.chords[*i].buttons.len()));
        for i in order {
            let all_now = self.chords[i].buttons.iter().all(|b| st.down(*b));
            let all_prev = self.chords[i].buttons.iter().all(|b| self.prev.down(*b));
            if all_now && !all_prev {
                let free = self.chords[i].buttons.iter().all(|b| !self.btn[b.index()].consumed);
                if free {
                    let buttons = self.chords[i].buttons.clone();
                    for b in &buttons {
                        self.btn[b.index()].consumed = true;
                        self.btn[b.index()].pending_tap = None;
                    }
                    let binding = self.profile.bindings.iter().find(|x| x.buttons == buttons).cloned();
                    if let Some(binding) = binding {
                        self.chords[i].held = self.action_down(&binding.action);
                    }
                }
            } else if !all_now {
                if let Some(h) = self.chords[i].held.take() {
                    self.action_up(h);
                }
            }
        }

        for b in Button::ALL {
            if b == Button::Guide && self.config.settings.overlay_button == OverlayButton::Guide {
                continue;
            }
            let i = b.index();
            let (is_down, was_down) = (st.down(b), self.prev.down(b));
            let press = self.single(b, Trigger::Press);
            let long = self.single(b, Trigger::LongPress);
            let dbl = self.single(b, Trigger::DoubleTap);
            let deferred = long.is_some() || dbl.is_some() || self.in_chord(b);

            if is_down && !was_down {
                self.btn[i].down_at = Some(now);
                if !self.btn[i].consumed && !deferred {
                    if let Some(p) = &press {
                        let held = self.action_down(&p.action);
                        if p.repeat && held.is_some() {
                            self.btn[i].repeat_at = Some(now + Duration::from_millis(400));
                        }
                        self.btn[i].held = held.map(|h| (h, p.repeat));
                    }
                }
            } else if is_down && was_down {
                if let (Some(l), Some(t)) = (&long, self.btn[i].down_at) {
                    if !self.btn[i].consumed && now.duration_since(t) >= long_ms {
                        self.btn[i].consumed = true;
                        self.btn[i].pending_tap = None;
                        self.action_tap(&l.action);
                    }
                }
                if let (Some(at), Some((held, true))) = (self.btn[i].repeat_at, self.btn[i].held.clone()) {
                    if now >= at {
                        self.repeat(&held);
                        self.btn[i].repeat_at = Some(now + Duration::from_millis(45));
                    }
                }
            } else if !is_down && was_down {
                if let Some((h, _)) = self.btn[i].held.take() {
                    self.action_up(h);
                } else if deferred && !self.btn[i].consumed {
                    if let Some(d) = &dbl {
                        match self.btn[i].pending_tap {
                            Some(t) if now.duration_since(t) <= dbl_ms => {
                                self.btn[i].pending_tap = None;
                                self.action_tap(&d.action);
                            }
                            _ => self.btn[i].pending_tap = Some(now),
                        }
                    } else if let Some(p) = &press {
                        self.action_tap(&p.action);
                    }
                }
                self.btn[i].consumed = false;
                self.btn[i].repeat_at = None;
                self.btn[i].down_at = None;
            }

            if let Some(t) = self.btn[i].pending_tap {
                if now.duration_since(t) > dbl_ms {
                    self.btn[i].pending_tap = None;
                    if let Some(p) = &press {
                        self.action_tap(&p.action);
                    }
                }
            }
        }
    }

    fn repeat(&self, held: &Held) {
        match held {
            Held::Keys(vks) => input::keys_down(vks),
            Held::Scroll(n, h) => input::scroll(*n, *h),
            _ => {}
        }
    }

    fn release_all(&mut self) {
        for i in 0..self.btn.len() {
            if let Some((h, _)) = self.btn[i].held.take() {
                self.action_up(h);
            }
            self.btn[i].repeat_at = None;
            self.btn[i].pending_tap = None;
        }
        for i in 0..self.chords.len() {
            if let Some(h) = self.chords[i].held.take() {
                self.action_up(h);
            }
        }
        self.stick_release(0);
        self.stick_release(1);
        self.precision = false;
        self.turbo = false;
    }

    // ---------- Actions ----------

    /// Starts an action. Returns what must be released later, if anything.
    fn action_down(&mut self, action: &Action) -> Option<Held> {
        match action {
            Action::Keys { keys } => {
                let vks = input::resolve(keys);
                input::keys_down(&vks);
                Some(Held::Keys(vks))
            }
            Action::Mouse { button } => {
                input::mouse_button(*button, true);
                Some(Held::Mouse(*button))
            }
            Action::Precision => {
                self.precision = true;
                Some(Held::Precision)
            }
            Action::Turbo => {
                self.turbo = true;
                Some(Held::Turbo)
            }
            Action::Scroll { amount, horizontal } => {
                input::scroll(*amount, *horizontal);
                Some(Held::Scroll(*amount, *horizontal))
            }
            other => {
                self.fire(other);
                None
            }
        }
    }

    fn action_up(&mut self, held: Held) {
        match held {
            Held::Keys(vks) => input::keys_up(&vks),
            Held::Mouse(b) => input::mouse_button(b, false),
            Held::Precision => self.precision = false,
            Held::Turbo => self.turbo = false,
            Held::Scroll(..) => {}
        }
    }

    fn action_tap(&mut self, action: &Action) {
        if let Some(h) = self.action_down(action) {
            self.action_up(h);
        }
    }

    fn fire(&mut self, action: &Action) {
        match action {
            Action::ToggleMode => self.toggle_mode(),
            Action::Overlay { page } => crate::windows::show_overlay(&self.app, page.clone()),
            Action::Keyboard => crate::windows::toggle_keyboard(&self.app),
            other => run_action(other),
        }
    }
}

/// Runs actions that do not depend on engine state. Also used by the UI.
pub fn run_action(action: &Action) {
    match action {
        Action::None | Action::Precision | Action::Turbo | Action::ToggleMode | Action::Overlay { .. } | Action::Keyboard => {}
        Action::Keys { keys } => input::keys_tap(&input::resolve(keys)),
        Action::Mouse { button } => {
            input::mouse_button(*button, true);
            input::mouse_button(*button, false);
        }
        Action::Scroll { amount, horizontal } => input::scroll(*amount, *horizontal),
        Action::Text { text } => input::type_text(text),
        Action::Launch { path, args } => system::shell_open(path, args),
        Action::Url { url } => system::shell_open(url, ""),
        Action::Command { command } => system::run_command(command),
        Action::System { action } => run_system(*action),
        Action::Macro { steps } => {
            let steps = steps.clone();
            std::thread::spawn(move || {
                for s in steps {
                    match s {
                        MacroStep::Keys { keys } => input::keys_tap(&input::resolve(&keys)),
                        MacroStep::Text { text } => input::type_text(&text),
                        MacroStep::Wait { ms } => std::thread::sleep(Duration::from_millis(ms.min(60_000))),
                    }
                    std::thread::sleep(Duration::from_millis(15));
                }
            });
        }
    }
}

pub fn run_system(a: SystemAction) {
    use SystemAction::*;
    match a {
        VolumeUp => input::tap_names(&["VolumeUp"]),
        VolumeDown => input::tap_names(&["VolumeDown"]),
        Mute => input::tap_names(&["VolumeMute"]),
        PlayPause => input::tap_names(&["MediaPlayPause"]),
        NextTrack => input::tap_names(&["MediaNext"]),
        PrevTrack => input::tap_names(&["MediaPrev"]),
        Screenshot => input::tap_names(&["Win", "PrintScreen"]),
        SnipTool => input::tap_names(&["Win", "Shift", "S"]),
        RecordClip => input::tap_names(&["Win", "Alt", "G"]),
        ShowDesktop => input::tap_names(&["Win", "D"]),
        TaskView => input::tap_names(&["Win", "Tab"]),
        StartMenu => input::tap_names(&["Win"]),
        CloseWindow => input::tap_names(&["Alt", "F4"]),
        SwitchWindow => input::tap_names(&["Alt", "Tab"]),
        Fullscreen => input::tap_names(&["F11"]),
        WindowsGameBar => input::tap_names(&["Win", "G"]),
        Lock => system::lock(),
        Sleep => system::sleep(),
        Restart => system::restart(),
        Shutdown => system::shutdown(),
        SignOut => system::sign_out(),
    }
}
