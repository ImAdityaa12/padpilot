import { useCallback, useEffect, useState } from "react";
import { Minus } from "lucide-react";
import { api } from "../../lib/api";
import { getFocused } from "../../lib/nav";
import { uid, useStore } from "../../lib/store";
import type { WindowEntry } from "../../lib/types";
import { Dialog } from "../../components/Dialog";
import { useToast } from "../../components/Toast";
import { usePageNav } from "../Gamebar";
import { GameEditor } from "../GameDialogs";

export function Windows() {
  const [windows, setWindows] = useState<WindowEntry[] | null>(null);
  const [menuFor, setMenuFor] = useState<WindowEntry | null>(null);
  const [addGame, setAddGame] = useState<string | null>(null);
  const { config, updateConfig } = useStore();
  const toast = useToast();

  const load = useCallback(() => api.listWindows().then(setWindows), []);
  useEffect(() => {
    load();
  }, [load]);

  const focusedWindow = () => {
    const h = Number(getFocused()?.dataset.hwnd);
    return windows?.find((w) => w.hwnd === h) ?? null;
  };

  const close = (w: WindowEntry) => {
    api.closeWindow(w.hwnd);
    setWindows((list) => list?.filter((x) => x.hwnd !== w.hwnd) ?? null);
    window.setTimeout(load, 600);
  };

  usePageNav(
    [
      { b: "A", label: "Switch to" },
      { b: "X", label: "Close window" },
      { b: "Y", label: "More" },
      { b: "B", label: "Close" },
    ],
    (a) => {
      const w = focusedWindow();
      if (a === "x" && w) {
        close(w);
        return true;
      }
      if (a === "y" && w) {
        setMenuFor(w);
        return true;
      }
      return false;
    },
  );

  const name = (w: WindowEntry) => w.exe.replace(/\.exe$/i, "");
  const isGame = (w: WindowEntry) => config?.settings.game_exes.some((e) => e.toLowerCase() === w.exe) ?? false;
  const isPinned = (w: WindowEntry) => config?.pinned_apps.some((p) => p.path.toLowerCase() === w.path.toLowerCase()) ?? false;
  const inLibrary = (w: WindowEntry) => config?.custom_games.some((g) => g.path.toLowerCase() === w.path.toLowerCase()) ?? false;
  const hasProfile = (w: WindowEntry) => config?.profiles.some((p) => p.match_exe.includes(w.exe)) ?? false;

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Open windows</h1>
        <span className="page-sub num">{windows ? `${windows.length} open` : "Loading"}</span>
      </div>
      {windows && windows.length === 0 && (
        <div className="empty">
          <div className="empty-title">Nothing open</div>
          <div>Windows you open show up here so you can jump between them</div>
        </div>
      )}
      <div className="list">
        {windows?.map((w, i) => (
          <button key={w.hwnd} className="row" data-nav data-hwnd={w.hwnd} data-autofocus={i === 0 || undefined} onClick={() => api.focusWindow(w.hwnd)}>
            <span className="row-icon">{w.icon ? <img src={w.icon} alt="" /> : <span className="app-letter" style={{ width: "1.6rem", height: "1.6rem", fontSize: "0.75rem" }}>{name(w)[0]?.toUpperCase()}</span>}</span>
            <span className="row-main">
              <div className="row-title">{w.title}</div>
              <div className="row-sub">{name(w)}</div>
            </span>
            <span className="row-value">
              {w.minimized && (
                <>
                  <Minus /> Minimized
                </>
              )}
              {isGame(w) && "Game"}
            </span>
          </button>
        ))}
      </div>

      {menuFor && (
        <Dialog title={menuFor.title} sub={name(menuFor)} onClose={() => setMenuFor(null)}>
          <div className="list">
            <button className="row" data-nav data-autofocus onClick={() => { api.focusWindow(menuFor.hwnd); setMenuFor(null); }}>
              <span className="row-main"><div className="row-title">Switch to this window</div></span>
            </button>
            {menuFor.path && !isPinned(menuFor) && (
              <button
                className="row"
                data-nav
                onClick={() => {
                  updateConfig((c) => {
                    c.pinned_apps.push({ id: uid(), name: name(menuFor).replace(/^./, (s) => s.toUpperCase()), path: menuFor.path, args: "" });
                    return c;
                  }).then(() => toast("Pinned to Apps"));
                  setMenuFor(null);
                }}
              >
                <span className="row-main">
                  <div className="row-title">Pin to Apps</div>
                  <div className="row-sub">Open it from the gamebar any time</div>
                </span>
              </button>
            )}
            {menuFor.path && /\.exe$/i.test(menuFor.path) && !inLibrary(menuFor) && (
              <button
                className="row"
                data-nav
                onClick={() => {
                  setAddGame(menuFor.path);
                  setMenuFor(null);
                }}
              >
                <span className="row-main">
                  <div className="row-title">Add to library</div>
                  <div className="row-sub">Show it with your games and launch it from the gamebar</div>
                </span>
              </button>
            )}
            <button
              className="row"
              data-nav
              onClick={() => {
                const game = isGame(menuFor);
                updateConfig((c) => {
                  c.settings.game_exes = game
                    ? c.settings.game_exes.filter((e) => e.toLowerCase() !== menuFor.exe)
                    : [...c.settings.game_exes, menuFor.exe];
                  return c;
                }).then(() => toast(game ? "Back to desktop controls for this app" : "Treated as a game from now on"));
                setMenuFor(null);
              }}
            >
              <span className="row-main">
                <div className="row-title">{isGame(menuFor) ? "Stop treating as a game" : "Treat as a game"}</div>
                <div className="row-sub">{isGame(menuFor) ? "The pad controls the mouse again in this app" : "PadPilot steps aside and the game reads the pad directly"}</div>
              </span>
            </button>
            {!hasProfile(menuFor) && (
              <button
                className="row"
                data-nav
                onClick={() => {
                  updateConfig((c) => {
                    const base = c.profiles.find((p) => p.kind === "Desktop")!;
                    c.profiles.push({ ...structuredClone(base), id: uid(), name: name(menuFor).replace(/^./, (s) => s.toUpperCase()), kind: "App", match_exe: [menuFor.exe] });
                    return c;
                  }).then(() => toast("Profile created, edit it in Controls"));
                  setMenuFor(null);
                }}
              >
                <span className="row-main">
                  <div className="row-title">Create a controls profile</div>
                  <div className="row-sub">Give this app its own button layout</div>
                </span>
              </button>
            )}
            <button className="row btn-danger" data-nav onClick={() => { close(menuFor); setMenuFor(null); }}>
              <span className="row-main"><div className="row-title">Close window</div></span>
            </button>
          </div>
        </Dialog>
      )}
      {addGame && <GameEditor startPath={addGame} onClose={() => setAddGame(null)} />}
    </>
  );
}
