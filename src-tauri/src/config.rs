//! Persistent settings, profiles and bindings. Stored as JSON in %APPDATA%\PadPilot.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Button {
    A,
    B,
    X,
    Y,
    LB,
    RB,
    LT,
    RT,
    View,
    Menu,
    LS,
    RS,
    Up,
    Down,
    Left,
    Right,
    Guide,
}

impl Button {
    pub const ALL: [Button; 17] = [
        Button::A,
        Button::B,
        Button::X,
        Button::Y,
        Button::LB,
        Button::RB,
        Button::LT,
        Button::RT,
        Button::View,
        Button::Menu,
        Button::LS,
        Button::RS,
        Button::Up,
        Button::Down,
        Button::Left,
        Button::Right,
        Button::Guide,
    ];

    pub fn index(self) -> usize {
        Button::ALL.iter().position(|b| *b == self).unwrap()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum Trigger {
    /// Fires on press, releases on release (keys and mouse buttons are held while the button is held)
    #[default]
    Press,
    /// Fires once after the button is held for `long_press_ms`
    LongPress,
    /// Fires on two quick presses
    DoubleTap,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
    Back,
    Forward,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SystemAction {
    VolumeUp,
    VolumeDown,
    Mute,
    PlayPause,
    NextTrack,
    PrevTrack,
    Screenshot,
    SnipTool,
    RecordClip,
    ShowDesktop,
    TaskView,
    StartMenu,
    CloseWindow,
    SwitchWindow,
    Fullscreen,
    WindowsGameBar,
    Lock,
    Sleep,
    Restart,
    Shutdown,
    SignOut,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum MacroStep {
    Keys { keys: Vec<String> },
    Text { text: String },
    Wait { ms: u64 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum Action {
    None,
    Keys { keys: Vec<String> },
    Mouse { button: MouseButton },
    Scroll { amount: i32, horizontal: bool },
    Text { text: String },
    Launch { path: String, args: String },
    Url { url: String },
    Command { command: String },
    System { action: SystemAction },
    Overlay { page: Option<String> },
    Keyboard,
    ToggleMode,
    Precision,
    Turbo,
    Macro { steps: Vec<MacroStep> },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Binding {
    pub id: String,
    pub buttons: Vec<Button>,
    #[serde(default)]
    pub trigger: Trigger,
    pub action: Action,
    /// Repeat a key action while the button is held (like a held keyboard key)
    #[serde(default)]
    pub repeat: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum StickMode {
    Mouse,
    Scroll,
    Arrows,
    Wasd,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ProfileKind {
    Desktop,
    Game,
    App,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub kind: ProfileKind,
    /// Executable names (e.g. "chrome.exe") this profile applies to. Used by App profiles.
    #[serde(default)]
    pub match_exe: Vec<String>,
    pub left_stick: StickMode,
    pub right_stick: StickMode,
    pub bindings: Vec<Binding>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PointerSettings {
    /// Pixels per second at full deflection
    pub speed: f32,
    /// Response curve exponent, 1 = linear
    pub curve: f32,
    /// Radial deadzone, 0..1
    pub deadzone: f32,
    pub precision_factor: f32,
    pub turbo_factor: f32,
    /// Wheel units per second at full deflection (120 = one notch)
    pub scroll_speed: f32,
    pub smooth_scroll: bool,
}

impl Default for PointerSettings {
    fn default() -> Self {
        Self {
            speed: 1500.0,
            curve: 2.2,
            deadzone: 0.16,
            precision_factor: 0.3,
            turbo_factor: 2.0,
            scroll_speed: 1800.0,
            smooth_scroll: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OverlayButton {
    /// Guide (Home) button, with View + Menu as a fallback
    Guide,
    /// Only View + Menu together
    ViewMenu,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PinnedApp {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(default)]
    pub args: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomGame {
    pub id: String,
    pub name: String,
    /// Executable, shortcut or URI that starts the game
    pub path: String,
    #[serde(default)]
    pub args: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub overlay_button: OverlayButton,
    pub auto_game_mode: bool,
    pub fullscreen_is_game: bool,
    /// Executables that never switch to game mode even when fullscreen
    pub fullscreen_exclude: Vec<String>,
    /// Extra executables that always count as games
    pub game_exes: Vec<String>,
    pub vibration: bool,
    pub long_press_ms: u64,
    pub double_tap_ms: u64,
    pub start_with_windows: bool,
    pub pointer: PointerSettings,
    pub keyboard_layout: String,
    pub sounds: bool,
    /// Extra folders whose subfolders are standalone games (X:\Games is always scanned)
    pub game_folders: Vec<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            overlay_button: OverlayButton::Guide,
            auto_game_mode: true,
            fullscreen_is_game: true,
            fullscreen_exclude: [
                "chrome.exe",
                "msedge.exe",
                "firefox.exe",
                "brave.exe",
                "opera.exe",
                "vlc.exe",
                "mpc-hc64.exe",
                "explorer.exe",
                "padpilot.exe",
            ]
            .iter()
            .map(|s| s.to_string())
            .collect(),
            game_exes: vec![],
            vibration: true,
            long_press_ms: 500,
            double_tap_ms: 250,
            start_with_windows: false,
            pointer: PointerSettings::default(),
            keyboard_layout: "grid".into(),
            sounds: false,
            game_folders: vec![],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentGame {
    pub id: String,
    pub launched_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    pub version: u32,
    pub settings: Settings,
    pub profiles: Vec<Profile>,
    #[serde(default)]
    pub pinned_apps: Vec<PinnedApp>,
    #[serde(default)]
    pub recent_games: Vec<RecentGame>,
    #[serde(default)]
    pub hidden_games: Vec<String>,
    #[serde(default)]
    pub custom_games: Vec<CustomGame>,
}

fn bind(id: &str, buttons: &[Button], action: Action) -> Binding {
    Binding { id: id.into(), buttons: buttons.to_vec(), trigger: Trigger::Press, action, repeat: false }
}

fn keys(k: &[&str]) -> Action {
    Action::Keys { keys: k.iter().map(|s| s.to_string()).collect() }
}

pub fn default_desktop_profile() -> Profile {
    use Button::*;
    let mut arrows = vec![
        bind("d-up", &[Up], keys(&["Up"])),
        bind("d-down", &[Down], keys(&["Down"])),
        bind("d-left", &[Left], keys(&["Left"])),
        bind("d-right", &[Right], keys(&["Right"])),
    ];
    for b in &mut arrows {
        b.repeat = true;
    }
    let mut v = vec![
        bind("a", &[A], Action::Mouse { button: MouseButton::Left }),
        bind("b", &[B], Action::Mouse { button: MouseButton::Right }),
        bind("x", &[X], keys(&["Esc"])),
        bind("y", &[Y], Action::Keyboard),
        bind("lb", &[LB], keys(&["Alt", "Left"])),
        bind("rb", &[RB], keys(&["Alt", "Right"])),
        bind("lt", &[LT], Action::Precision),
        bind("rt", &[RT], Action::Turbo),
        bind("menu", &[Menu], Action::System { action: SystemAction::StartMenu }),
        bind("view", &[View], Action::System { action: SystemAction::TaskView }),
        bind("ls", &[LS], Action::Mouse { button: MouseButton::Middle }),
        bind("rs", &[RS], Action::System { action: SystemAction::ShowDesktop }),
        bind("mode", &[LB, RB, View], Action::ToggleMode),
    ];
    v.splice(0..0, arrows);
    Profile {
        id: "desktop".into(),
        name: "Desktop".into(),
        kind: ProfileKind::Desktop,
        match_exe: vec![],
        left_stick: StickMode::Mouse,
        right_stick: StickMode::Scroll,
        bindings: v,
    }
}

pub fn default_game_profile() -> Profile {
    use Button::*;
    Profile {
        id: "game".into(),
        name: "Games".into(),
        kind: ProfileKind::Game,
        match_exe: vec![],
        left_stick: StickMode::None,
        right_stick: StickMode::None,
        bindings: vec![bind("mode", &[LB, RB, View], Action::ToggleMode)],
    }
}

pub fn default_browser_profile() -> Profile {
    use Button::*;
    let mut p = default_desktop_profile();
    p.id = "browser".into();
    p.name = "Web browser".into();
    p.kind = ProfileKind::App;
    p.match_exe = ["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    p.bindings.retain(|b| !matches!(b.id.as_str(), "lb" | "rb"));
    p.bindings.push(bind("lb", &[LB], keys(&["Ctrl", "Shift", "Tab"])));
    p.bindings.push(bind("rb", &[RB], keys(&["Ctrl", "Tab"])));
    p.bindings.push(bind("tab-close", &[LB, X], keys(&["Ctrl", "W"])));
    p.bindings.push(bind("tab-new", &[LB, Y], keys(&["Ctrl", "T"])));
    p.bindings.push(bind("back", &[LB, Left], keys(&["Alt", "Left"])));
    p.bindings.push(bind("fwd", &[LB, Right], keys(&["Alt", "Right"])));
    p.bindings.push(bind("full", &[LB, A], keys(&["F11"])));
    p
}

impl Default for Config {
    fn default() -> Self {
        Self {
            version: 1,
            settings: Settings::default(),
            profiles: vec![default_desktop_profile(), default_game_profile(), default_browser_profile()],
            pinned_apps: vec![],
            recent_games: vec![],
            hidden_games: vec![],
            custom_games: vec![],
        }
    }
}

pub fn config_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("PadPilot");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn config_path() -> PathBuf {
    config_dir().join("config.json")
}

impl Config {
    pub fn load() -> Config {
        let path = config_path();
        match std::fs::read_to_string(&path) {
            Ok(text) => match serde_json::from_str::<Config>(&text) {
                Ok(mut cfg) => {
                    cfg.ensure_core_profiles();
                    cfg
                }
                Err(e) => {
                    eprintln!("config parse error, keeping a backup and starting fresh: {e}");
                    let _ = std::fs::copy(&path, path.with_extension("broken.json"));
                    Config::default()
                }
            },
            Err(_) => Config::default(),
        }
    }

    pub fn save(&self) -> std::io::Result<()> {
        let path = config_path();
        let tmp = path.with_extension("tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(self).unwrap())?;
        std::fs::rename(tmp, path)
    }

    /// The Desktop and Games profiles always exist; the engine falls back to them.
    pub fn ensure_core_profiles(&mut self) {
        if !self.profiles.iter().any(|p| p.kind == ProfileKind::Desktop) {
            self.profiles.insert(0, default_desktop_profile());
        }
        if !self.profiles.iter().any(|p| p.kind == ProfileKind::Game) {
            self.profiles.insert(1, default_game_profile());
        }
    }

    pub fn profile_of_kind(&self, kind: ProfileKind) -> &Profile {
        self.profiles.iter().find(|p| p.kind == kind).expect("core profile")
    }
}
