//! Finds installed games from Steam, Epic, GOG, the Xbox app, game folders and
//! games the user added by hand.

use crate::config::Config;
use serde::Serialize;
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use winreg::RegKey;
use winreg::enums::*;

#[derive(Debug, Clone, Serialize)]
pub struct Game {
    pub id: String,
    pub name: String,
    pub source: String,
    pub install_dir: String,
    /// URI or executable used to start the game
    pub launch: String,
    /// Portrait cover art (local file)
    pub cover: Option<String>,
    /// Wide hero art (local file)
    pub hero: Option<String>,
    /// Transparent logo (local file)
    pub logo: Option<String>,
    /// Arguments passed when `launch` is an executable
    pub args: String,
    /// The game's executable when known, used for its icon
    pub exe: Option<String>,
}

pub fn scan(cfg: &Config) -> Vec<Game> {
    let mut games = Vec::new();
    games.extend(steam());
    games.extend(epic());
    games.extend(gog());
    games.extend(xbox());
    // Games added by hand win over anything found in a folder for the same place
    let custom = custom_games(cfg);
    let known: Vec<String> = games.iter().chain(custom.iter()).filter_map(|g| norm_dir(&g.install_dir)).collect();
    for g in folder_games(&game_folder_roots(cfg)) {
        let Some(d) = norm_dir(&g.install_dir) else { continue };
        if known.iter().any(|k| k.starts_with(&d) || d.starts_with(k.as_str())) {
            continue;
        }
        games.push(g);
    }
    games.extend(custom);
    for g in &mut games {
        // A cover the user picked wins over store art
        if let Some(p) = cover_file(&g.id) {
            g.cover = Some(p.to_string_lossy().into());
        }
    }
    games.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    games.dedup_by(|a, b| a.id == b.id);
    games
}

fn norm_dir(d: &str) -> Option<String> {
    if d.trim().is_empty() {
        return None;
    }
    let mut s = d.to_lowercase().replace('/', "\\");
    if !s.ends_with('\\') {
        s.push('\\');
    }
    Some(s)
}

// ---------- Custom covers ----------

pub fn covers_dir() -> PathBuf {
    let d = crate::config::config_dir().join("covers");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn cover_stem(id: &str) -> String {
    id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '.' { c } else { '_' }).collect()
}

fn cover_file(id: &str) -> Option<PathBuf> {
    let dir = covers_dir();
    let stem = cover_stem(id);
    ["jpg", "jpeg", "png", "webp"].iter().map(|ext| dir.join(format!("{stem}.{ext}"))).find(|p| p.is_file())
}

/// Copies an image into the covers folder for a game, replacing any earlier one.
pub fn set_cover(id: &str, image: Option<&str>) -> Result<(), String> {
    while let Some(old) = cover_file(id) {
        std::fs::remove_file(old).map_err(|e| e.to_string())?;
    }
    if let Some(src) = image {
        let ext = Path::new(src).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "jpg".into());
        if !["jpg", "jpeg", "png", "webp"].contains(&ext.as_str()) {
            return Err("Pick a JPG, PNG or WebP image".into());
        }
        std::fs::copy(src, covers_dir().join(format!("{}.{ext}", cover_stem(id)))).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------- Games added by hand ----------

fn custom_games(cfg: &Config) -> Vec<Game> {
    cfg.custom_games
        .iter()
        .map(|c| {
            let p = Path::new(&c.path);
            let is_exe = p.extension().map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false);
            Game {
                id: c.id.clone(),
                name: c.name.clone(),
                source: "custom".into(),
                install_dir: if is_exe { p.parent().map(|d| d.to_string_lossy().to_string()).unwrap_or_default() } else { String::new() },
                launch: c.path.clone(),
                cover: None,
                hero: None,
                logo: None,
                args: c.args.clone(),
                exe: Some(c.path.clone()),
            }
        })
        .collect()
}

// ---------- Game folders (standalone installs) ----------

