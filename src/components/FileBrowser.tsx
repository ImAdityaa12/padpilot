import { useCallback, useEffect, useState } from "react";
import { AppWindow, ChevronRight, Folder, HardDrive, Image, Star } from "lucide-react";
import { api } from "../lib/api";
import { ensureFocus } from "../lib/nav";
import { useIcon } from "../lib/useIcon";
import type { BrowseEntry, Listing } from "../lib/types";
import { Dialog } from "./Dialog";

type Mode = "program" | "image" | "folder";

const TITLES: Record<Mode, string> = {
  program: "Choose the game's program",
  image: "Choose a cover image",
  folder: "Choose a games folder",
};

function EntryIcon({ e }: { e: BrowseEntry }) {
  const icon = useIcon(e.kind === "program" && /\.exe$/i.test(e.path) ? e.path : null);
  if (icon) return <img src={icon} alt="" />;
  switch (e.kind) {
    case "drive": return <HardDrive />;
    case "place": return <Star />;
    case "dir": return <Folder />;
    case "image": return <Image />;
    default: return <AppWindow />;
  }
}

/** Browses folders with the controller. B goes up a folder, A opens or picks. */
export function FileBrowser({ mode, onPick, onClose }: { mode: Mode; onPick: (path: string) => void; onClose: () => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The folder we just left, so going up lands back on it
  const [from, setFrom] = useState<string | null>(null);

  const open = useCallback(
    (path: string | null, cameFrom: string | null = null) => {
      api
        .browse(path, mode)
        .then((l) => {
          setError(null);
          setFrom(cameFrom);
          setListing(l);
          requestAnimationFrame(() => ensureFocus(true));
        })
        .catch((e) => setError(String(e)));
    },
    [mode],
  );

  useEffect(() => open(null), [open]);

  const up = () => {
    if (!listing?.path) return false;
    open(listing.parent || null, listing.path);
    return true;
  };

  const choose = (e: BrowseEntry) => {
    if (e.kind === "program" || e.kind === "image") onPick(e.path);
    else open(e.path);
  };

  const files = listing?.entries.filter((e) => e.kind === "program" || e.kind === "image").length ?? 0;
  const where = listing?.path ?? "This PC";

  return (
    <Dialog
      wide
      title={TITLES[mode]}
      sub={where}
      onClose={onClose}
      onNav={(a) => {
        if (a === "back") return up();
        if (a === "x" && mode === "folder" && listing?.path) {
          onPick(listing.path);
          return true;
        }
        if (a === "view") {
          onClose();
          return true;
        }
        return false;
      }}
      prompts={[
        { b: "A", label: "Open" },
        ...(mode === "folder" && listing?.path ? [{ b: "X" as const, label: "Use this folder" }] : []),
        ...(listing?.path
          ? [
              { b: "B" as const, label: "Up a folder" },
              { b: "View" as const, label: "Cancel" },
            ]
          : [{ b: "B" as const, label: "Cancel" }]),
      ]}
      actions={
        mode === "folder" && listing?.path ? (
          <button className="btn btn-primary" data-nav onClick={() => onPick(listing.path!)}>
            Use this folder
          </button>
        ) : undefined
      }
    >
      {error && <div className="notice">{error}</div>}
      {listing && listing.entries.length === 0 && (
        <div className="empty">
          <div className="empty-title">Nothing here</div>
          <div>{mode === "image" ? "No images in this folder" : mode === "program" ? "No programs or folders in this folder" : "No folders here"}</div>
        </div>
      )}
      {listing && mode === "program" && listing.path && files === 0 && listing.entries.length > 0 && (
        <div className="row-sub" style={{ margin: "0 0 0.6rem 0.8rem" }}>No programs in this folder, open a subfolder</div>
      )}
      <div className="list">
        {listing?.entries
          .filter((e) => mode !== "folder" || e.kind !== "program")
          .map((e, i, all) => (
            <button
              key={e.path}
              className="row"
              data-nav
              data-autofocus={(from ? e.path.toLowerCase() === from.toLowerCase() || (i === 0 && !all.some((x) => x.path.toLowerCase() === from.toLowerCase())) : i === 0) || undefined}
              onClick={() => choose(e)}
            >
              <span className="row-icon">
                <EntryIcon e={e} />
              </span>
              <span className="row-main">
                <div className="row-title">{e.name}</div>
                {(e.kind === "place" || e.kind === "drive") && <div className="row-sub">{e.path}</div>}
              </span>
              {(e.kind === "dir" || e.kind === "place" || e.kind === "drive") && (
                <span className="row-value">
                  <ChevronRight />
                </span>
              )}
            </button>
          ))}
      </div>
    </Dialog>
  );
}
