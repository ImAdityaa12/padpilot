import { useState } from "react";
import { fileUrl } from "../lib/api";
import { SOURCE_NAMES } from "../lib/labels";
import { useStore } from "../lib/store";
import { useIcon } from "../lib/useIcon";
import type { Game } from "../lib/types";

export function GameCover({ game, onClick, autofocus, caption = true }: { game: Game; onClick: () => void; autofocus?: boolean; caption?: boolean }) {
  const { gamesStamp } = useStore();
  const [broken, setBroken] = useState<string | null>(null);
  const base = fileUrl(game.cover);
  // Covers you pick keep the same file name, so add the scan time to reload a changed one
  const src = base && /padpilot/i.test(game.cover ?? "") ? `${base}?v=${gamesStamp}` : base;
  const showArt = !!src && broken !== src;
  const icon = useIcon(!showArt ? game.exe : null);
  return (
    <div className="cover-wrap">
      <button className="cover" data-nav data-game={game.id} data-autofocus={autofocus || undefined} onClick={onClick} aria-label={game.name}>
        {showArt ? (
          <img src={src} alt="" loading="lazy" onError={() => setBroken(src!)} />
        ) : (
          <div className="cover-type">
            <div>
              {icon && <img className="cover-type-icon" src={icon} alt="" />}
              <div className="cover-type-name">{game.name}</div>
            </div>
            <div className="cover-type-source">{SOURCE_NAMES[game.source]}</div>
          </div>
        )}
      </button>
      {caption && showArt && <div className="cover-caption">{game.name}</div>}
    </div>
  );
}
