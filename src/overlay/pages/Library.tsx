import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../../lib/api";
import { useStore } from "../../lib/store";
import { SOURCE_NAMES } from "../../lib/labels";
import { focusEl } from "../../lib/nav";
import { GameCover } from "../../components/GameCover";
import { useToast } from "../../components/Toast";
import { usePageNav } from "../Gamebar";

export function Library() {
  const { games, refreshGames, loadingGames, config } = useStore();
  const [source, setSource] = useState<string>("all");
  const [query, setQuery] = useState("");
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

  usePageNav(
    [
      { b: "A", label: "Play" },
      { b: "Y", label: "Search" },
      { b: "X", label: "Refresh" },
      { b: "B", label: "Close" },
    ],
    (a) => {
      const typing = document.activeElement === input.current;
      if (typing && (a === "back" || a === "down")) {
        input.current?.blur();
        api.hideKeyboard();
        focusEl(searchBtn.current);
        return a === "back";
      }
      if (a === "y") {
        focusEl(searchBtn.current);
        startSearch();
        return true;
      }
      if (a === "x") {
        refreshGames().then(() => toast("Library refreshed"));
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
              if (e.key === "Enter" || e.key === "Escape") {
                input.current?.blur();
                api.hideKeyboard();
                focusEl(searchBtn.current);
              }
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
      </div>
      {shown.length === 0 ? (
        <div className="empty">
          <div className="empty-title">{query ? `Nothing matches “${query}”` : "No games found"}</div>
          <div>{query ? "Try a shorter search" : "Install games through Steam, Epic, GOG or the Xbox app, then press X to scan again"}</div>
        </div>
      ) : (
        <div className="grid-covers">
          {shown.map((g, i) => (
            <GameCover key={g.id} game={g} autofocus={i === 0} onClick={() => api.launchGame(g.id)} />
          ))}
        </div>
      )}
    </>
  );
}
