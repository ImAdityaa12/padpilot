# PadPilot

Run your whole Windows PC from an Xbox-style controller. Use it from the couch with no keyboard or mouse: launch games, move the pointer, type, switch windows, change the volume and turn the PC off. You can remap every button.

## What it does

- **Gamebar overlay.** Press the Home button, or View + Menu together, to open it on top of whatever is running. Move between pages with LB and RB, change the volume with LT and RT, and close it with B.
  - **Home:** your last game with Play, recently played games, quick actions (keyboard, screenshot, save clip, show desktop, task view, close app, mode, mute), volume, and power (sleep, restart, shut down, lock)
  - **Library:** installed games from Steam, Epic, GOG and the Xbox app, with search and store filters
  - **Apps:** pinned apps plus apps it finds on this PC
  - **Windows:** a switcher for open windows. X closes a window. Y pins it as an app, marks it as a game or creates a profile for it
  - **Controls:** a live controller diagram. Remap any button, set what the sticks do, and add combinations, holds and double taps
  - **Settings:** start with Windows, pointer speed and curve, deadzone, scroll speed, game detection, vibration, run as administrator
- **Desktop mode.** The left stick moves the mouse and the right stick scrolls. A is left click (hold it to drag), B is right click, X is Esc, Y is the keyboard, LT slows the pointer, RT speeds it up, the D-pad sends arrow keys, Menu opens Start and View opens Task view
- **Game mode.** When a game is in front, PadPilot stops sending mouse and keyboard input so the game reads the controller directly. It switches back to desktop mode by itself afterwards. LB + RB + View switches modes by hand
- **Per-app profiles.** The web browser profile ships ready: LB and RB switch tabs, LB + X closes a tab, LB + Y opens a new one. You can add a profile for any app
- **On-screen keyboard.** Made for a controller. It types into the app you were using without taking focus. A types, B deletes, X is space, Y is shift (press twice for caps lock), LT switches to symbols, RT is Enter
- **Actions you can bind:** keys and shortcuts, mouse buttons, scrolling, typing text, opening apps, games or websites, Windows actions (media, capture, power), commands, and macros (keys, text and pauses in sequence)

## Run it

You need Node 20+, Rust and the WebView2 runtime (already included in Windows 11).

```powershell
npm install
npm run app          # development build with hot reload
npm run app:build    # installer in <target>\release\bundle\nsis
```

`scripts/tauri.ps1` takes care of two quirks on this machine:

- The project folder has a space in its name, and `windres` from the GNU toolchain can't handle that. Builds go to `%LOCALAPPDATA%\padpilot-target` instead.
- The Rust toolchain here is `x86_64-pc-windows-gnu`, so it needs MinGW tools (`dlltool`, `windres`). Install them once with `winget install BrechtSanders.WinLibs.POSIX.UCRT`. The script finds them automatically.

`npm run dev` on its own opens the UI in a browser with sample data. Arrow keys, Enter and Esc stand in for the controller, and Q and E switch pages.

## Good to know

- **Sign-in screen:** apps can't run before you sign in. Use Windows auto sign-in or a PIN so the PC gets to the desktop.
- **Admin windows and UAC prompts:** Windows blocks simulated input to elevated windows. Use *Settings → Restart as administrator*. With *Start with Windows* turned on while elevated, PadPilot also starts as administrator at sign-in, through a scheduled task. The UAC secure desktop itself can never be controlled. If you need that, lower UAC so prompts don't dim the screen.
- **Home button:** the hidden XInput call that exposes it works on most Xbox-compatible pads. If yours doesn't report it, View + Menu always opens the gamebar. If the Xbox Game Bar also opens, turn off *Settings → Gaming → Xbox Game Bar → Open Xbox Game Bar using this button on a controller*.
- **Exclusive fullscreen games:** no overlay can draw over them. Borderless or windowed fullscreen works.
- **Covers:** Steam and Xbox art is found automatically. To set your own cover, drop an image named like `steam_1245620.jpg` or `epic_Fortnite.jpg` into `%APPDATA%\PadPilot\covers`.
- Settings are stored in `%APPDATA%\PadPilot\config.json`.

## Stack

Tauri 2 (Rust) with a React and TypeScript UI. The Rust side polls XInput at 125 Hz and simulates input with `SendInput`. It handles profiles, game detection, the game library, audio, power and windows. The UI never polls the controller: the engine sends navigation events to whichever window is showing.

The UI direction follows [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.