/// `Games` at the root of every drive, plus folders the user added.
pub fn game_folder_roots(cfg: &Config) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = (b'C'..=b'Z')
        .map(|d| PathBuf::from(format!("{}:\\Games", d as char)))
        .filter(|p| p.is_dir())
        .collect();
    for f in &cfg.settings.game_folders {
        let p = PathBuf::from(f);
        if p.is_dir() && !v.iter().any(|x| x.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy())) {
            v.push(p);
        }
    }
    v
}

/// Store library folders that sit inside a games folder; their own scanners handle them.
const CONTAINER_DIRS: &[&str] = &["steamlibrary", "steam", "epic games", "xboxgames", "gog games", "gog galaxy", "ea games", "ubisoft", "riot games", "battle.net"];

const SKIP_EXE: &[&str] = &[
    "unins", "redist", "setup", "install", "crash", "helper", "dxweb", "dxsetup", "prereq", "dotnet", "directx", "report",
    "cefprocess", "easyanticheat", "battleye", "8za", "7z", "update", "patch", "vc_", "vcredist", "uploader", "diagnostic",
    "protocolselector", "webview", "elevate", "service",
];

const SKIP_DIRS: &[&str] = &["_redist", "redist", "_commonredist", "commonredist", "directx", "dotnet", "__installer", "installer", "support", "prerequisites", "easyanticheat", "battleye"];

fn folder_games(roots: &[PathBuf]) -> Vec<Game> {
    let mut games = Vec::new();
    for root in roots {
        let Ok(rd) = std::fs::read_dir(root) else { continue };
        for e in rd.flatten() {
            let dir = e.path();
            if !dir.is_dir() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            let lower = name.to_lowercase();
            if CONTAINER_DIRS.contains(&lower.as_str()) || dir.join("steamapps").is_dir() || lower.starts_with('$') || lower.starts_with('.') {
                continue;
            }
            let Some(exe) = main_exe(&dir) else { continue };
            let exe_s = exe.to_string_lossy().to_string();
            games.push(Game {
                id: format!("local:{}", stable_hash(&dir.to_string_lossy().to_lowercase())),
                name,
                source: "local".into(),
                install_dir: dir.to_string_lossy().into(),
                launch: exe_s.clone(),
                cover: None,
                hero: None,
                logo: None,
                args: String::new(),
                exe: Some(exe_s),
            });
        }
    }
    games
}

/// The most likely game executable in a folder: the largest exe that is not an
/// installer, redistributable, crash reporter or similar helper.
pub fn main_exe(dir: &Path) -> Option<PathBuf> {
    let mut best: Option<(u64, PathBuf)> = None;
    let mut stack = vec![(dir.to_path_buf(), 0u32)];
    let mut seen = 0u32;
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            seen += 1;
            if seen > 6000 {
                break;
            }
            let p = e.path();
            let name = e.file_name().to_string_lossy().to_lowercase();
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() {
                if depth < 4 && !SKIP_DIRS.contains(&name.as_str()) {
                    stack.push((p, depth + 1));
                }
            } else if name.ends_with(".exe") && !SKIP_EXE.iter().any(|s| name.contains(s)) {
                let size = e.metadata().map(|m| m.len()).unwrap_or(0);
                if best.as_ref().map(|(s, _)| size > *s).unwrap_or(true) {
                    best = Some((size, p));
                }
            }
        }
    }
    best.map(|(_, p)| p)
}

