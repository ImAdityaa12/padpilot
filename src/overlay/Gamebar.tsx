import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppWindow, BatteryFull, BatteryLow, BatteryMedium, Gamepad2, House, LayoutGrid, PanelsTopLeft, Plug, Settings2, Volume2, VolumeX } from "lucide-react";
import { api, listen } from "../lib/api";
import { dispatch, ensureFocus, scrollBy, useNavLayer } from "../lib/nav";
import { useStore } from "../lib/store";
import type { NavAction, Stats } from "../lib/types";
import { BrandMark, Glyph, Prompts, type PromptDef } from "../components/Glyph";
import { formatBytes } from "../lib/labels";
import { Home } from "./pages/Home";
import { Library } from "./pages/Library";
import { Apps } from "./pages/Apps";
import { Windows } from "./pages/Windows";
import { Controls } from "./pages/Controls";
import { SettingsPage } from "./pages/Settings";

const TABS = [
  { id: "home", label: "Home", icon: House, Page: Home },
  { id: "library", label: "Library", icon: LayoutGrid, Page: Library },
  { id: "apps", label: "Apps", icon: AppWindow, Page: Apps },
  { id: "windows", label: "Windows", icon: PanelsTopLeft, Page: Windows },
  { id: "controls", label: "Controls", icon: Gamepad2, Page: Controls },
  { id: "settings", label: "Settings", icon: Settings2, Page: SettingsPage },
] as const;

export type TabId = (typeof TABS)[number]["id"];

interface PageApi {
  setPrompts: (p: PromptDef[]) => void;
  setHandler: (h: ((a: NavAction) => boolean | void) | null) => void;
  goTo: (id: TabId) => void;
  visible: boolean;
  volume: { level: number; muted: boolean } | null;
  setVolume: (v: { level: number; muted: boolean }) => void;
}

const PageCtx = createContext<PageApi | null>(null);

export function usePage() {
  const c = useContext(PageCtx);
  if (!c) throw new Error("usePage outside Gamebar");
  return c;
}

/** Sets the footer prompts and the page's controller handler while the page is shown. */
export function usePageNav(prompts: PromptDef[], handler?: (a: NavAction) => boolean | void) {
  const { setPrompts, setHandler } = usePage();
  const h = useRef(handler);
  h.current = handler;
  const key = JSON.stringify(prompts);
  useEffect(() => {
    setPrompts(prompts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    setHandler((a) => h.current?.(a));
    return () => setHandler(null);
  }, [setHandler]);
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(t);
  }, []);
  return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function Gamebar() {
  const { status } = useStore();
  const [tab, setTab] = useState<TabId>("home");
  const [prompts, setPrompts] = useState<PromptDef[]>([]);
  const [visible, setVisible] = useState(true);
  const [battery, setBattery] = useState<{ kind: string; level: string } | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [volume, setVolume] = useState<{ level: number; muted: boolean } | null>(null);
  const handler = useRef<((a: NavAction) => boolean | void) | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const clock = useClock();

  const setHandler = useCallback((h: ((a: NavAction) => boolean | void) | null) => {
    handler.current = h;
  }, []);

  const goTo = useCallback((id: TabId) => {
    setTab(id);
    requestAnimationFrame(() => requestAnimationFrame(() => ensureFocus(true)));
  }, []);

  const cycle = useCallback(
    (d: number) => {
      const i = TABS.findIndex((t) => t.id === tab);
      goTo(TABS[(i + d + TABS.length) % TABS.length].id);
    },
    [tab, goTo],
  );

  const nudgeVolume = useCallback(
    (d: number) => {
      const level = Math.min(1, Math.max(0, Math.round(((volume?.level ?? 0.5) + d) * 20) / 20));
      setVolume({ level, muted: false });
      api.setVolume(level);
    },
    [volume],
  );

  useNavLayer(pageRef, (a) => {
    if (handler.current?.(a)) return true;
    switch (a) {
      case "lb": cycle(-1); return true;
      case "rb": cycle(1); return true;
      case "lt": nudgeVolume(-0.05); return true;
      case "rt": nudgeVolume(0.05); return true;
      case "back": api.hideOverlay(); return true;
    }
    return false;
  });

  const refresh = useCallback(() => {
    api.padBattery().then(setBattery);
    api.getStats().then(setStats);
    api.getVolume().then(setVolume);
  }, []);

  useEffect(() => {
    refresh();
    const t = window.setInterval(() => api.getStats().then(setStats), 3000);
    const subs = [
      listen<NavAction>("nav", dispatch),
      listen<number>("scroll", scrollBy),
      listen<string | null>("overlay-shown", (page) => {
        setVisible(true);
        refresh();
        if (page && TABS.some((t) => t.id === page)) goTo(page as TabId);
        else requestAnimationFrame(() => ensureFocus(true));
      }),
      listen<null>("overlay-hidden", () => setVisible(false)),
    ];
    return () => {
      window.clearInterval(t);
      subs.forEach((p) => p.then((u) => u()));
    };
  }, [refresh, goTo]);

  const Page = TABS.find((t) => t.id === tab)!.Page;
  const modeLabel = !status?.connected
    ? "No controller"
    : status.paused
      ? "Paused"
      : status.mode === "game"
        ? "Game mode"
        : status.mode === "app"
          ? status.profile_name
          : "Desktop mode";

  const BatteryIcon = !battery || battery.kind === "disconnected" ? Plug : battery.kind === "wired" ? Plug : battery.level === "low" || battery.level === "empty" ? BatteryLow : battery.level === "medium" ? BatteryMedium : BatteryFull;
  const batteryLabel = !status?.connected ? "Not connected" : battery?.kind === "wired" ? "Wired" : battery?.kind === "unknown" || !battery ? "Connected" : battery.level[0].toUpperCase() + battery.level.slice(1);

  return (
    <PageCtx.Provider value={{ setPrompts, setHandler, goTo, visible, volume, setVolume }}>
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <BrandMark />
            PadPilot
            <span className="brand-mode">{modeLabel}</span>
          </div>
          <nav className="tabs" role="tablist">
            <Glyph b="LB" />
            {TABS.map((t) => (
              <button key={t.id} className="tab" role="tab" aria-selected={t.id === tab} onClick={() => goTo(t.id)}>
                <t.icon />
                {t.label}
              </button>
            ))}
            <Glyph b="RB" />
          </nav>
          <div className="topbar-right">
            <span className="meter">
              {volume?.muted ? <VolumeX /> : <Volume2 />}
              <span className="num">{volume ? Math.round(volume.level * 100) : "–"}</span>
            </span>
            <span className="meter">
              <BatteryIcon />
              {batteryLabel}
            </span>
            <span className="clock num">{clock}</span>
          </div>
        </header>
        <main className="content">
          <div className="page" ref={pageRef} data-scroll key={tab}>
            <div className="page-inner">
              <Page />
            </div>
          </div>
        </main>
        <footer className="footer">
          <Prompts items={[...prompts, { b: "LT", label: "Volume" }]} />
          <div className="footer-meta num">
            {stats && <span>CPU {Math.round(stats.cpu)}%</span>}
            {stats && stats.ram_total > 0 && (
              <span>
                RAM {formatBytes(stats.ram_used)} of {formatBytes(stats.ram_total)}
              </span>
            )}
          </div>
        </footer>
      </div>
    </PageCtx.Provider>
  );
}
