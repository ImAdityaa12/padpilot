import { useEffect, useRef, useState } from "react";
import { Eye, Folder, FolderOpen, FolderSearch, Info, LogOut, Plus, ShieldCheck } from "lucide-react";
import { FileBrowser } from "../../components/FileBrowser";
import { api } from "../../lib/api";
import { useStore } from "../../lib/store";
import type { AppInfo, Config } from "../../lib/types";
import { useToast } from "../../components/Toast";
import { usePageNav } from "../Gamebar";

function Toggle({ title, sub, on, onChange, autofocus }: { title: string; sub?: string; on: boolean; onChange: (v: boolean) => void; autofocus?: boolean }) {
  return (
    <button className="row" data-nav data-autofocus={autofocus || undefined} onClick={() => onChange(!on)}>
      <span className="row-main">
        <div className="row-title">{title}</div>
        {sub && <div className="row-sub">{sub}</div>}
      </span>
      <span className="switch" role="switch" aria-checked={on} />
    </button>
  );
}

function Stepper({ title, sub, value, min, max, step, format, onChange }: {
  title: string;
  sub?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fn = (e: Event) => {
      const d = (e as CustomEvent<number>).detail;
      const { value: v, onChange: cb } = latest.current;
      const next = Math.min(max, Math.max(min, Math.round((v + d * step) / step) * step));
      if (next !== v) cb(Number(next.toFixed(3)));
    };
    el.addEventListener("nav-adjust", fn);
    return () => el.removeEventListener("nav-adjust", fn);
  }, [min, max, step]);
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <button ref={ref} className="row" data-nav data-adjust>
      <span className="row-main">
        <div className="row-title">{title}</div>
        {sub && <div className="row-sub">{sub}</div>}
      </span>
      <span className="stepper">
        <span className="stepper-track">
          <span className="stepper-fill" style={{ width: `${pct}%` }} />
        </span>
        <span className="stepper-value num">{format(value)}</span>
      </span>
    </button>
  );
}

