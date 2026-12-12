import { useMemo, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { api } from "../../lib/api";
import { useStore } from "../../lib/store";
import { SOURCE_NAMES } from "../../lib/labels";
import { focusEl, getFocused } from "../../lib/nav";
import type { Game } from "../../lib/types";
import { GameCover } from "../../components/GameCover";
import { useToast } from "../../components/Toast";
import { GameEditor, GameOptions } from "../GameDialogs";
import { usePageNav } from "../Gamebar";

export function Library() {
  const { games, refreshGames, loadingGames, config } = useStore();
  const [source, setSource] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [options, setOptions] = useState<Game | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const searchBtn = useRef<HTMLDivElement>(null);
  const toast = useToast();

  const visible = useMemo(() => games.filter((g) => !config?.hidden_games.includes(g.id)), [games, config]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    visible.forEach((g) => (c[g.source] = (c[g.source] ?? 0) + 1));
    return c;
  }, [visible]);
  const sources = Object.keys(counts).sort();
  const shown = visible.filter(
    (g) => (source === "all" || g.source === source) && g.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const startSearch = () => {
    input.current?.focus();
    api.showKeyboard();
  };

  const stopSearch = () => {
    input.current?.blur();
    api.hideKeyboard();
    focusEl(searchBtn.current);
  };

  usePageNav(
    [
      { b: "A", label: "Play" },
      { b: "X", label: "Game options" },
      { b: "Y", label: "Search" },
      { b: "Menu", label: "Scan again" },
      { b: "B", label: "Close" },
    ],
    (a) => {
      const typing = document.activeElement === input.current;
      if (typing && (a === "back" || a === "down")) {
        stopSearch();
        return a === "back";
      }
      if (a === "y") {
        focusEl(searchBtn.current);
        startSearch();
        return true;
      }
      if (a === "x") {
        const id = getFocused()?.dataset.game;
        const g = games.find((x) => x.id === id);
        if (g) setOptions(g);
        return true;
      }
      if (a === "menu") {
        refreshGames().then(() => toast("Library scanned again"));
        return true;
      }
      return false;
    },
  );

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Library</h1>
        <span className="page-sub num">
          {loadingGames ? "Scanning" : `${shown.length} ${shown.length === 1 ? "game" : "games"}`}
        </span>
      </div>
      <div className="library-tools">
        <div className="field" data-nav ref={searchBtn} onClick={startSearch} style={{ cursor: "text" }}>
          <Search />
          <input
            ref={input}
            value={query}
            placeholder="Search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "Escape") stopSearch();
            }}
          />
        </div>
        <div className="chips">
          <button className="chip" data-nav aria-pressed={source === "all"} onClick={() => setSource("all")}>
            All <span className="num">{visible.length}</span>
          </button>
          {sources.map((s) => (
            <button key={s} className="chip" data-nav aria-pressed={source === s} onClick={() => setSource(s)}>
              {SOURCE_NAMES[s] ?? s} <span className="num">{counts[s]}</span>
            </button>
          ))}
        </div>
        <button className="btn" data-nav style={{ marginLeft: "auto" }} onClick={() => setAdding(true)}>
          <Plus /> Add game
        </button>
      </div>
      {shown.length === 0 && query ? (
        <div className="empty">
          <div className="empty-title">Nothing matches “{query}”</div>
          <div>Try a shorter search</div>
        </div>
      ) : (
        <>
          {shown.length === 0 && (
            <div className="notice" style={{ marginBottom: "1.2rem" }}>
              No games found yet. PadPilot looks in Steam, Epic, GOG, the Xbox app and any Games folder on your drives. Add anything else with Add game.
            </div>
          )}
          <div className="grid-covers">
            {shown.map((g, i) => (
              <GameCover key={g.id} game={g} autofocus={i === 0} onClick={() => api.launchGame(g.id)} />
            ))}
            {source === "all" && (
              <div className="cover-wrap">
                <button className="cover cover-add" data-nav data-autofocus={shown.length === 0 || undefined} onClick={() => setAdding(true)}>
                  <Plus />
                  Add a game
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {adding && <GameEditor onClose={() => setAdding(false)} />}
      {options && <GameOptions game={options} onClose={() => setOptions(null)} />}
    </>
  );
}
