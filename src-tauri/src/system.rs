//! Windows integration: audio, power, windows and processes, elevation and autostart.

use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::Path;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender};
use windows::Win32::Security::{GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation};
use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx};
use windows::Win32::System::Power::SetSuspendState;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::Input::KeyboardAndMouse::SetFocus;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{BOOL, HSTRING, PCWSTR, PWSTR, w};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// ---------- Audio ----------

fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let dev = en.GetDefaultAudioEndpoint(eRender, eConsole)?;
        dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
    }
}

#[derive(Serialize)]
pub struct VolumeInfo {
    pub level: f32,
    pub muted: bool,
}

pub fn get_volume() -> Option<VolumeInfo> {
    let ep = endpoint().ok()?;
    unsafe {
        let level = ep.GetMasterVolumeLevelScalar().ok()?;
        let muted = ep.GetMute().ok()?.as_bool();
        Some(VolumeInfo { level, muted })
    }
}

pub fn set_volume(level: f32) {
    if let Ok(ep) = endpoint() {
        unsafe {
            let _ = ep.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null());
            if level > 0.0 {
                let _ = ep.SetMute(false, std::ptr::null());
            }
        }
    }
}

pub fn set_mute(muted: bool) {
    if let Ok(ep) = endpoint() {
        unsafe {
            let _ = ep.SetMute(muted, std::ptr::null());
        }
    }
}

// ---------- Power ----------

pub fn sleep() {
    unsafe {
        let _ = SetSuspendState(false, false, false);
    }
}

pub fn lock() {
    unsafe {
        let _ = windows::Win32::System::Shutdown::LockWorkStation();
    }
}

pub fn run_hidden(program: &str, args: &[&str]) {
    let _ = std::process::Command::new(program).args(args).creation_flags(CREATE_NO_WINDOW).spawn();
}

pub fn shutdown() {
    run_hidden("shutdown", &["/s", "/t", "0"]);
}

pub fn restart() {
    run_hidden("shutdown", &["/r", "/t", "0"]);
}

pub fn sign_out() {
    run_hidden("shutdown", &["/l"]);
}

// ---------- Opening things ----------

pub fn shell_open(target: &str, args: &str) {
    unsafe {
        let t = HSTRING::from(target);
        let a = HSTRING::from(args);
        // Only real file paths get a working directory; URLs and shell: links do not
        let dir = if Path::new(target).is_file() {
            Path::new(target).parent().map(|p| HSTRING::from(p.as_os_str())).unwrap_or_default()
        } else {
            HSTRING::new()
        };
        let params = if args.is_empty() { PCWSTR::null() } else { PCWSTR(a.as_ptr()) };
        let dirp = if dir.is_empty() { PCWSTR::null() } else { PCWSTR(dir.as_ptr()) };
        ShellExecuteW(None, w!("open"), PCWSTR(t.as_ptr()), params, dirp, SW_SHOWNORMAL);
    }
}

pub fn run_command(command: &str) {
    let _ = std::process::Command::new("cmd").raw_arg(format!("/C {command}")).creation_flags(CREATE_NO_WINDOW).spawn();
}

// ---------- Processes and windows ----------

pub fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        ok.ok()?;
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

pub fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
    }
    pid
}

