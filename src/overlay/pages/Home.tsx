import { useMemo, useState } from "react";
import { Camera, Clapperboard, Gamepad2, Keyboard, Layers, Lock, Monitor, Moon, MousePointer2, Power, RotateCcw, SquareX, Volume2, VolumeX } from "lucide-react";
import { api, fileUrl } from "../../lib/api";
import { useStore } from "../../lib/store";
import type { Action, Game } from "../../lib/types";
import { GameCover } from "../../components/GameCover";
import { Confirm } from "../../components/Dialog";
import { Glyph } from "../../components/Glyph";
import { usePage, usePageNav } from "../Gamebar";

type PowerKind = "Sleep" | "Restart" | "Shutdown" | "Lock";

const POWER: { id: PowerKind; label: string; icon: typeof Moon; confirm?: string; sub?: string }[] = [
  { id: "Sleep", label: "Sleep", icon: Moon },
  { id: "Restart", label: "Restart", icon: RotateCcw, confirm: "Restart this PC?", sub: "Unsaved work in open apps may be lost" },
  { id: "Shutdown", label: "Shut down", icon: Power, confirm: "Shut down this PC?", sub: "Unsaved work in open apps may be lost" },
  { id: "Lock", label: "Lock", icon: Lock },
];

function ago(secs: number) {
  const d = Math.max(0, Date.now() / 1000 - secs);
  if (d < 3600) return "Played in the last hour";
  if (d < 86400) return `Played ${Math.round(d / 3600)} h ago`;
  const days = Math.round(d / 86400);
  return days === 1 ? "Played yesterday" : `Played ${days} days ago`;
}

export function Home() {
  const { config, games, status } = useStore();
  const { volume, setVolume, goTo } = usePage();
  const [confirm, setConfirm] = useState<(typeof POWER)[number] | null>(null);

  const recent = useMemo(() => {
    if (!config) return [] as { game: Game; at: number }[];
    return config.recent_games
      .map((r) => ({ game: games.find((g) => g.id === r.id), at: r.launched_at }))
      .filter((r): r is { game: Game; at: number } => !!r.game);
  }, [config, games]);

  const featured = recent[0]?.game ?? games[0];
  const shelf = (recent.length > 1 ? recent.slice(1).map((r) => r.game) : games.filter((g) => g.id !== featured?.id)).slice(0, 6);

  usePageNav([
    { b: "A", label: "Select" },
    { b: "Y", label: "Keyboard" },
    { b: "B", label: "Close" },
  ], (a) => {
    if (a === "y") {
      api.runAction({ type: "Keyboard" }, false);
      return true;
    }
    return false;
  });

  const run = (action: Action) => api.runAction(action, true);
  const gameMode = status?.mode === "game";

  const quick: { label: string; icon: typeof Camera; onClick: () => void; on?: boolean; hint?: string }[] = [
    { label: "Keyboard", icon: Keyboard, onClick: () => api.runAction({ type: "Keyboard" }, false) },
    { label: "Screenshot", icon: Camera, onClick: () => run({ type: "System", action: "Screenshot" }) },
    { label: "Save clip", icon: Clapperboard, onClick: () => run({ type: "System", action: "RecordClip" }), hint: "30 s" },
    { label: "Show desktop", icon: Monitor, onClick: () => run({ type: "System", action: "ShowDesktop" }) },
    { label: "Task view", icon: Layers, onClick: () => run({ type: "System", action: "TaskView" }) },
    { label: "Close app", icon: SquareX, onClick: () => run({ type: "System", action: "CloseWindow" }) },
    {
      label: gameMode ? "Game mode" : "Desktop mode",
      icon: gameMode ? Gamepad2 : MousePointer2,
      onClick: () => api.toggleMode(),
      on: true,
      hint: status?.foreground_exe ? status.foreground_exe.replace(/\.exe$/, "") : undefined,
    },
    {
      label: volume?.muted ? "Unmute" : "Mute",
      icon: volume?.muted ? VolumeX : Volume2,
      onClick: () => {
        const muted = !volume?.muted;
        api.setMute(muted);
        if (volume) setVolume({ ...volume, muted });
      },
    },
  ];

  const doPower = (p: PowerKind) => {
    setConfirm(null);
    api.runAction({ type: "System", action: p }, true);
  };

  const heroArt = fileUrl(featured?.hero) ?? fileUrl(featured?.cover);
  const heroLogo = fileUrl(featured?.logo);

  return (
    <div className="home">
      <div>
        {featured ? (
          <button className="hero" data-nav data-autofocus onClick={() => api.launchGame(featured.id)} aria-label={`Play ${featured.name}`}>
            {heroArt && <img className="hero-art" src={heroArt} alt="" />}
            <div className="hero-shade" />
            <div className="hero-body">
              <span className="hero-kicker">{recent[0] ? ago(recent[0].at) : "In your library"}</span>
              {heroLogo ? <img className="hero-logo" src={heroLogo} alt={featured.name} /> : <span className="hero-name">{featured.name}</span>}
              <span className="hero-cta">
                <Glyph b="A" />
                Play
              </span>
            </div>
          </button>
        ) : (
          <button className="hero" data-nav data-autofocus onClick={() => goTo("library")}>
            <div className="hero-empty">
              <div className="empty-title">No games found yet</div>
              <div>Steam, Epic, GOG and Xbox app games show up here once installed</div>
            </div>
          </button>
        )}

        {shelf.length > 0 && (
          <section className="section">
            <h3 className="section-label">{recent.length > 1 ? "Recently played" : "From your library"}</h3>
            <div className="shelf">
              {shelf.map((g) => (
                <GameCover key={g.id} game={g} onClick={() => api.launchGame(g.id)} />
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className="side">
        <section>
          <h3 className="section-label">Quick actions</h3>
          <div className="quick">
            {quick.map((q) => (
              <button key={q.label} className={`tile${q.on ? " on" : ""}`} data-nav onClick={q.onClick}>
                <q.icon />
                <span className="tile-label">
                  {q.label}
                  {q.hint && <span className="num">{q.hint}</span>}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="section-label">Volume</h3>
          <div className={`card volume${volume?.muted ? " muted" : ""}`}>
            {volume?.muted ? <VolumeX /> : <Volume2 />}
            <div className="volume-bar">
              <div className="volume-fill" style={{ width: `${(volume?.level ?? 0) * 100}%` }} />
            </div>
            <span className="combo">
              <Glyph b="LT" />
              <Glyph b="RT" />
            </span>
          </div>
        </section>

        <section>
          <h3 className="section-label">Power</h3>
          <div className="power">
            {POWER.map((p) => (
              <button key={p.id} className="power-btn" data-nav onClick={() => (p.confirm ? setConfirm(p) : doPower(p.id))}>
                <p.icon />
                {p.label}
              </button>
            ))}
          </div>
        </section>
      </aside>

      {confirm && (
        <Confirm
          title={confirm.confirm!}
          sub={confirm.sub}
          confirm={confirm.label}
          danger
          onConfirm={() => doPower(confirm.id)}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
