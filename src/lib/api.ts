import { invoke as tauriInvoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen as tauriListen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  Action, AppInfo, Config, Game, KeyDef, Listing, Stats, Status, SuggestedApp, WindowEntry,
} from "./types";
import { mock } from "./mock";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inTauri) return mock(cmd, args) as T;
  return tauriInvoke<T>(cmd, args);
}

export function windowLabel(): string {
  if (!inTauri) return new URLSearchParams(location.search).get("window") ?? "overlay";
  return getCurrentWindow().label;
}

export async function listen<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => {};
  // Listen only to events sent to this window or broadcast to all
  return getCurrentWindow().listen<T>(event, (e) => cb(e.payload)).catch(() =>
    tauriListen<T>(event, (e) => cb(e.payload)),
  );
}

export function fileUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return inTauri ? convertFileSrc(path) : undefined;
}

export const api = {
  getConfig: () => invoke<Config>("get_config"),
  saveConfig: (config: Config) => invoke<void>("save_config", { config }),
  resetProfile: (id: string) => invoke<Config>("reset_profile", { id }),
  getStatus: () => invoke<Status>("get_status"),
  keyList: () => invoke<KeyDef[]>("key_list"),
  setCapturing: (on: boolean) => invoke<void>("set_capturing", { on }),
  setPaused: (paused: boolean) => invoke<void>("set_paused", { paused }),
  toggleMode: () => invoke<void>("toggle_mode"),
  padBattery: () => invoke<{ kind: string; level: string }>("pad_battery"),
  rumble: (strength: number, ms: number) => invoke<void>("rumble", { strength, ms }),
  getLibrary: (refresh = false) => invoke<Game[]>("get_library", { refresh }),
  launchGame: (id: string) => invoke<void>("launch_game", { id }),
  browse: (path: string | null, mode: "program" | "image" | "folder") => invoke<Listing>("browse", { path, mode }),
  setGameCover: (id: string, image: string | null) => invoke<Game[]>("set_game_cover", { id, image }),
  suggestGameName: (path: string) => invoke<string>("suggest_game_name", { path }),
  listWindows: () => invoke<WindowEntry[]>("list_windows"),
  focusWindow: (hwnd: number) => invoke<void>("focus_window", { hwnd }),
  closeWindow: (hwnd: number) => invoke<void>("close_window", { hwnd }),
  appIcon: (path: string) => invoke<string | null>("app_icon", { path }),
  suggestedApps: () => invoke<SuggestedApp[]>("suggested_apps"),
  openTarget: (path: string, args = "") => invoke<void>("open_target", { path, args }),
  runAction: (action: Action, hide = true) => invoke<void>("run_action", { action, hide }),
  getVolume: () => invoke<{ level: number; muted: boolean } | null>("get_volume"),
  setVolume: (level: number) => invoke<void>("set_volume", { level }),
  setMute: (muted: boolean) => invoke<void>("set_mute", { muted }),
  getStats: () => invoke<Stats>("get_stats"),
  hideOverlay: () => invoke<void>("hide_overlay"),
  showKeyboard: () => invoke<void>("show_keyboard"),
  hideKeyboard: () => invoke<void>("hide_keyboard"),
  keyboardType: (text: string) => invoke<void>("keyboard_type", { text }),
  keyboardKeys: (keys: string[]) => invoke<void>("keyboard_keys", { keys }),
  keyboardSubmit: (text: string, enter: boolean) => invoke<void>("keyboard_submit", { text, enter }),
  appInfo: () => invoke<AppInfo>("app_info"),
  restartAsAdmin: () => invoke<boolean>("restart_as_admin"),
  openConfigFolder: () => invoke<void>("open_config_folder"),
  quitApp: () => invoke<void>("quit_app"),
};