fn window_title(hwnd: HWND) -> String {
    let mut buf = [0u16; 512];
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

pub fn exe_name(path: &str) -> String {
    Path::new(path).file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default()
}

#[derive(Debug, Clone, Default)]
pub struct Foreground {
    pub hwnd: isize,
    pub path: String,
    pub exe: String,
    pub fullscreen: bool,
}

pub fn foreground() -> Foreground {
    describe(unsafe { GetForegroundWindow() }.0 as isize)
}

/// The program behind a window, and whether it fills its screen.
pub fn describe(hwnd: isize) -> Foreground {
    let h = HWND(hwnd as *mut _);
    if h.0.is_null() || !unsafe { IsWindow(Some(h)) }.as_bool() {
        return Foreground::default();
    }
    let path = process_path(window_pid(h)).unwrap_or_default();
    let exe = exe_name(&path);
    Foreground { hwnd, fullscreen: is_fullscreen(h), path, exe }
}

fn is_fullscreen(hwnd: HWND) -> bool {
    unsafe {
        let shell = GetShellWindow();
        let desktop = GetDesktopWindow();
        if hwnd == shell || hwnd == desktop {
            return false;
        }
        let mut class = [0u16; 64];
        let n = GetClassNameW(hwnd, &mut class);
        let class = String::from_utf16_lossy(&class[..n.max(0) as usize]);
        if class == "WorkerW" || class == "Progman" {
            return false;
        }
        // A maximized app keeps its title bar and its invisible borders spill past the screen,
        // so it can look fullscreen by size alone. Fullscreen games drop the title bar.
        let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
        if style & WS_CAPTION.0 == WS_CAPTION.0 {
            return false;
        }
        let mut r = RECT::default();
        if GetWindowRect(hwnd, &mut r).is_err() {
            return false;
        }
        let mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(mon, &mut mi).as_bool() {
            return false;
        }
        let m = mi.rcMonitor;
        r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom
    }
}

/// Bounds of the monitor the given window (or the foreground window) is on, in physical pixels.
pub fn monitor_rect(hwnd: Option<isize>) -> (i32, i32, i32, i32) {
    unsafe {
        let h = hwnd.map(|h| HWND(h as *mut _)).unwrap_or_else(|| GetForegroundWindow());
        let mon = MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(mon, &mut mi);
        let m = mi.rcMonitor;
        (m.left, m.top, m.right - m.left, m.bottom - m.top)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct WindowInfo {
    pub hwnd: isize,
    pub title: String,
    pub exe: String,
    pub path: String,
    pub minimized: bool,
}

fn is_switchable(hwnd: HWND) -> bool {
    unsafe {
        if !IsWindowVisible(hwnd).as_bool() {
            return false;
        }
        if GetWindow(hwnd, GW_OWNER).map(|o| !o.0.is_null()).unwrap_or(false) {
            return false;
        }
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if ex & WS_EX_TOOLWINDOW.0 != 0 || ex & WS_EX_NOACTIVATE.0 != 0 {
            return false;
        }
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
        if cloaked != 0 {
            return false;
        }
        GetWindowTextLengthW(hwnd) > 0
    }
}

unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let list = unsafe { &mut *(lparam.0 as *mut Vec<HWND>) };
    if is_switchable(hwnd) {
        list.push(hwnd);
    }
    TRUE
}

pub fn list_windows() -> Vec<WindowInfo> {
    let mut hwnds: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(enum_cb), LPARAM(&mut hwnds as *mut _ as isize));
    }
    let own = std::process::id();
    hwnds
        .into_iter()
        .filter_map(|h| {
            let pid = window_pid(h);
            if pid == own {
                return None;
            }
            let path = process_path(pid).unwrap_or_default();
            let exe = exe_name(&path);
            if exe == "textinputhost.exe" || exe == "applicationframehost.exe" && window_title(h).is_empty() {
                return None;
            }
            Some(WindowInfo {
                hwnd: h.0 as isize,
                title: window_title(h),
                minimized: unsafe { IsIconic(h).as_bool() },
                exe,
                path,
            })
        })
        .collect()
}

/// Brings a window to the front, working around the foreground lock.
pub fn focus_window(hwnd: isize) {
    unsafe {
        let h = HWND(hwnd as *mut _);
        if !IsWindow(Some(h)).as_bool() {
            return;
        }
        if IsIconic(h).as_bool() {
            let _ = ShowWindow(h, SW_RESTORE);
        }
        crate::input::nudge();
        let fg = GetForegroundWindow();
        let fg_thread = GetWindowThreadProcessId(fg, None);
        let me = GetCurrentThreadId();
        let attached = fg_thread != 0 && fg_thread != me && AttachThreadInput(me, fg_thread, true).as_bool();
        let _ = BringWindowToTop(h);
        let _ = SetForegroundWindow(h);
        let _ = SetFocus(Some(h));
        if attached {
            let _ = AttachThreadInput(me, fg_thread, false);
        }
    }
}

