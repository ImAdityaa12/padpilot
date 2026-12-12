import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { api } from "../lib/api";
import type { KeyDef } from "../lib/types";
import { Dialog } from "./Dialog";

export interface PickItem {
  id: string;
  label: string;
  sub?: string;
  group?: string;
  icon?: React.ReactNode;
}

export function ListPicker({ title, sub, items, selected, onPick, onClose }: {
  title: string;
  sub?: string;
  items: PickItem[];
  selected?: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, PickItem[]>();
    items.forEach((i) => {
      const g = i.group ?? "";
      m.set(g, [...(m.get(g) ?? []), i]);
    });
    return [...m.entries()];
  }, [items]);
  return (
    <Dialog title={title} sub={sub} onClose={onClose}>
      {items.length === 0 && <div className="empty">Nothing to choose from yet</div>}
      {groups.map(([g, list]) => (
        <div key={g}>
          {g && <div className="key-group-label">{g}</div>}
          <div className="list pick-list">
            {list.map((i) => (
              <button
                key={i.id}
                className="row"
                data-nav
                data-autofocus={i.id === selected || undefined}
                aria-pressed={i.id === selected}
                onClick={() => onPick(i.id)}
              >
                {i.icon && <span className="row-icon">{i.icon}</span>}
                <span className="row-main">
                  <div className="row-title">{i.label}</div>
                  {i.sub && <div className="row-sub">{i.sub}</div>}
                </span>
                {i.id === selected && (
                  <span className="row-value">
                    <Check />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Dialog>
  );
}

const MOD_ORDER = ["Ctrl", "RCtrl", "Shift", "RShift", "Alt", "RAlt", "Win"];

export function sortKeys(keys: string[]) {
  return [...keys].sort((a, b) => {
    const ia = MOD_ORDER.indexOf(a);
    const ib = MOD_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

let keyCache: KeyDef[] | null = null;

/** Pick up to four keys that are pressed together, like Ctrl + Shift + Esc. */
export function KeyPicker({ initial, onDone, onClose }: { initial: string[]; onDone: (keys: string[]) => void; onClose: () => void }) {
  const [keys, setKeys] = useState<KeyDef[]>(keyCache ?? []);
  const [picked, setPicked] = useState<string[]>(initial);
  useEffect(() => {
    if (!keyCache) api.keyList().then((k) => setKeys((keyCache = k)));
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, KeyDef[]>();
    keys.forEach((k) => m.set(k.group, [...(m.get(k.group) ?? []), k]));
    return [...m.entries()];
  }, [keys]);
  const toggle = (name: string) =>
    setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : p.length >= 4 ? p : sortKeys([...p, name])));
  const done = () => onDone(sortKeys(picked));
  return (
    <Dialog
      wide
      title="Choose keys"
      sub={picked.length ? picked.join(" + ") : "Pick up to four keys pressed together"}
      onClose={onClose}
      onNav={(a) => {
        if (a === "menu") {
          done();
          return true;
        }
        if (a === "x") {
          setPicked([]);
          return true;
        }
        return false;
      }}
      prompts={[
        { b: "A", label: "Toggle key" },
        { b: "X", label: "Clear" },
        { b: "Menu", label: "Done" },
        { b: "B", label: "Cancel" },
      ]}
      actions={
        <button className="btn btn-primary" data-nav onClick={done}>
          Done
        </button>
      }
    >
      {groups.map(([g, list], gi) => (
        <div key={g}>
          <div className="key-group-label">{g}</div>
          <div className="key-grid">
            {list.map((k, i) => (
              <button
                key={k.name}
                className="key-pick"
                data-nav
                data-autofocus={(gi === 0 && i === 0) || undefined}
                aria-pressed={picked.includes(k.name)}
                onClick={() => toggle(k.name)}
              >
                {k.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Dialog>
  );
}
