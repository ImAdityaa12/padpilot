mod config;
mod engine;
mod icons;
mod input;
mod keys;
mod library;
mod pad;
mod system;
mod windows;

use config::{Action, Config};
use engine::{Shared, SharedState, Status};
use library::Game;
use parking_lot::{Mutex, RwLock};
use serde::Serialize;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

struct Library(RwLock<Vec<Game>>);
struct Stats(Mutex<Option<sysinfo::System>>);

// ---------- Config ----------

#[tauri::command]
fn get_config(shared: State<SharedState>) -> Config {
    shared.read().config.clone()
}

#[tauri::command]
fn save_config(shared: State<SharedState>, config: Config) -> Result<(), String> {
    let mut config = config;
    config.ensure_core_profiles();
    let autostart_changed = shared.read().config.settings.start_with_windows != config.settings.start_with_windows;
    if autostart_changed {
        system::set_autostart(config.settings.start_with_windows)?;
    }
    config.save().map_err(|e| e.to_string())?;
    let mut s = shared.write();
    s.config = config;
    s.config_rev += 1;
    Ok(())
}

#[tauri::command]
fn reset_profile(shared: State<SharedState>, id: String) -> Result<Config, String> {
    let fresh = match id.as_str() {
        "desktop" => config::default_desktop_profile(),
        "game" => config::default_game_profile(),
        "browser" => config::default_browser_profile(),
        _ => return Err("only built-in profiles can be reset".into()),
    };
    let mut cfg = shared.read().config.clone();
    if let Some(p) = cfg.profiles.iter_mut().find(|p| p.id == id) {
        *p = fresh;
    }
    cfg.save().map_err(|e| e.to_string())?;
    let mut s = shared.write();
    s.config = cfg.clone();
    s.config_rev += 1;
    Ok(cfg)
}

#[tauri::command]
fn get_status(shared: State<SharedState>) -> Status {
    let s = shared.read();
    let mut st = s.status.clone();
    st.paused = s.paused;
    st
}

#[tauri::command]
fn key_list() -> Vec<keys::KeyDef> {
    keys::KEYS.to_vec()
}

#[tauri::command]
fn set_capturing(shared: State<SharedState>, on: bool) {
    shared.write().capturing = on;
}

#[tauri::command]
fn set_paused(app: AppHandle, shared: State<SharedState>, paused: bool) {
    let st = {
        let mut s = shared.write();
        s.paused = paused;
        s.status.paused = paused;
        s.status.clone()
    };
    let _ = app.emit("status", st);
}

#[tauri::command]
fn toggle_mode(shared: State<SharedState>) {
    shared.write().request_toggle_mode = true;
}

#[tauri::command]
fn pad_battery() -> pad::Battery {
    // Battery reads are cheap; use a short-lived reader
    let mut p = pad::Pad::new();
    let _ = p.poll();
    p.battery()
}

#[tauri::command]
fn rumble(shared: State<SharedState>, strength: f32, ms: u64) {
    let s = shared.read();
    if s.config.settings.vibration {
        engine::rumble_pulse(s.pad_slot, strength, ms.min(1000));
    }
}

// ---------- Library ----------

fn refresh_library(app: &AppHandle) -> Vec<Game> {
    let cfg = app.state::<SharedState>().read().config.clone();
    let games = library::scan(&cfg);
    let scope = app.asset_protocol_scope();
    for d in library::asset_dirs() {
        let _ = scope.allow_directory(&d, true);
    }
    for g in &games {
        for p in [&g.cover, &g.hero, &g.logo].into_iter().flatten() {
            let _ = scope.allow_file(p);
        }
    }
    let dirs: Vec<String> = games
        .iter()
        .filter(|g| !g.install_dir.is_empty())
        .map(|g| {
            let mut d = g.install_dir.to_lowercase().replace('/', "\\");
            if !d.ends_with('\\') {
                d.push('\\');
            }
            d
        })
        .collect();
    app.state::<SharedState>().write().game_dirs = dirs;
    *app.state::<Library>().0.write() = games.clone();
    games
}

