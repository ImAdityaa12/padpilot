// Sample data so the UI can be previewed in a normal browser (npm run dev).
import type { Config, Game, WindowEntry } from "./types";

const desktop = {
  id: "desktop",
  name: "Desktop",
  kind: "Desktop",
  match_exe: [],
  left_stick: "Mouse",
  right_stick: "Scroll",
  bindings: [
    { id: "a", buttons: ["A"], trigger: "Press", action: { type: "Mouse", button: "Left" }, repeat: false },
    { id: "b", buttons: ["B"], trigger: "Press", action: { type: "Mouse", button: "Right" }, repeat: false },
    { id: "x", buttons: ["X"], trigger: "Press", action: { type: "Keys", keys: ["Esc"] }, repeat: false },
    { id: "y", buttons: ["Y"], trigger: "Press", action: { type: "Keyboard" }, repeat: false },
    { id: "lb", buttons: ["LB"], trigger: "Press", action: { type: "Keys", keys: ["Alt", "Left"] }, repeat: false },
    { id: "rb", buttons: ["RB"], trigger: "Press", action: { type: "Keys", keys: ["Alt", "Right"] }, repeat: false },
    { id: "lt", buttons: ["LT"], trigger: "Press", action: { type: "Precision" }, repeat: false },
    { id: "rt", buttons: ["RT"], trigger: "Press", action: { type: "Turbo" }, repeat: false },
    { id: "menu", buttons: ["Menu"], trigger: "Press", action: { type: "System", action: "StartMenu" }, repeat: false },
    { id: "view", buttons: ["View"], trigger: "Press", action: { type: "System", action: "TaskView" }, repeat: false },
    { id: "ls", buttons: ["LS"], trigger: "Press", action: { type: "Mouse", button: "Middle" }, repeat: false },
    { id: "rs", buttons: ["RS"], trigger: "Press", action: { type: "System", action: "ShowDesktop" }, repeat: false },
    { id: "d-up", buttons: ["Up"], trigger: "Press", action: { type: "Keys", keys: ["Up"] }, repeat: true },
    { id: "d-down", buttons: ["Down"], trigger: "Press", action: { type: "Keys", keys: ["Down"] }, repeat: true },
    { id: "d-left", buttons: ["Left"], trigger: "Press", action: { type: "Keys", keys: ["Left"] }, repeat: true },
    { id: "d-right", buttons: ["Right"], trigger: "Press", action: { type: "Keys", keys: ["Right"] }, repeat: true },
    { id: "mode", buttons: ["LB", "RB", "View"], trigger: "Press", action: { type: "ToggleMode" }, repeat: false },
  ],
};

let config: Config = {
  version: 1,
  settings: {
    overlay_button: "Guide",
    auto_game_mode: true,
    fullscreen_is_game: true,
    fullscreen_exclude: ["chrome.exe", "msedge.exe"],
    game_exes: [],
    vibration: true,
    long_press_ms: 500,
    double_tap_ms: 250,
    start_with_windows: false,
    pointer: { speed: 1500, curve: 2.2, deadzone: 0.16, precision_factor: 0.3, turbo_factor: 2, scroll_speed: 1800, smooth_scroll: true },
    keyboard_layout: "grid",
    sounds: false,
    game_folders: [],
  },
  profiles: [
    desktop as Config["profiles"][number],
    { id: "game", name: "Games", kind: "Game", match_exe: [], left_stick: "None", right_stick: "None", bindings: [
      { id: "mode", buttons: ["LB", "RB", "View"], trigger: "Press", action: { type: "ToggleMode" }, repeat: false },
    ] },
    { ...(desktop as Config["profiles"][number]), id: "browser", name: "Web browser", kind: "App", match_exe: ["chrome.exe", "msedge.exe"] },
  ],
  pinned_apps: [
    { id: "p1", name: "Google Chrome", path: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: "" },
    { id: "p2", name: "Discord", path: "C:\\Users\\me\\AppData\\Local\\Discord\\Update.exe", args: "" },
    { id: "p3", name: "Spotify", path: "C:\\Users\\me\\AppData\\Roaming\\Spotify\\Spotify.exe", args: "" },
  ],
  recent_games: [
    { id: "steam:1245620", launched_at: 1765500000 },
    { id: "steam:1091500", launched_at: 1765400000 },
    { id: "epic:Fortnite", launched_at: 1765300000 },
  ],
  hidden_games: [],
  custom_games: [],
};

const g = (id: string, name: string, source: Game["source"]): Game => ({
  id, name, source, install_dir: "", launch: "", cover: null, hero: null, logo: null, args: "", exe: null,
});

