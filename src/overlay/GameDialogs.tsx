import { useEffect, useState } from "react";
import { ChevronRight, EyeOff, Image, Pencil, Play, Replace, Trash2, X } from "lucide-react";
import { api } from "../lib/api";
import { uid, useStore } from "../lib/store";
import { SOURCE_NAMES } from "../lib/labels";
import type { CustomGame, Game } from "../lib/types";
import { Dialog } from "../components/Dialog";
import { FileBrowser } from "../components/FileBrowser";
import { TextField, stopTyping } from "../components/TextField";
import { useToast } from "../components/Toast";

function shortPath(p: string) {
  const parts = p.split("\\");
  return parts.length > 4 ? `${parts[0]}\\…\\${parts.slice(-2).join("\\")}` : p;
}

/**
 * Adds a game by hand, or edits one added earlier. Adding starts with the file browser,
 * then shows the details. `startPath` skips the browser (used from the Windows page).
 */
export function GameEditor({ existing, startPath, onClose, onSaved }: {
  existing?: CustomGame;
  startPath?: string;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { updateConfig, refreshGames } = useStore();
  const toast = useToast();
  const [path, setPath] = useState(existing?.path ?? startPath ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [cover, setCover] = useState<string | null>(null);
  const [browse, setBrowse] = useState<null | "program" | "image">(existing || startPath ? null : "program");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (startPath && !existing) api.suggestGameName(startPath).then(setName);
  }, [startPath, existing]);

  const pickProgram = async (p: string) => {
    setPath(p);
    setBrowse(null);
    if (!existing || !name) setName(await api.suggestGameName(p));
  };

  const save = async () => {
    if (!path || !name.trim() || saving) return;
    setSaving(true);
    const id = existing?.id ?? `custom:${uid()}`;
    await updateConfig((c) => {
      const entry = { id, name: name.trim(), path, args: existing?.args ?? "" };
      c.custom_games = existing ? c.custom_games.map((g) => (g.id === id ? entry : g)) : [...c.custom_games, entry];
      return c;
    });
    if (cover) await api.setGameCover(id, cover);
    await refreshGames();
    toast(existing ? "Game updated" : `${name.trim()} added to your library`);
    onSaved?.(id);
    onClose();
  };

  if (browse === "program" && !path) {
    return <FileBrowser mode="program" onPick={pickProgram} onClose={onClose} />;
  }

  return (
    <>
      <Dialog
        title={existing ? "Edit game" : "Add a game"}
        sub={existing ? existing.name : "Check the name, then save"}
        onClose={onClose}
        onNav={(a) => {
          if (a === "back" && stopTyping()) return true;
          if (a === "menu") {
            save();
            return true;
          }
          return false;
        }}
        prompts={[
          { b: "A", label: "Select" },
          { b: "Menu", label: "Save" },
          { b: "B", label: "Cancel" },
        ]}
        actions={
          <button className="btn btn-primary" data-nav onClick={save} disabled={!path || !name.trim() || saving}>
            {existing ? "Save" : "Add to library"}
          </button>
        }
      >
        <div className="form-row">
          <span className="form-label">Name</span>
          <TextField value={name} placeholder="Game name" onChange={setName} />
        </div>
        <div className="form-row">
          <span className="form-label">Program</span>
          <button className="row card" data-nav data-autofocus onClick={() => setBrowse("program")}>
            <span className="row-main">
              <div className="row-title">{path ? path.split("\\").pop() : "Choose a program"}</div>
              {path && <div className="row-sub">{shortPath(path)}</div>}
            </span>
            <span className="row-value"><ChevronRight /></span>
          </button>
        </div>
        <div className="form-row">
          <span className="form-label">Cover</span>
          <button className="row card" data-nav onClick={() => setBrowse("image")}>
            <span className="row-main">
              <div className="row-title">{cover ? cover.split("\\").pop() : "Choose an image"}</div>
              <div className="row-sub">{cover ? "Used as the cover art" : "Optional, a tall image looks best"}</div>
            </span>
            <span className="row-value"><ChevronRight /></span>
          </button>
        </div>
      </Dialog>
      {browse === "program" && <FileBrowser mode="program" onPick={pickProgram} onClose={() => setBrowse(null)} />}
      {browse === "image" && (
        <FileBrowser
          mode="image"
          onPick={(p) => {
            setCover(p);
            setBrowse(null);
          }}
          onClose={() => setBrowse(null)}
        />
      )}
    </>
  );
}