#[tauri::command]
async fn get_library(app: AppHandle, refresh: bool) -> Vec<Game> {
    let cached = app.state::<Library>().0.read().clone();
    if !refresh && !cached.is_empty() {
        return cached;
    }
    tauri::async_runtime::spawn_blocking(move || refresh_library(&app)).await.unwrap_or_default()
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

#[tauri::command]
fn launch_game(app: AppHandle, shared: State<SharedState>, library: State<Library>, id: String) -> Result<(), String> {
    let game = library.0.read().iter().find(|g| g.id == id).cloned().ok_or("game not found")?;
    windows::hide_overlay(&app, false);
    system::shell_open(&game.launch, &game.args);
    let cfg = {
        let mut s = shared.write();
        s.config.recent_games.retain(|r| r.id != id);
        s.config.recent_games.insert(0, config::RecentGame { id, launched_at: now_secs() });
        s.config.recent_games.truncate(12);
        s.config_rev += 1;
        s.config.clone()
    };
    cfg.save().map_err(|e| e.to_string())
}

#[tauri::command]
fn browse(shared: State<SharedState>, path: Option<String>, mode: String) -> Result<library::Listing, String> {
    let cfg = shared.read().config.clone();
    library::browse(path.as_deref(), &mode, &cfg)
}

#[tauri::command]
async fn set_game_cover(app: AppHandle, id: String, image: Option<String>) -> Result<Vec<Game>, String> {
    library::set_cover(&id, image.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || refresh_library(&app)).await.map_err(|e| e.to_string())
}

/// Suggests a name for a program the user picked: its folder name for an exe deep in a
/// game folder, otherwise the file name.
#[tauri::command]
fn suggest_game_name(path: String) -> String {
    let p = std::path::Path::new(&path);
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let generic = ["game", "launcher", "start", "play", "win64", "binaries", "bin", "x64"];
    let mut dir = p.parent();
    while let Some(d) = dir {
        let n = d.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let lower = n.to_lowercase();
        if n.is_empty() || lower == "games" || lower.ends_with(':') {
            break;
        }
        if !generic.contains(&lower.as_str()) && !lower.starts_with("win") && lower != "platform" && lower != "steam" {
            return n;
        }
        dir = d.parent();
    }
    stem
}

// ---------- Windows and apps ----------

#[derive(Serialize)]
struct WindowEntry {
    #[serde(flatten)]
    info: system::WindowInfo,
    icon: Option<String>,
}

#[tauri::command]
async fn list_windows() -> Vec<WindowEntry> {
    tauri::async_runtime::spawn_blocking(|| {
        system::list_windows()
            .into_iter()
            .map(|w| {
                let icon = icons::icon_data_url(&w.path);
                WindowEntry { info: w, icon }
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
fn focus_window(app: AppHandle, hwnd: isize) {
    windows::hide_overlay(&app, false);
    system::focus_window(hwnd);
}

#[tauri::command]
fn close_window(hwnd: isize) {
    system::close_window(hwnd);
}

#[tauri::command]
async fn app_icon(path: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || icons::icon_data_url(&path)).await.ok().flatten()
}

#[derive(Serialize)]
struct SuggestedApp {
    name: String,
    path: String,
    args: String,
}

#[tauri::command]
fn suggested_apps() -> Vec<SuggestedApp> {
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
    let pf86 = std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into());
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let roaming = std::env::var("APPDATA").unwrap_or_default();
    let candidates: Vec<(&str, Vec<String>, &str)> = vec![
        ("Google Chrome", vec![format!(r"{pf}\Google\Chrome\Application\chrome.exe"), format!(r"{local}\Google\Chrome\Application\chrome.exe")], ""),
        ("Microsoft Edge", vec![format!(r"{pf86}\Microsoft\Edge\Application\msedge.exe"), format!(r"{pf}\Microsoft\Edge\Application\msedge.exe")], ""),
        ("Firefox", vec![format!(r"{pf}\Mozilla Firefox\firefox.exe")], ""),
        ("Brave", vec![format!(r"{pf}\BraveSoftware\Brave-Browser\Application\brave.exe"), format!(r"{local}\BraveSoftware\Brave-Browser\Application\brave.exe")], ""),
        ("Discord", vec![format!(r"{local}\Discord\Update.exe")], "--processStart Discord.exe"),
        ("Spotify", vec![format!(r"{roaming}\Spotify\Spotify.exe")], ""),
        ("Steam", vec![format!(r"{pf86}\Steam\steam.exe"), format!(r"{pf}\Steam\steam.exe")], ""),
        ("Epic Games Launcher", vec![format!(r"{pf86}\Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe"), format!(r"{pf}\Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe")], ""),
        ("VLC", vec![format!(r"{pf}\VideoLAN\VLC\vlc.exe")], ""),
        ("File Explorer", vec![r"C:\Windows\explorer.exe".into()], ""),
    ];
    let mut out = Vec::new();
    for (name, paths, args) in candidates {
        if let Some(p) = paths.into_iter().find(|p| std::path::Path::new(p).is_file()) {
            out.push(SuggestedApp { name: name.into(), path: p, args: args.into() });
        }
    }
    out
}

#[tauri::command]
fn open_target(app: AppHandle, path: String, args: String) {
    windows::hide_overlay(&app, false);
    system::shell_open(&path, &args);
}

// ---------- Actions ----------

#[tauri::command]
fn run_action(app: AppHandle, action: Action, hide: bool) {
    match &action {
        Action::Keyboard => {
            return if hide && app.state::<SharedState>().read().overlay_visible {
                windows::keyboard_from_overlay(&app)
            } else {
                windows::toggle_keyboard(&app)
            };
        }
        Action::ToggleMode => {
            app.state::<SharedState>().write().request_toggle_mode = true;
            return;
        }
        Action::Overlay { page } => return windows::show_overlay(&app, page.clone()),
        _ => {}
    }
    if hide {
        windows::hide_overlay(&app, true);
        // Give the previous window a moment to take focus before keys land in it
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(250));
            engine::run_action(&action);
        });
    } else {
        engine::run_action(&action);
    }
}

#[tauri::command]
fn get_volume() -> Option<system::VolumeInfo> {
    system::get_volume()
}

#[tauri::command]
fn set_volume(level: f32) {
    system::set_volume(level);
}

#[tauri::command]
fn set_mute(muted: bool) {
    system::set_mute(muted);
}

#[derive(Serialize)]
struct StatsInfo {
    cpu: f32,
    ram_used: u64,
    ram_total: u64,
    uptime: u64,
}

#[tauri::command]
fn get_stats(stats: State<Stats>) -> StatsInfo {
    let mut guard = stats.0.lock();
    let uptime = sysinfo::System::uptime().unwrap_or(0);
    let Some(s) = guard.as_mut() else {
        return StatsInfo { cpu: 0.0, ram_used: 0, ram_total: 0, uptime };
    };
    s.refresh_cpu_usage();
    s.refresh_memory();
    StatsInfo { cpu: s.global_cpu_usage(), ram_used: s.used_memory(), ram_total: s.total_memory(), uptime }
}

// ---------- Windows ----------

#[tauri::command]
fn hide_overlay(app: AppHandle) {
    windows::hide_overlay(&app, true);
}

#[tauri::command]
fn show_keyboard(app: AppHandle) {
    windows::show_keyboard(&app);
}

#[tauri::command]
fn hide_keyboard(app: AppHandle) {
    windows::hide_keyboard(&app);
}

#[tauri::command]
fn keyboard_type(text: String) {
    input::type_text(&text);
}

#[tauri::command]
fn keyboard_keys(keys: Vec<String>) {
    input::keys_tap(&input::resolve(&keys));
}

#[tauri::command]
fn keyboard_submit(app: AppHandle, text: String, enter: bool) {
    windows::submit_keyboard(&app, text, enter);
}

#[derive(Serialize)]
struct AppInfo {
    version: String,
    elevated: bool,
    autostart: bool,
    config_dir: String,
}

#[tauri::command]
fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        elevated: system::is_elevated(),
        autostart: system::autostart_enabled(),
        config_dir: config::config_dir().to_string_lossy().into(),
    }
}

