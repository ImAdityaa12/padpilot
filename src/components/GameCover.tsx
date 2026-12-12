import { useState } from "react";
import { fileUrl } from "../lib/api";
import { SOURCE_NAMES } from "../lib/labels";
import type { Game } from "../lib/types";

export function GameCover({ game, onClick, autofocus, caption = true }: { game: Game; onClick: () => void; autofocus?: boolean; caption?: boolean }) {
  const [broken, setBroken] = useState(false);
  const src = fileUrl(game.cover);
  return (
    <div className="cover-wrap">
      <button className="cover" data-nav data-autofocus={autofocus || undefined} onClick={onClick} aria-label={game.name}>
        {src && !broken ? (
          <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
        ) : (
          <div className="cover-type">
            <div className="cover-type-name">{game.name}</div>
            <div className="cover-type-source">{SOURCE_NAMES[game.source]}</div>
          </div>
        )}
      </button>
      {caption && src && !broken && <div className="cover-caption">{game.name}</div>}
    </div>
  );
}
