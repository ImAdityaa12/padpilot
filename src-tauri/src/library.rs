//! Finds installed games from Steam, Epic, GOG and the Xbox app.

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
}

pub fn scan() -> Vec<Game> {
    let mut games = Vec::new();
    games.extend(steam());
    games.extend(epic());
    games.extend(gog());
    games.extend(xbox());
    let custom = crate::config::config_dir().join("covers");
    for g in &mut games {
        // A cover the user dropped in %APPDATA%\PadPilot\covers wins over store art
        for ext in ["jpg", "png", "webp"] {
            let p = custom.join(format!("{}.{ext}", g.id.replace(':', "_")));
            if p.is_file() {
                g.cover = Some(p.to_string_lossy().into());
            }
        }
    }
    games.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    games.dedup_by(|a, b| a.id == b.id);
    games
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
            launch: exe,
            cover: None,
            hero: None,
            logo: None,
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
            });
        }
    }
    games
}
