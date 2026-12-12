import { useEffect, useState } from "react";
import { Settings, Tv } from "lucide-react";
import { api } from "../../lib/api";
import { getFocused } from "../../lib/nav";
import { uid, useStore } from "../../lib/store";
import type { SuggestedApp } from "../../lib/types";
import { useToast } from "../../components/Toast";
import { usePageNav } from "../Gamebar";

export function useIcon(path: string) {
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (/^[a-z]:\\/i.test(path)) api.appIcon(path).then((i) => live && setIcon(i));
    return () => {
      live = false;
    };
  }, [path]);
  return icon;
}

function AppTile({ name, path, onClick, id, extra }: { name: string; path: string; onClick: () => void; id?: string; extra?: React.ReactNode }) {
  const icon = useIcon(path);
  return (
    <button className="app-tile" data-nav data-app={id} onClick={onClick}>
      {extra ?? (icon ? <img src={icon} alt="" /> : <span className="app-letter">{name[0]}</span>)}
      <span className="app-name">{name}</span>
    </button>
  );
}

const BUILT_IN = [
  { name: "Steam Big Picture", path: "steam://open/bigpicture", icon: Tv, needs: "Steam" },
  { name: "Windows settings", path: "ms-settings:", icon: Settings },
];

export function Apps() {
  const { config, updateConfig } = useStore();
  const [suggested, setSuggested] = useState<SuggestedApp[]>([]);
  const toast = useToast();

  useEffect(() => {
    api.suggestedApps().then(setSuggested);
  }, []);

  const pinned = config?.pinned_apps ?? [];
  const unpinned = suggested.filter((s) => !pinned.some((p) => p.path.toLowerCase() === s.path.toLowerCase()));
  const builtIn = BUILT_IN.filter((b) => !b.needs || suggested.some((s) => s.name === b.needs));

  const pin = (s: SuggestedApp) =>
    updateConfig((c) => {
      c.pinned_apps.push({ id: uid(), name: s.name, path: s.path, args: s.args });
      return c;
    }).then(() => toast(`${s.name} pinned`));

  usePageNav(
    [
      { b: "A", label: "Open" },
      { b: "X", label: "Unpin" },
      { b: "B", label: "Close" },
    ],
    (a) => {
      if (a === "x") {
        const id = getFocused()?.dataset.app;
        const app = pinned.find((p) => p.id === id);
        if (app) {
          updateConfig((c) => {
            c.pinned_apps = c.pinned_apps.filter((p) => p.id !== id);
            return c;
          }).then(() => toast(`${app.name} unpinned`));
        }
        return true;
      }
      return false;
    },
  );

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Apps</h1>
        <span className="page-sub">Pin running apps from Windows with Y</span>
      </div>
      <div className="app-grid">
        {pinned.map((p) => (
          <AppTile key={p.id} id={p.id} name={p.name} path={p.path} onClick={() => api.openTarget(p.path, p.args)} />
        ))}
        {builtIn.map((b) => (
          <AppTile
            key={b.path}
            name={b.name}
            path=""
            onClick={() => api.openTarget(b.path)}
            extra={
              <span className="app-letter">
                <b.icon />
              </span>
            }
          />
        ))}
      </div>

      {unpinned.length > 0 && (
        <section className="section">
          <h3 className="section-label">Found on this PC, select one to pin it</h3>
          <div className="app-grid">
            {unpinned.map((s) => (
              <AppTile key={s.path} name={s.name} path={s.path} onClick={() => pin(s)} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