fn stable_hash(s: &str) -> String {
    // FNV-1a, so the id stays the same between runs and versions
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

// ---------- File browser ----------

#[derive(Debug, Clone, Serialize)]
pub struct Entry {
    pub name: String,
    pub path: String,
    /// "drive", "place", "dir", "program", "image"
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Listing {
    pub path: Option<String>,
    pub parent: Option<String>,
    pub entries: Vec<Entry>,
}

/// Lists a folder for the controller file browser. With no path it lists drives and
/// common places. `mode` is "program", "image" or "folder".
pub fn browse(path: Option<&str>, mode: &str, cfg: &Config) -> Result<Listing, String> {
    let Some(path) = path.filter(|p| !p.is_empty()) else {
        let mut entries = Vec::new();
        let mut place = |name: &str, p: Option<PathBuf>| {
            if let Some(p) = p.filter(|p| p.is_dir()) {
                entries.push(Entry { name: name.into(), path: p.to_string_lossy().into(), kind: "place".into() });
            }
        };
        for r in game_folder_roots(cfg) {
            let label = format!("Games on {}", r.to_string_lossy().chars().next().unwrap_or('C'));
            place(&label, Some(r));
        }
        place("Desktop", dirs::desktop_dir());
        place("Downloads", dirs::download_dir());
        if mode == "image" {
            place("Pictures", dirs::picture_dir());
        } else {
            place("Program Files", std::env::var("ProgramFiles").ok().map(PathBuf::from));
            place("Program Files (x86)", std::env::var("ProgramFiles(x86)").ok().map(PathBuf::from));
        }
        for d in b'A'..=b'Z' {
            let root = format!("{}:\\", d as char);
            if Path::new(&root).exists() {
                entries.push(Entry { name: format!("Drive {}", d as char), path: root, kind: "drive".into() });
            }
        }
        return Ok(Listing { path: None, parent: None, entries });
    };
    let dir = Path::new(path);
    let rd = std::fs::read_dir(dir).map_err(|e| format!("Can't open this folder: {e}"))?;
    let mut dirs_v = Vec::new();
    let mut files = Vec::new();
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let lower = name.to_lowercase();
        if lower.starts_with('$') || lower.starts_with('.') || lower == "system volume information" || lower == "desktop.ini" {
            continue;
        }
        let Ok(ft) = e.file_type() else { continue };
        let p = e.path().to_string_lossy().to_string();
        if ft.is_dir() {
            dirs_v.push(Entry { name, path: p, kind: "dir".into() });
        } else {
            let ext = Path::new(&lower).extension().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
            let kind = match (mode, ext.as_str()) {
                ("program", "exe" | "lnk" | "url" | "bat" | "cmd") => "program",
                ("image", "jpg" | "jpeg" | "png" | "webp") => "image",
                _ => continue,
            };
            files.push(Entry { name, path: p, kind: kind.into() });
        }
    }
    let by_name = |a: &Entry, b: &Entry| a.name.to_lowercase().cmp(&b.name.to_lowercase());
    dirs_v.sort_by(by_name);
    files.sort_by(by_name);
    dirs_v.extend(files);
    let parent = dir.parent().map(|p| p.to_string_lossy().to_string());
    Ok(Listing { path: Some(path.to_string()), parent: Some(parent.unwrap_or_default()), entries: dirs_v })
}

/// Folders that hold images the UI is allowed to load through the asset protocol.
pub fn asset_dirs() -> Vec<PathBuf> {
    let mut v = vec![crate::config::config_dir()];
    if let Some(s) = steam_root() {
        v.push(s.join("appcache").join("librarycache"));
    }
    for d in xbox_roots() {
        v.push(d);
    }
    v
}

// ---------- Steam ----------

fn steam_root() -> Option<PathBuf> {
    let k = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Valve\Steam").ok()?;
    let p: String = k.get_value("SteamPath").ok()?;
    let p = PathBuf::from(p.replace('/', "\\"));
    p.is_dir().then_some(p)
}

/// Pulls `"key" "value"` pairs out of a Valve KeyValues file. Good enough for the flat
/// fields we need (path, appid, name, installdir).
fn vdf_values(text: &str, key: &str) -> Vec<String> {
    let mut out = Vec::new();
    let needle = format!("\"{key}\"");
    for line in text.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix(&needle) {
            let rest = rest.trim();
            if let Some(v) = rest.strip_prefix('"').and_then(|r| r.rfind('"').map(|i| &r[..i])) {
                out.push(v.replace("\\\\", "\\"));
            }
        }
    }
    out
}