#[tauri::command]
fn restart_as_admin(app: AppHandle) -> bool {
    if system::restart_as_admin() {
        app.exit(0);
        true
    } else {
        false
    }
}

#[tauri::command]
fn open_config_folder(app: AppHandle) {
    windows::hide_overlay(&app, false);
    system::shell_open(&config::config_dir().to_string_lossy(), "");
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open gamebar", true, None::<&str>)?;
    let keyboard = MenuItem::with_id(app, "keyboard", "On-screen keyboard", true, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", "Pause controller", true, false, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit PadPilot", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &keyboard, &pause, &sep, &quit])?;
    let pause_item = pause.clone();
    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("app icon"))
        .tooltip("PadPilot")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, ev| match ev.id().as_ref() {
            "open" => windows::show_overlay(app, None),
            "keyboard" => windows::toggle_keyboard(app),
            "pause" => {
                let shared = app.state::<SharedState>();
                let paused = !shared.read().paused;
                set_paused(app.clone(), shared, paused);
                let _ = pause_item.set_checked(paused);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                windows::toggle_overlay(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let first_run = !config::config_dir().join("config.json").exists();
    let autostarted = std::env::args().any(|a| a == "--autostart");
    let cfg = Config::load();
    if first_run {
        let _ = cfg.save();
    }
    let shared: SharedState = Arc::new(RwLock::new(Shared::new(cfg)));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            windows::show_overlay(app, None);
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(shared.clone())
        .manage(Library(RwLock::new(vec![])))
        .manage(Stats(Mutex::new(sysinfo::System::new().ok())))
        .setup(move |app| {
            let handle = app.handle().clone();
            build_tray(&handle)?;
            windows::setup_keyboard(&handle);
            if let Some(overlay) = app.get_webview_window("overlay") {
                let h = handle.clone();
                overlay.on_window_event(move |ev| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                        api.prevent_close();
                        windows::hide_overlay(&h, true);
                    }
                });
            }
            let lib_handle = handle.clone();
            std::thread::spawn(move || {
                refresh_library(&lib_handle);
                let _ = lib_handle.emit("library-updated", ());
            });
            let engine_handle = handle.clone();
            let engine_shared = shared.clone();
            std::thread::Builder::new()
                .name("padpilot-engine".into())
                .spawn(move || engine::Engine::new(engine_handle, engine_shared).run())?;
            if first_run || !autostarted {
                let h = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(600));
                    windows::show_overlay(&h, None);
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            reset_profile,
            get_status,
            key_list,
            set_capturing,
            set_paused,
            toggle_mode,
            pad_battery,
            rumble,
            get_library,
            launch_game,
            browse,
            set_game_cover,
            suggest_game_name,
            list_windows,
            focus_window,
            close_window,
            app_icon,
            suggested_apps,
            open_target,
            run_action,
            get_volume,
            set_volume,
            set_mute,
            get_stats,
            hide_overlay,
            show_keyboard,
            hide_keyboard,
            keyboard_type,
            keyboard_keys,
            keyboard_submit,
            app_info,
            restart_as_admin,
            open_config_folder,
            quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building PadPilot")
        .run(|_app, ev| {
            // Keep running in the tray when windows close
            if let tauri::RunEvent::ExitRequested { api, code, .. } = ev {
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}
