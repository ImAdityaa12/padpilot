import type { Action, ActionType, Button, MouseButton, StickMode, SystemAction, Trigger } from "./types";

export const BUTTON_NAMES: Record<Button, string> = {
  A: "A", B: "B", X: "X", Y: "Y",
  LB: "Left bumper", RB: "Right bumper", LT: "Left trigger", RT: "Right trigger",
  View: "View", Menu: "Menu", LS: "Left stick press", RS: "Right stick press",
  Up: "D-pad up", Down: "D-pad down", Left: "D-pad left", Right: "D-pad right",
  Guide: "Home",
};

export const SYSTEM_ACTIONS: { id: SystemAction; label: string; group: string }[] = [
  { id: "VolumeUp", label: "Volume up", group: "Sound and media" },
  { id: "VolumeDown", label: "Volume down", group: "Sound and media" },
  { id: "Mute", label: "Mute", group: "Sound and media" },
  { id: "PlayPause", label: "Play or pause", group: "Sound and media" },
  { id: "NextTrack", label: "Next track", group: "Sound and media" },
  { id: "PrevTrack", label: "Previous track", group: "Sound and media" },
  { id: "StartMenu", label: "Start menu", group: "Windows" },
  { id: "TaskView", label: "Task view", group: "Windows" },
  { id: "ShowDesktop", label: "Show desktop", group: "Windows" },
  { id: "SwitchWindow", label: "Switch window", group: "Windows" },
  { id: "CloseWindow", label: "Close window", group: "Windows" },
  { id: "Fullscreen", label: "Fullscreen (F11)", group: "Windows" },
  { id: "Screenshot", label: "Screenshot", group: "Capture" },
  { id: "SnipTool", label: "Snip an area", group: "Capture" },
  { id: "RecordClip", label: "Save last 30 seconds", group: "Capture" },
  { id: "WindowsGameBar", label: "Xbox Game Bar", group: "Capture" },
  { id: "Lock", label: "Lock", group: "Power" },
  { id: "Sleep", label: "Sleep", group: "Power" },
  { id: "Restart", label: "Restart", group: "Power" },
  { id: "Shutdown", label: "Shut down", group: "Power" },
  { id: "SignOut", label: "Sign out", group: "Power" },
];

export const ACTION_TYPES: { type: ActionType; label: string; hint: string }[] = [
  { type: "Keys", label: "Keyboard keys", hint: "A key or shortcut like Ctrl + C" },
  { type: "Mouse", label: "Mouse button", hint: "Left, right or middle click" },
  { type: "System", label: "Windows action", hint: "Volume, screenshot, sleep and more" },
  { type: "Launch", label: "Open an app or game", hint: "Start anything you pinned or installed" },
  { type: "Text", label: "Type text", hint: "Types a saved phrase" },
  { type: "Url", label: "Open a website", hint: "Opens in your default browser" },
  { type: "Macro", label: "Macro", hint: "A sequence of keys, text and pauses" },
  { type: "Scroll", label: "Scroll", hint: "Scroll up, down or sideways" },
  { type: "Keyboard", label: "On-screen keyboard", hint: "Show or hide the keyboard" },
  { type: "Overlay", label: "Open gamebar", hint: "Show this overlay" },
  { type: "ToggleMode", label: "Switch desktop and game mode", hint: "For the app in front" },
  { type: "Precision", label: "Slow pointer while held", hint: "For small targets" },
  { type: "Turbo", label: "Fast pointer while held", hint: "Cross big screens quickly" },
  { type: "Command", label: "Run a command", hint: "Runs in a hidden command prompt" },
  { type: "None", label: "Nothing", hint: "Turn this button off" },
];

const MOUSE: Record<MouseButton, string> = { Left: "Left click", Right: "Right click", Middle: "Middle click", Back: "Mouse back", Forward: "Mouse forward" };

export const TRIGGERS: { id: Trigger; label: string }[] = [
  { id: "Press", label: "Press" },
  { id: "LongPress", label: "Hold" },
  { id: "DoubleTap", label: "Double tap" },
];

export const STICK_MODES: { id: StickMode; label: string }[] = [
  { id: "Mouse", label: "Mouse pointer" },
  { id: "Scroll", label: "Scroll" },
  { id: "Arrows", label: "Arrow keys" },
  { id: "Wasd", label: "W A S D" },
  { id: "None", label: "Off" },
];

function basename(p: string) {
  const name = p.split(/[\\/]/).pop() ?? p;
  return name.replace(/\.exe$/i, "");
}

export function describeAction(a: Action): string {
  switch (a.type) {
    case "None": return "Nothing";
    case "Keys": return a.keys.length ? a.keys.join(" + ") : "No keys yet";
    case "Mouse": return MOUSE[a.button];
    case "Scroll": return `Scroll ${a.horizontal ? (a.amount > 0 ? "right" : "left") : a.amount > 0 ? "up" : "down"}`;
    case "Text": return a.text ? `Type “${a.text.length > 24 ? a.text.slice(0, 24) + "…" : a.text}”` : "Type text";
    case "Launch": return a.path ? `Open ${basename(a.path)}` : "Open an app";
    case "Url": return a.url ? `Open ${a.url.replace(/^https?:\/\//, "")}` : "Open a website";
    case "Command": return a.command ? `Run ${a.command}` : "Run a command";
    case "System": return SYSTEM_ACTIONS.find((s) => s.id === a.action)?.label ?? a.action;
    case "Overlay": return "Open gamebar";
    case "Keyboard": return "On-screen keyboard";
    case "ToggleMode": return "Switch mode";
    case "Precision": return "Slow pointer";
    case "Turbo": return "Fast pointer";
    case "Macro": return `Macro, ${a.steps.length} ${a.steps.length === 1 ? "step" : "steps"}`;
  }
}

export function defaultAction(type: ActionType): Action {
  switch (type) {
    case "Keys": return { type, keys: [] };
    case "Mouse": return { type, button: "Left" };
    case "Scroll": return { type, amount: 120, horizontal: false };
    case "Text": return { type, text: "" };
    case "Launch": return { type, path: "", args: "" };
    case "Url": return { type, url: "https://" };
    case "Command": return { type, command: "" };
    case "System": return { type, action: "Screenshot" };
    case "Overlay": return { type, page: null };
    case "Macro": return { type, steps: [] };
    default: return { type } as Action;
  }
}

export function formatBytes(n: number) {
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

export const SOURCE_NAMES: Record<string, string> = { steam: "Steam", epic: "Epic Games", gog: "GOG", xbox: "Xbox app", local: "Game folder", custom: "Added by you" };