const STEAM_SKIP: &[&str] = &["Steamworks Common Redistributables", "Steam Linux Runtime", "Proton", "SteamVR", "Steam Controller Configs"];

fn find_image(dir: &Path, names: &[&str]) -> Option<String> {
    for name in names {
        let p = dir.join(name);
        if p.is_file() {
            return Some(p.to_string_lossy().into());
        }
    }
    // Newer Steam clients keep art in hashed subfolders
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                for name in names {
                    let f = p.join(name);
                    if f.is_file() {
                        return Some(f.to_string_lossy().into());
                    }
                }
            }
        }
    }
    None
}

fn steam() -> Vec<Game> {
    let Some(root) = steam_root() else { return vec![] };
    let mut libs = vec![root.clone()];
    if let Ok(text) = std::fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")) {
        for p in vdf_values(&text, "path") {
            let p = PathBuf::from(p);
            if !libs.iter().any(|l| l.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy())) {
                libs.push(p);
            }
        }
    }
    let cache = root.join("appcache").join("librarycache");
    let mut games = Vec::new();
    for lib in libs {
        let apps = lib.join("steamapps");
        let Ok(rd) = std::fs::read_dir(&apps) else { continue };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(e.path()) else { continue };
            let (Some(appid), Some(title)) = (vdf_values(&text, "appid").into_iter().next(), vdf_values(&text, "name").into_iter().next()) else {
                continue;
            };
            if appid == "228980" || STEAM_SKIP.iter().any(|s| title.starts_with(s)) {
                continue;
            }
            let installdir = vdf_values(&text, "installdir").into_iter().next().unwrap_or_default();
            let app_cache = cache.join(&appid);
            let cover = find_image(&app_cache, &["library_600x900.jpg", "library_600x900_2x.jpg", "library_capsule.jpg"])
                .or_else(|| find_image(&cache, &[&format!("{appid}_library_600x900.jpg")]));
            let hero = find_image(&app_cache, &["library_hero.jpg", "header.jpg"])
                .or_else(|| find_image(&cache, &[&format!("{appid}_library_hero.jpg"), &format!("{appid}_header.jpg")]));
            let logo = find_image(&app_cache, &["logo.png"]).or_else(|| find_image(&cache, &[&format!("{appid}_logo.png")]));
            games.push(Game {
                id: format!("steam:{appid}"),
                name: title,
                source: "steam".into(),
                install_dir: apps.join("common").join(installdir).to_string_lossy().into(),
                launch: format!("steam://rungameid/{appid}"),
                cover,
                hero,
                logo,
                args: String::new(),
                exe: None,
            });
        }
    }
    games
}

// ---------- Epic ----------

