export type Button =
  | "A" | "B" | "X" | "Y"
  | "LB" | "RB" | "LT" | "RT"
  | "View" | "Menu" | "LS" | "RS"
  | "Up" | "Down" | "Left" | "Right"
  | "Guide";

export const ALL_BUTTONS: Button[] = [
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS", "Up", "Down", "Left", "Right", "Guide",
];

export type Trigger = "Press" | "LongPress" | "DoubleTap";
export type MouseButton = "Left" | "Right" | "Middle" | "Back" | "Forward";
export type StickMode = "Mouse" | "Scroll" | "Arrows" | "Wasd" | "None";
export type ProfileKind = "Desktop" | "Game" | "App";

export type SystemAction =
  | "VolumeUp" | "VolumeDown" | "Mute" | "PlayPause" | "NextTrack" | "PrevTrack"
  | "Screenshot" | "SnipTool" | "RecordClip" | "ShowDesktop" | "TaskView" | "StartMenu"
  | "CloseWindow" | "SwitchWindow" | "Fullscreen" | "WindowsGameBar"
  | "Lock" | "Sleep" | "Restart" | "Shutdown" | "SignOut";

export type MacroStep =
  | { type: "Keys"; keys: string[] }
  | { type: "Text"; text: string }
  | { type: "Wait"; ms: number };

export type Action =
  | { type: "None" }
  | { type: "Keys"; keys: string[] }
  | { type: "Mouse"; button: MouseButton }
  | { type: "Scroll"; amount: number; horizontal: boolean }
  | { type: "Text"; text: string }
  | { type: "Launch"; path: string; args: string }
  | { type: "Url"; url: string }
  | { type: "Command"; command: string }
  | { type: "System"; action: SystemAction }
  | { type: "Overlay"; page: string | null }
  | { type: "Keyboard" }
  | { type: "ToggleMode" }
  | { type: "Precision" }
  | { type: "Turbo" }
  | { type: "Macro"; steps: MacroStep[] };

export type ActionType = Action["type"];

export interface Binding {
  id: string;
  buttons: Button[];
  trigger: Trigger;
  action: Action;
  repeat: boolean;
}

export interface Profile {
  id: string;
  name: string;
  kind: ProfileKind;
  match_exe: string[];
  left_stick: StickMode;
  right_stick: StickMode;
  bindings: Binding[];
}

export interface PointerSettings {
  speed: number;
  curve: number;
  deadzone: number;
  precision_factor: number;
  turbo_factor: number;
  scroll_speed: number;
  smooth_scroll: boolean;
}

export interface Settings {
  overlay_button: "Guide" | "ViewMenu";
  auto_game_mode: boolean;
  fullscreen_is_game: boolean;
  fullscreen_exclude: string[];
  game_exes: string[];
  vibration: boolean;
  long_press_ms: number;
  double_tap_ms: number;
  start_with_windows: boolean;
  pointer: PointerSettings;
  keyboard_layout: string;
  sounds: boolean;
  game_folders: string[];
}

export interface PinnedApp {
  id: string;
  name: string;
  path: string;
  args: string;
}

export interface Config {
  version: number;
  settings: Settings;
  profiles: Profile[];
  pinned_apps: PinnedApp[];
  recent_games: { id: string; launched_at: number }[];
  hidden_games: string[];
  custom_games: CustomGame[];
}

export interface CustomGame {
  id: string;
  name: string;
  path: string;
  args: string;
}

export interface Status {
  connected: boolean;
  has_guide: boolean;
  mode: "desktop" | "game" | "app";
  profile_id: string;
  profile_name: string;
  foreground_exe: string;
  paused: boolean;
  elevated: boolean;
}

export interface Game {
  id: string;
  name: string;
  source: "steam" | "epic" | "gog" | "xbox" | "local" | "custom";
  install_dir: string;
  launch: string;
  cover: string | null;
  hero: string | null;
  logo: string | null;
  args: string;
  exe: string | null;
}

export interface BrowseEntry {
  name: string;
  path: string;
  kind: "drive" | "place" | "dir" | "program" | "image";
}

export interface Listing {
  path: string | null;
  parent: string | null;
  entries: BrowseEntry[];
}

export interface WindowEntry {
  hwnd: number;
  title: string;
  exe: string;
  path: string;
  minimized: boolean;
  icon: string | null;
}

export interface KeyDef {
  name: string;
  vk: number;
  group: string;
}

export interface PadState {
  connected: boolean;
  buttons: number;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number;
  rt: number;
}

export interface Stats {
  cpu: number;
  ram_used: number;
  ram_total: number;
  uptime: number;
}

export interface SuggestedApp {
  name: string;
  path: string;
  args: string;
}

export interface AppInfo {
  version: string;
  elevated: boolean;
  autostart: boolean;
  config_dir: string;
}

export type NavAction =
  | "up" | "down" | "left" | "right"
  | "accept" | "back" | "x" | "y"
  | "lb" | "rb" | "lt" | "rt"
  | "menu" | "view" | "ls" | "rs";

export function isDown(state: PadState, b: Button) {
  return (state.buttons & (1 << ALL_BUTTONS.indexOf(b))) !== 0;
}
