import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowBigUp, CornerDownLeft, Delete, ChevronLeft, ChevronRight, Space, X } from "lucide-react";
import { api, listen } from "../lib/api";
import { dispatch, ensureFocus, useNavLayer } from "../lib/nav";
import type { NavAction } from "../lib/types";
import { Prompts } from "../components/Glyph";
import "./keyboard.css";

type KeyKind = { t: "char"; v: string } | { t: "shift" } | { t: "symbols" } | { t: "back" } | { t: "enter" } | { t: "space" } | { t: "left" } | { t: "right" } | { t: "close" } | { t: "tab" };

const LETTERS = [
  "1234567890".split(""),
  "qwertyuiop".split(""),
  "asdfghjkl'".split(""),
  "zxcvbnm,.?".split(""),
];
const SYMBOLS = [
  "!@#$%^&*()".split(""),
  "-_=+[]{}\\|".split(""),
  ";:\"/<>`~€£".split(""),
  "₹¥°•…–—¡¿§".split(""),
];

function rows(symbols: boolean): { k: KeyKind; w?: number }[][] {
  const base: { k: KeyKind; w?: number }[][] = (symbols ? SYMBOLS : LETTERS).map((r) => r.map((v) => ({ k: { t: "char", v } as KeyKind })));
  base[0].push({ k: { t: "back" }, w: 1.5 });
  base[1].unshift({ k: { t: "tab" }, w: 1.5 });
  base[2].push({ k: { t: "enter" }, w: 1.5 });
  base[3].unshift({ k: { t: "shift" }, w: 1.5 });
  base[0].unshift({ k: { t: "close" }, w: 1.5 });
  base[2].unshift({ k: { t: "symbols" }, w: 1.5 });
  base[3].push({ k: { t: "left" } }, { k: { t: "right" } });
  base[1].push({ k: { t: "space" }, w: 1.5 });
  return base;
}

export function KeyboardApp() {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(false);
  const [caps, setCaps] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const lastShift = useRef(0);

  const upper = shift || caps;

  const press = useCallback(
    (k: KeyKind) => {
      switch (k.t) {
        case "char":
          api.keyboardType(upper && !symbols ? k.v.toUpperCase() : k.v);
          if (shift && !caps) setShift(false);
          break;
        case "back": api.keyboardKeys(["Backspace"]); break;
        case "enter": api.keyboardKeys(["Enter"]); break;
        case "space": api.keyboardType(" "); break;
        case "tab": api.keyboardKeys(["Tab"]); break;
        case "left": api.keyboardKeys(["Left"]); break;
        case "right": api.keyboardKeys(["Right"]); break;
        case "symbols": setSymbols((s) => !s); break;
        case "close": api.hideKeyboard(); break;
        case "shift": {
          // Double press locks capitals
          const now = Date.now();
          if (now - lastShift.current < 350) {
            setCaps(true);
            setShift(false);
          } else if (caps) {
            setCaps(false);
          } else {
            setShift((s) => !s);
          }
          lastShift.current = now;
          break;
        }
      }
    },
    [upper, symbols, shift, caps],
  );

  useNavLayer(ref, (a: NavAction) => {
    switch (a) {
      case "back": press({ t: "back" }); return true;
      case "x": press({ t: "space" }); return true;
      case "y": press({ t: "shift" }); return true;
      case "lb": press({ t: "left" }); return true;
      case "rb": press({ t: "right" }); return true;
      case "lt": press({ t: "symbols" }); return true;
      case "rt":
      case "menu": press({ t: "enter" }); return true;
      case "view": press({ t: "close" }); return true;
    }
    return false;
  });

  useEffect(() => {
    const subs = [
      listen<NavAction>("nav", dispatch),
      listen<null>("keyboard-shown", () => {
        setShift(false);
        setSymbols(false);
        requestAnimationFrame(() => ensureFocus());
      }),
    ];
    return () => subs.forEach((p) => p.then((u) => u()));
  }, []);

  const label = (k: KeyKind) => {
    switch (k.t) {
      case "char": return upper && !symbols ? k.v.toUpperCase() : k.v;
      case "back": return <Delete />;
      case "enter": return <CornerDownLeft />;
      case "space": return <Space />;
      case "tab": return "Tab";
      case "left": return <ChevronLeft />;
      case "right": return <ChevronRight />;
      case "symbols": return symbols ? "abc" : "&123";
      case "close": return <X />;
      case "shift": return <ArrowBigUp />;
    }
  };

  const aria = (k: KeyKind) => (k.t === "char" ? k.v : k.t);

  return (
    <div className="kb" ref={ref}>
      <div className="kb-keys">
        {rows(symbols).map((row, ri) => (
          <div className="kb-row" key={ri}>
            {row.map(({ k, w }, ki) => (
              <button
                key={ki}
                className={`kb-key${k.t !== "char" ? " fn" : ""}${(k.t === "shift" && (shift || caps)) || (k.t === "symbols" && symbols) ? " on" : ""}${k.t === "shift" && caps ? " locked" : ""}`}
                style={{ flex: w ?? 1 }}
                data-nav
                data-autofocus={(ri === 1 && ki === 1) || undefined}
                aria-label={aria(k)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => press(k)}
              >
                {label(k)}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="kb-foot">
        <Prompts
          items={[
            { b: "A", label: "Type" },
            { b: "B", label: "Delete" },
            { b: "X", label: "Space" },
            { b: "Y", label: "Shift" },
            { b: "LT", label: "Symbols" },
            { b: "RT", label: "Enter" },
            { b: "View", label: "Hide" },
          ]}
        />
      </div>
    </div>
  );
}
