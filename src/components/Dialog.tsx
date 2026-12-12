import { useRef, type ReactNode } from "react";
import { useNavLayer } from "../lib/nav";
import type { NavAction } from "../lib/types";
import { Prompts, type PromptDef } from "./Glyph";

interface Props {
  title: string;
  sub?: string;
  children: ReactNode;
  onClose: () => void;
  onNav?: (a: NavAction) => boolean | void;
  prompts?: PromptDef[];
  actions?: ReactNode;
  wide?: boolean;
}

/** A modal sheet with its own navigation layer. B closes it unless onNav handles B. */
export function Dialog({ title, sub, children, onClose, onNav, prompts, actions, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useNavLayer(ref, (a) => {
    if (onNav?.(a)) return true;
    if (a === "back") {
      onClose();
      return true;
    }
    return false;
  });
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog${wide ? " wide" : ""}`} ref={ref} role="dialog" aria-label={title}>
        <div className="dialog-head">
          <h2 className="dialog-title">{title}</h2>
          {sub && <div className="dialog-sub">{sub}</div>}
        </div>
        <div className="dialog-body" data-scroll>
          {children}
        </div>
        <div className="dialog-foot">
          <Prompts items={prompts ?? [{ b: "A", label: "Select" }, { b: "B", label: "Back" }]} />
          {actions && <div className="dialog-actions">{actions}</div>}
        </div>
      </div>
    </div>
  );
}

interface ConfirmProps {
  title: string;
  sub?: string;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function Confirm({ title, sub, confirm, danger, onConfirm, onClose }: ConfirmProps) {
  return (
    <Dialog
      title={title}
      sub={sub}
      onClose={onClose}
      prompts={[{ b: "A", label: "Select" }, { b: "B", label: "Cancel" }]}
    >
      <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.8rem" }}>
        <button className={`btn btn-lg ${danger ? "btn-danger" : "btn-primary"}`} data-nav data-autofocus onClick={onConfirm}>
          {confirm}
        </button>
        <button className="btn btn-lg" data-nav onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