fn epic() -> Vec<Game> {
    let dir = PathBuf::from(r"C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests");
    let Ok(rd) = std::fs::read_dir(&dir) else { return vec![] };
    let mut games = Vec::new();
    for e in rd.flatten() {
        if e.path().extension().map(|x| x != "item").unwrap_or(true) {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(e.path()) else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        if v["bIsIncompleteInstall"].as_bool().unwrap_or(false) {
            continue;
        }
        let cats = v["AppCategories"].as_array().map(|a| a.iter().filter_map(|c| c.as_str()).collect::<Vec<_>>()).unwrap_or_default();
        if !cats.is_empty() && !cats.contains(&"games") {
            continue;
        }
        let s = |k: &str| v[k].as_str().unwrap_or_default().to_string();
        let (name, app, ns, item) = (s("DisplayName"), s("AppName"), s("CatalogNamespace"), s("CatalogItemId"));
        if name.is_empty() || app.is_empty() {
            continue;
        }
        games.push(Game {
            id: format!("epic:{app}"),
            name,
            source: "epic".into(),
            install_dir: s("InstallLocation"),
            launch: format!("com.epicgames.launcher://apps/{ns}%3A{item}%3A{app}?action=launch&silent=true"),
            cover: None,
            hero: None,
            logo: None,
            args: String::new(),
            exe: None,
        });
    }
    games
}

// ---------- GOG ----------

fn gog() -> Vec<Game> {
    let Ok(k) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(r"SOFTWARE\WOW6432Node\GOG.com\Games") else {
        return vec![];
    };
    let mut games = Vec::new();
    for id in k.enum_keys().flatten() {
        let Ok(g) = k.open_subkey(&id) else { continue };
        let name: String = g.get_value("gameName").unwrap_or_default();
        let exe: String = g.get_value("exe").unwrap_or_default();
        let path: String = g.get_value("path").unwrap_or_default();
        if name.is_empty() || exe.is_empty() {
            continue;
        }
        games.push(Game {
            id: format!("gog:{id}"),
            name,
            source: "gog".into(),
            install_dir: path,
            launch: exe.clone(),
            cover: None,
            hero: None,
            logo: None,
            args: String::new(),
            exe: Some(exe),
        });
    }
    games
}

// ---------- Xbox app / Game Pass ----------

fn xbox_roots() -> Vec<PathBuf> {
    (b'C'..=b'Z')
        .map(|d| PathBuf::from(format!("{}:\\XboxGames", d as char)))
        .filter(|p| p.is_dir())
        .collect()
}

fn xml_attr(text: &str, tag: &str, attr: &str) -> Option<String> {
    let start = text.find(&format!("<{tag}"))?;
    let rest = &text[start..];
    let end = rest.find('>')?;
    let el = &rest[..end];
    let key = format!("{attr}=\"");
    let i = el.find(&key)? + key.len();
    let j = el[i..].find('"')?;
    Some(el[i..i + j].to_string())
}

fn package_families() -> HashMap<String, String> {
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", "Get-AppxPackage | ForEach-Object { $_.Name + '|' + $_.PackageFamilyName }"])
        .creation_flags(0x0800_0000)
        .output();
    let mut map = HashMap::new();
    if let Ok(o) = out {
        for line in String::from_utf8_lossy(&o.stdout).lines() {
            if let Some((n, f)) = line.trim().split_once('|') {
                map.insert(n.to_string(), f.to_string());
            }
        }
    }
    map
}

fn xbox() -> Vec<Game> {
    let roots = xbox_roots();
    if roots.is_empty() {
        return vec![];
    }
    let families = package_families();
    let mut games = Vec::new();
    for root in roots {
        let Ok(rd) = std::fs::read_dir(&root) else { continue };
        for e in rd.flatten() {
            let content = e.path().join("Content");
            let Ok(text) = std::fs::read_to_string(content.join("MicrosoftGame.config")) else { continue };
            let Some(ident) = xml_attr(&text, "Identity", "Name") else { continue };
            let name = xml_attr(&text, "ShellVisuals", "DefaultDisplayName").unwrap_or_else(|| e.file_name().to_string_lossy().into());
            let app_id = xml_attr(&text, "Executable", "Id").unwrap_or_else(|| "Game".into());
            let exe = xml_attr(&text, "Executable", "Name").unwrap_or_default();
            let img = |attr: &str| {
                xml_attr(&text, "ShellVisuals", attr)
                    .map(|rel| content.join(rel))
                    .filter(|p| p.is_file())
                    .map(|p| p.to_string_lossy().to_string())
            };
            let launch = match families.get(&ident) {
                Some(pfn) => format!("shell:AppsFolder\\{pfn}!{app_id}"),
                None => content.join(&exe).to_string_lossy().into(),
            };
            games.push(Game {
                id: format!("xbox:{ident}"),
                name,
                source: "xbox".into(),
                install_dir: content.to_string_lossy().into(),
                launch,
                cover: img("Square480x480Logo").or_else(|| img("Square150x150Logo")),
                hero: img("SplashScreenImage"),
                logo: img("StoreLogo"),
                args: String::new(),
                exe: None,
            });
        }
    }
    games
}
