import type { Button } from "../lib/types";

interface Props {
  pressed: Set<Button>;
  focus: Button | null;
}

// A top-down Xbox-layout pad. Pressed buttons fill with the accent, the button whose
// label is focused gets an accent outline, so you can see which part you are editing.
export function PadDiagram({ pressed, focus }: Props) {
  const st = (b: Button) => ({
    fill: pressed.has(b) ? "var(--accent)" : "var(--pad-key)",
    stroke: focus === b ? "var(--accent)" : "var(--pad-edge)",
    strokeWidth: focus === b ? 2.5 : 1,
  });
  const ink = (b: Button) => (pressed.has(b) ? "var(--accent-ink)" : "var(--text-2)");
  const face: [Button, number, number][] = [
    ["Y", 282, 82],
    ["X", 260, 104],
    ["B", 304, 104],
    ["A", 282, 126],
  ];
  const dpad: [Button, string][] = [
    ["Up", "M142 136 h16 v16 l-8 6 l-8 -6 Z"],
    ["Down", "M142 184 h16 v-16 l-8 -6 l-8 6 Z"],
    ["Left", "M126 152 v16 h16 l6 -8 l-6 -8 Z"],
    ["Right", "M174 152 v16 h-16 l-6 -8 l6 -8 Z"],
  ];
  return (
    <svg className="pad-svg" viewBox="0 0 400 280" role="img" aria-label="Controller">
      <defs>
        <linearGradient id="pad-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2a2d" />
          <stop offset="1" stopColor="#1d1d1f" />
        </linearGradient>
        <radialGradient id="pad-stick" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#3a3a3e" />
          <stop offset="1" stopColor="#222225" />
        </radialGradient>
      </defs>
      <style>{`svg{--pad-key:#2f2f33;--pad-edge:rgba(237,237,237,.14)}`}</style>

      {/* Triggers */}
      <rect x="88" y="14" width="50" height="26" rx="10" {...st("LT")} />
      <rect x="262" y="14" width="50" height="26" rx="10" {...st("RT")} />
      <text x="113" y="31" textAnchor="middle" fontSize="10" fill={ink("LT")} fontFamily="var(--font)" fontWeight="600">LT</text>
      <text x="287" y="31" textAnchor="middle" fontSize="10" fill={ink("RT")} fontFamily="var(--font)" fontWeight="600">RT</text>

      {/* Bumpers */}
      <path d="M62 62 Q72 36 128 34 Q148 34 152 42 L150 50 Q110 46 78 66 Z" {...st("LB")} />
      <path d="M338 62 Q328 36 272 34 Q252 34 248 42 L250 50 Q290 46 322 66 Z" {...st("RB")} />

      {/* Body */}
      <path
        d="M200 52 C240 52 262 46 282 44 C318 40 344 52 356 80 C372 116 392 178 396 214 C400 248 384 268 360 268 C336 268 322 252 308 232 C296 214 284 200 262 200 L138 200 C116 200 104 214 92 232 C78 252 64 268 40 268 C16 268 0 248 4 214 C8 178 28 116 44 80 C56 52 82 40 118 44 C138 46 160 52 200 52 Z"
        fill="url(#pad-body)"
        stroke="rgba(237,237,237,.12)"
        strokeWidth="1"
      />

      {/* Guide */}
      <circle cx="200" cy="76" r="11" {...st("Guide")} />
      <circle cx="200" cy="76" r="5" fill="none" stroke={ink("Guide")} strokeWidth="1.5" />

      {/* View and Menu */}
      <rect x="166" y="98" width="16" height="12" rx="6" {...st("View")} />
      <rect x="218" y="98" width="16" height="12" rx="6" {...st("Menu")} />

      {/* Left stick */}
      <circle cx="118" cy="104" r="26" fill="#161618" stroke="var(--pad-edge)" />
      <circle cx="118" cy="104" r="18" fill={pressed.has("LS") ? "var(--accent)" : "url(#pad-stick)"} stroke={focus === "LS" ? "var(--accent)" : "var(--pad-edge)"} strokeWidth={focus === "LS" ? 2.5 : 1} />

      {/* Right stick */}
      <circle cx="250" cy="160" r="26" fill="#161618" stroke="var(--pad-edge)" />
      <circle cx="250" cy="160" r="18" fill={pressed.has("RS") ? "var(--accent)" : "url(#pad-stick)"} stroke={focus === "RS" ? "var(--accent)" : "var(--pad-edge)"} strokeWidth={focus === "RS" ? 2.5 : 1} />

      {/* D-pad */}
      <circle cx="150" cy="160" r="30" fill="#161618" stroke="var(--pad-edge)" />
      {dpad.map(([b, d]) => (
        <path key={b} d={d} {...st(b)} strokeLinejoin="round" />
      ))}

      {/* Face buttons */}
      <circle cx="282" cy="104" r="34" fill="#161618" stroke="var(--pad-edge)" />
      {face.map(([b, x, y]) => (
        <g key={b}>
          <circle cx={x} cy={y} r="11" {...st(b)} />
          <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill={ink(b)} fontFamily="var(--font)">
            {b}
          </text>
        </g>
      ))}
    </svg>
  );
}