const games: Game[] = [
  g("steam:1245620", "Elden Ring", "steam"),
  g("steam:1091500", "Cyberpunk 2077", "steam"),
  g("epic:Fortnite", "Fortnite", "epic"),
  g("steam:271590", "Grand Theft Auto V", "steam"),
  g("steam:1174180", "Red Dead Redemption 2", "steam"),
  g("xbox:Forza", "Forza Horizon 5", "xbox"),
  g("steam:730", "Counter-Strike 2", "steam"),
  g("steam:1086940", "Baldur's Gate 3", "steam"),
  g("gog:1207664663", "The Witcher 3", "gog"),
  g("steam:2050650", "Resident Evil 4", "steam"),
  g("epic:RocketLeague", "Rocket League", "epic"),
  g("steam:1593500", "God of War", "steam"),
  g("local:a1", "Forza Horizon 6", "local"),
  g("local:a2", "Phantom Blade Zero", "local"),
];

const windows: WindowEntry[] = [
  { hwnd: 1, title: "YouTube - Google Chrome", exe: "chrome.exe", path: "", minimized: false, icon: null },
  { hwnd: 2, title: "Discord", exe: "discord.exe", path: "", minimized: false, icon: null },
  { hwnd: 3, title: "Steam", exe: "steamwebhelper.exe", path: "", minimized: true, icon: null },
  { hwnd: 4, title: "Downloads", exe: "explorer.exe", path: "", minimized: false, icon: null },
];

export function mock(cmd: string, args?: Record<string, unknown>): unknown {
  switch (cmd) {
    case "get_config": return structuredClone(config);
    case "save_config": config = structuredClone(args!.config as Config); return null;
    case "get_status": return { connected: true, has_guide: true, mode: "desktop", profile_id: "desktop", profile_name: "Desktop", foreground_exe: "chrome.exe", paused: false, elevated: false };
    case "get_library": return games;
    case "list_windows": return windows;
    case "get_volume": return { level: 0.42, muted: false };
    case "get_stats": return { cpu: 11.6, ram_used: 7.9e9, ram_total: 16e9, uptime: 18000 };
    case "pad_battery": return { kind: "nimh", level: "medium" };
    case "suggested_apps": return [
      { name: "Microsoft Edge", path: "C:\\msedge.exe", args: "" },
      { name: "Steam", path: "C:\\steam.exe", args: "" },
      { name: "File Explorer", path: "C:\\Windows\\explorer.exe", args: "" },
    ];
    case "key_list": return KEYS;
    case "app_info": return { version: "0.1.0", elevated: false, autostart: false, config_dir: "C:\\Users\\me\\AppData\\Roaming\\PadPilot" };
    case "app_icon": return null;
    case "suggest_game_name": return "Forza Horizon 6";
    case "browse": {
      const path = args!.path as string | null;
      if (!path) return { path: null, parent: null, entries: [
        { name: "Games on C", path: "C:\\Games", kind: "place" },
        { name: "Desktop", path: "C:\\Users\\pc\\Desktop", kind: "place" },
        { name: "Downloads", path: "C:\\Users\\pc\\Downloads", kind: "place" },
        { name: "Drive C", path: "C:\\", kind: "drive" },
        { name: "Drive D", path: "D:\\", kind: "drive" },
      ] };
      return { path, parent: "", entries: [
        { name: "_Redist", path: path + "\\_Redist", kind: "dir" },
        { name: "NoDVD", path: path + "\\NoDVD", kind: "dir" },
        { name: "forzahorizon6.exe", path: path + "\\forzahorizon6.exe", kind: "program" },
        { name: "unins000.exe", path: path + "\\unins000.exe", kind: "program" },
      ] };
    }
    default: return null;
  }
}

const KEYS = [
  ...["Ctrl", "Shift", "Alt", "Win"].map((name) => ({ name, vk: 0, group: "Modifiers" })),
  ...["Enter", "Esc", "Tab", "Space", "Backspace", "Delete"].map((name) => ({ name, vk: 0, group: "Editing" })),
  ...["Up", "Down", "Left", "Right", "Home", "End", "PageUp", "PageDown"].map((name) => ({ name, vk: 0, group: "Navigation" })),
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((name) => ({ name, vk: 0, group: "Letters" })),
  ..."0123456789".split("").map((name) => ({ name, vk: 0, group: "Digits" })),
  ...Array.from({ length: 12 }, (_, i) => ({ name: `F${i + 1}`, vk: 0, group: "Function" })),
  ...["VolumeUp", "VolumeDown", "VolumeMute", "MediaPlayPause", "MediaNext", "MediaPrev"].map((name) => ({ name, vk: 0, group: "Media" })),
];