/** What you can do with one game: play, change its cover, edit, hide or remove it. */
export function GameOptions({ game, onClose }: { game: Game; onClose: () => void }) {
  const { config, updateConfig, refreshGames } = useStore();
  const toast = useToast();
  const [sub, setSub] = useState<null | "cover" | "edit" | "program">(null);
  const custom = config?.custom_games.find((g) => g.id === game.id);
  const hasOwnCover = !!game.cover && /\\PadPilot\\covers\\/i.test(game.cover);

  const hide = async () => {
    await updateConfig((c) => {
      if (!c.hidden_games.includes(game.id)) c.hidden_games.push(game.id);
      return c;
    });
    toast(`${game.name} hidden, bring it back in Settings`);
    onClose();
  };

  const remove = async () => {
    await updateConfig((c) => {
      c.custom_games = c.custom_games.filter((g) => g.id !== game.id);
      c.recent_games = c.recent_games.filter((r) => r.id !== game.id);
      return c;
    });
    await api.setGameCover(game.id, null);
    await refreshGames();
    toast(`${game.name} removed`);
    onClose();
  };

  if (sub === "cover") {
    return (
      <FileBrowser
        mode="image"
        onClose={() => setSub(null)}
        onPick={async (p) => {
          await api.setGameCover(game.id, p);
          await refreshGames();
          toast("Cover updated");
          onClose();
        }}
      />
    );
  }
  if (sub === "edit" && custom) return <GameEditor existing={custom} onClose={onClose} />;
  if (sub === "program") {
    // A detected game with the wrong program: save it as your own entry and hide the detected one
    return (
      <FileBrowser
        mode="program"
        onClose={() => setSub(null)}
        onPick={async (p) => {
          const id = `custom:${uid()}`;
          await updateConfig((c) => {
            c.custom_games.push({ id, name: game.name, path: p, args: "" });
            if (!c.hidden_games.includes(game.id)) c.hidden_games.push(game.id);
            return c;
          });
          await refreshGames();
          toast("Program changed");
          onClose();
        }}
      />
    );
  }

  return (
    <Dialog title={game.name} sub={SOURCE_NAMES[game.source]} onClose={onClose}>
      <div className="list">
        <button className="row" data-nav data-autofocus onClick={() => { onClose(); api.launchGame(game.id); }}>
          <span className="row-icon"><Play /></span>
          <span className="row-main"><div className="row-title">Play</div></span>
        </button>
        {custom && (
          <button className="row" data-nav onClick={() => setSub("edit")}>
            <span className="row-icon"><Pencil /></span>
            <span className="row-main"><div className="row-title">Rename or change program</div><div className="row-sub">{shortPath(custom.path)}</div></span>
          </button>
        )}
        {game.source === "local" && (
          <button className="row" data-nav onClick={() => setSub("program")}>
            <span className="row-icon"><Replace /></span>
            <span className="row-main"><div className="row-title">Use a different program</div><div className="row-sub">{game.exe ? shortPath(game.exe) : ""}</div></span>
          </button>
        )}
        <button className="row" data-nav onClick={() => setSub("cover")}>
          <span className="row-icon"><Image /></span>
          <span className="row-main"><div className="row-title">{hasOwnCover ? "Change cover image" : "Set a cover image"}</div></span>
        </button>
        {hasOwnCover && (
          <button
            className="row"
            data-nav
            onClick={async () => {
              await api.setGameCover(game.id, null);
              await refreshGames();
              toast("Cover removed");
              onClose();
            }}
          >
            <span className="row-icon"><X /></span>
            <span className="row-main"><div className="row-title">Remove cover image</div></span>
          </button>
        )}
        {custom ? (
          <button className="row btn-danger" data-nav onClick={remove}>
            <span className="row-icon"><Trash2 /></span>
            <span className="row-main"><div className="row-title">Remove from library</div></span>
          </button>
        ) : (
          <button className="row" data-nav onClick={hide}>
            <span className="row-icon"><EyeOff /></span>
            <span className="row-main"><div className="row-title">Hide from library</div><div className="row-sub">It stays installed</div></span>
          </button>
        )}
      </div>
    </Dialog>
  );
}
