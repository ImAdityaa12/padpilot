import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, House, Menu, Copy } from "lucide-react";
import type { Button } from "../lib/types";

const WIDE: Partial<Record<Button, string>> = { LB: "LB", RB: "RB", LT: "LT", RT: "RT", LS: "LS", RS: "RS" };

/** A physical controller button, drawn the way it looks under your thumb. */
export function Glyph({ b, size }: { b: Button; size?: "lg" }) {
  const cls = `glyph${size === "lg" ? " glyph-lg" : ""}`;
  if (WIDE[b]) return <span className={`${cls} wide`}>{WIDE[b]}</span>;
  const icon = (() => {
    switch (b) {
      case "View": return <Copy />;
      case "Menu": return <Menu />;
      case "Guide": return <House />;
      case "Up": return <ChevronUp />;
      case "Down": return <ChevronDown />;
      case "Left": return <ChevronLeft />;
      case "Right": return <ChevronRight />;
      default: return null;
    }
  })();
  return <span className={cls} aria-label={b}>{icon ?? b}</span>;
}

export function Combo({ buttons, size }: { buttons: Button[]; size?: "lg" }) {
  return (
    <span className="combo">
      {buttons.map((b, i) => (
        <span key={b + i} className="combo">
          {i > 0 && <span>+</span>}
          <Glyph b={b} size={size} />
        </span>
      ))}
    </span>
  );
}

export interface PromptDef {
  b: Button;
  label: string;
}

export function Prompts({ items }: { items: PromptDef[] }) {
  return (
    <div className="prompts">
      {items.map((p) => (
        <span className="prompt" key={p.b + p.label}>
          <Glyph b={p.b} />
          {p.label}
        </span>
      ))}
    </div>
  );
}

export function BrandMark() {
  // A thumbstick seen from above: the one part of a pad you steer with
  return (
    <svg className="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="4.5" fill="currentColor" />
    </svg>
  );
}