pub fn close_window(hwnd: isize) {
    unsafe {
        let _ = PostMessageW(Some(HWND(hwnd as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0));
    }
}

/// Makes a window never take focus when shown or clicked (used by the on-screen keyboard).
pub fn make_no_activate(hwnd: isize) {
    unsafe {
        let h = HWND(hwnd as *mut _);
        let ex = GetWindowLongW(h, GWL_EXSTYLE) as u32;
        SetWindowLongW(h, GWL_EXSTYLE, (ex | WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0 | WS_EX_TOPMOST.0) as i32);
    }
}

/// Switches a window between never taking focus and taking it like a normal window.
pub fn set_no_activate(hwnd: isize, on: bool) {
    unsafe {
        let h = HWND(hwnd as *mut _);
        let ex = GetWindowLongW(h, GWL_EXSTYLE) as u32;
        let ex = if on { ex | WS_EX_NOACTIVATE.0 } else { ex & !WS_EX_NOACTIVATE.0 };
        SetWindowLongW(h, GWL_EXSTYLE, ex as i32);
    }
}

/// Hides a window that was shown with `show_no_activate`. Tauri's own hide() is skipped
/// for such windows because Tauri never saw them become visible.
pub fn hide_native(hwnd: isize) {
    unsafe {
        let _ = ShowWindow(HWND(hwnd as *mut _), SW_HIDE);
    }
}

pub fn show_no_activate(hwnd: isize) {
    unsafe {
        let h = HWND(hwnd as *mut _);
        let _ = ShowWindow(h, SW_SHOWNOACTIVATE);
        let _ = SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
}

// ---------- Elevation and autostart ----------

pub fn is_elevated() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elev = TOKEN_ELEVATION::default();
        let mut len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elev as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut len,
        );
        let _ = CloseHandle(token);
        ok.is_ok() && elev.TokenIsElevated != 0
    }
}

pub fn restart_as_admin() -> bool {
    let Ok(exe) = std::env::current_exe() else { return false };
    unsafe {
        let r = ShellExecuteW(None, w!("runas"), &HSTRING::from(exe.as_os_str()), w!("--elevated"), None, SW_SHOWNORMAL);
        r.0 as isize > 32
    }
}

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const TASK_NAME: &str = "PadPilot";

pub fn set_autostart(enabled: bool) -> Result<(), String> {
    use winreg::RegKey;
    use winreg::enums::*;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_str = exe.to_string_lossy().to_string();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu.create_subkey(RUN_KEY).map_err(|e| e.to_string())?;
    // When running as admin, a scheduled task starts PadPilot elevated at sign-in, so it can
    // also control admin windows. A plain Run entry can never start elevated.
    let elevated = is_elevated();
    if enabled {
        if elevated {
            let tr = format!("\"{exe_str}\" --autostart");
            let out = std::process::Command::new("schtasks")
                .args(["/Create", "/F", "/TN", TASK_NAME, "/SC", "ONLOGON", "/RL", "HIGHEST", "/TR", &tr])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| e.to_string())?;
            if out.status.success() {
                let _ = key.delete_value("PadPilot");
                return Ok(());
            }
        }
        key.set_value("PadPilot", &format!("\"{exe_str}\" --autostart")).map_err(|e| e.to_string())?;
    } else {
        let _ = key.delete_value("PadPilot");
        if elevated {
            let _ = std::process::Command::new("schtasks")
                .args(["/Delete", "/F", "/TN", TASK_NAME])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
    }
    Ok(())
}

pub fn autostart_enabled() -> bool {
    use winreg::RegKey;
    use winreg::enums::*;
    let in_run = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(RUN_KEY)
        .and_then(|k| k.get_value::<String, _>("PadPilot"))
        .is_ok();
    if in_run {
        return true;
    }
    std::process::Command::new("schtasks")
        .args(["/Query", "/TN", TASK_NAME])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}