export function SettingsPage() {
  const { config, saveConfig, status, refreshGames } = useStore();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [pickFolder, setPickFolder] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api.appInfo().then(setInfo);
  }, []);

  usePageNav([
    { b: "A", label: "Change" },
    { b: "Left", label: "Adjust" },
    { b: "B", label: "Close" },
  ]);

  if (!config) return null;
  const s = config.settings;
  const p = s.pointer;

  const set = (fn: (c: Config) => void) => {
    const next = structuredClone(config);
    fn(next);
    return saveConfig(next).catch((e) => toast(String(e)));
  };

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Settings</h1>
        <span className="page-sub">Changes apply right away</span>
      </div>
      <div className="settings">
        <div>
          <h3 className="section-label">General</h3>
          <div className="list">
            <Toggle
              autofocus
              title="Start with Windows"
              sub={info?.elevated ? "Starts as administrator at sign-in" : "Starts in the tray when you sign in"}
              on={s.start_with_windows}
              onChange={(v) => set((c) => void (c.settings.start_with_windows = v))}
            />
            <button className="row" data-nav onClick={() => set((c) => void (c.settings.overlay_button = s.overlay_button === "Guide" ? "ViewMenu" : "Guide"))}>
              <span className="row-main">
                <div className="row-title">Open the gamebar with</div>
                <div className="row-sub">
                  {status && !status.has_guide ? "This controller's Home button is not visible to Windows, so use View + Menu" : "View + Menu always works too"}
                </div>
              </span>
              <span className="segmented">
                <span className="segment" aria-pressed={s.overlay_button === "Guide"}>Home button</span>
                <span className="segment" aria-pressed={s.overlay_button === "ViewMenu"}>View + Menu</span>
              </span>
            </button>
            <Toggle title="Vibration" sub="A short pulse when the mode changes" on={s.vibration} onChange={(v) => set((c) => void (c.settings.vibration = v))} />
            <Toggle title="Pause the controller" sub="Stops mouse and keyboard control until you turn it back on" on={!!status?.paused} onChange={(v) => api.setPaused(v)} />
          </div>

          <h3 className="section-label" style={{ marginTop: "2rem" }}>Games</h3>
          <div className="list">
            <Toggle
              title="Switch to game mode on its own"
              sub="When a game from your library is in front, the pad goes straight to the game"
              on={s.auto_game_mode}
              onChange={(v) => set((c) => void (c.settings.auto_game_mode = v))}
            />
            <Toggle
              title="Treat fullscreen apps as games"
              sub="Browsers and video players are left out"
              on={s.fullscreen_is_game}
              onChange={(v) => set((c) => void (c.settings.fullscreen_is_game = v))}
            />
            <Stepper title="Hold time" sub="How long a hold binding waits" value={s.long_press_ms} min={250} max={1500} step={50} format={(v) => `${v} ms`} onChange={(v) => set((c) => void (c.settings.long_press_ms = v))} />
            <Stepper title="Double tap window" value={s.double_tap_ms} min={150} max={500} step={10} format={(v) => `${v} ms`} onChange={(v) => set((c) => void (c.settings.double_tap_ms = v))} />
          </div>

          <h3 className="section-label" style={{ marginTop: "2rem" }}>Library</h3>
          <div className="list">
            <div className="row">
              <span className="row-icon"><FolderSearch /></span>
              <span className="row-main">
                <div className="row-title">Games folders</div>
                <div className="row-sub">A Games folder at the root of any drive is always scanned. Each folder inside is one game</div>
              </span>
            </div>
            {s.game_folders.map((f) => (
              <button
                key={f}
                className="row"
                data-nav
                onClick={() => {
                  set((c) => void (c.settings.game_folders = c.settings.game_folders.filter((x) => x !== f)));
                  refreshGames();
                  toast("Folder removed");
                }}
              >
                <span className="row-icon"><Folder /></span>
                <span className="row-main"><div className="row-title">{f}</div><div className="row-sub">Select to stop scanning it</div></span>
              </button>
            ))}
            <button className="row" data-nav onClick={() => setPickFolder(true)}>
              <span className="row-icon"><Plus /></span>
              <span className="row-main"><div className="row-title">Add a games folder</div></span>
            </button>
            {config.hidden_games.length > 0 && (
              <button
                className="row"
                data-nav
                onClick={() => {
                  set((c) => void (c.hidden_games = []));
                  toast("Hidden games are back in your library");
                }}
              >
                <span className="row-icon"><Eye /></span>
                <span className="row-main">
                  <div className="row-title">Show hidden games</div>
                  <div className="row-sub num">{config.hidden_games.length} hidden</div>
                </span>
              </button>
            )}
          </div>
        </div>

        <div>
          <h3 className="section-label">Pointer</h3>
          <div className="list">
            <Stepper title="Pointer speed" value={p.speed} min={400} max={4000} step={100} format={(v) => `${v}`} onChange={(v) => set((c) => void (c.settings.pointer.speed = v))} />
            <Stepper title="Response curve" sub="Higher gives finer control near the center" value={p.curve} min={1} max={3.5} step={0.1} format={(v) => v.toFixed(1)} onChange={(v) => set((c) => void (c.settings.pointer.curve = v))} />
            <Stepper title="Stick deadzone" sub="Raise it if the pointer drifts on its own" value={p.deadzone} min={0.04} max={0.4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((c) => void (c.settings.pointer.deadzone = v))} />
            <Stepper title="Slow pointer" sub="Speed while the slow button is held" value={p.precision_factor} min={0.1} max={0.8} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((c) => void (c.settings.pointer.precision_factor = v))} />
            <Stepper title="Scroll speed" value={p.scroll_speed} min={400} max={5000} step={100} format={(v) => `${v}`} onChange={(v) => set((c) => void (c.settings.pointer.scroll_speed = v))} />
            <Toggle title="Smooth scrolling" sub="Turn off if an app scrolls in big jumps or not at all" on={p.smooth_scroll} onChange={(v) => set((c) => void (c.settings.pointer.smooth_scroll = v))} />
          </div>

          <h3 className="section-label" style={{ marginTop: "2rem" }}>Permissions</h3>
          <div className="list">
            {info?.elevated ? (
              <div className="row">
                <span className="row-icon"><ShieldCheck /></span>
                <span className="row-main">
                  <div className="row-title">Running as administrator</div>
                  <div className="row-sub">The pad also works in Task Manager and admin windows</div>
                </span>
              </div>
            ) : (
              <button className="row" data-nav onClick={() => api.restartAsAdmin().then((ok) => !ok && toast("Windows did not allow it"))}>
                <span className="row-icon"><ShieldCheck /></span>
                <span className="row-main">
                  <div className="row-title">Restart as administrator</div>
                  <div className="row-sub">Needed to control Task Manager, installers and other admin windows</div>
                </span>
              </button>
            )}
          </div>

          <h3 className="section-label" style={{ marginTop: "2rem" }}>About</h3>
          <div className="list">
            <div className="row">
              <span className="row-icon"><Info /></span>
              <span className="row-main">
                <div className="row-title">PadPilot <span className="num" style={{ color: "var(--muted)" }}>{info?.version}</span></div>
                <div className="row-sub">{status?.connected ? `Controller connected${status.has_guide ? ", Home button available" : ""}` : "No controller connected"}</div>
              </span>
            </div>
            <button className="row" data-nav onClick={() => api.openConfigFolder()}>
              <span className="row-icon"><FolderOpen /></span>
              <span className="row-main">
                <div className="row-title">Open settings folder</div>
                <div className="row-sub">Drop a cover image named after a game id into the covers folder to replace its art</div>
              </span>
            </button>
            <button className="row btn-danger" data-nav onClick={() => api.quitApp()}>
              <span className="row-icon"><LogOut /></span>
              <span className="row-main"><div className="row-title">Quit PadPilot</div></span>
            </button>
          </div>
        </div>
      </div>
      {pickFolder && (
        <FileBrowser
          mode="folder"
          onClose={() => setPickFolder(false)}
          onPick={async (path) => {
            setPickFolder(false);
            await set((c) => {
              if (!c.settings.game_folders.some((f) => f.toLowerCase() === path.toLowerCase())) c.settings.game_folders.push(path);
            });
            await refreshGames();
            toast("Folder added, its games are in your library");
          }}
        />
      )}
    </>
  );
}
