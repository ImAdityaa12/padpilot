import { useEffect, useRef, useState } from "react";
import { ChevronRight, Keyboard, Plus, Trash2 } from "lucide-react";
import { api, listen } from "../lib/api";
import { focusEl } from "../lib/nav";
import { uid, useStore } from "../lib/store";
import { ACTION_TYPES, BUTTON_NAMES, defaultAction, describeAction, SYSTEM_ACTIONS, TRIGGERS } from "../lib/labels";
import { ALL_BUTTONS, isDown, type Action, type Binding, type Button, type MacroStep, type MouseButton, type PadState } from "../lib/types";
import { Dialog } from "../components/Dialog";
import { Combo } from "../components/Glyph";
import { KeyPicker, ListPicker, type PickItem } from "../components/Pickers";

type Sub = null | "type" | "keys" | "system" | "launch" | { macroKeys: number };

function TextField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className="field"
      data-nav
      data-text-field
      onClick={() => {
        input.current?.focus();
        api.showKeyboard();
      }}
    >
      <Keyboard />
      <input ref={input} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function BindingEditor({ initial, reserved, onSave, onDelete, onClose }: {
  initial: Binding;
  reserved: Button[];
  onSave: (b: Binding) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { config, games } = useStore();
  const [b, setB] = useState<Binding>(initial);
  const [sub, setSub] = useState<Sub>(null);
  const [listening, setListening] = useState(false);
  const captured = useRef<Set<Button>>(new Set());
  const captureBox = useRef<HTMLButtonElement>(null);

  const setAction = (action: Action) => setB((x) => ({ ...x, action }));

  // Recording a button combination: collect everything pressed until all are released
  useEffect(() => {
    if (!listening) return;
    captured.current = new Set();
    api.setCapturing(true);
    let sawAny = false;
    const timeout = window.setTimeout(() => setListening(false), 8000);
    const un = listen<PadState>("pad", (s) => {
      const down = ALL_BUTTONS.filter((x) => isDown(s, x) && !reserved.includes(x));
      down.forEach((x) => captured.current.add(x));
      if (down.length) sawAny = true;
      if (sawAny && down.length === 0) {
        const buttons = ALL_BUTTONS.filter((x) => captured.current.has(x));
        setB((x) => ({ ...x, buttons, trigger: buttons.length > 1 ? "Press" : x.trigger }));
        setListening(false);
      }
    });
    return () => {
      window.clearTimeout(timeout);
      un.then((u) => u());
      // Let the release of the last button pass before the UI reacts to the pad again
      window.setTimeout(() => api.setCapturing(false), 150);
      focusEl(captureBox.current, { scroll: false });
    };
  }, [listening, reserved]);

  const save = () => {
    if (!b.buttons.length) return;
    onSave(b);
  };

  const a = b.action;
  const launchItems: PickItem[] = [
    ...(config?.pinned_apps ?? []).map((p) => ({ id: `app|${p.path}|${p.args}`, label: p.name, sub: p.path, group: "Pinned apps" })),
    ...games.map((g) => ({ id: `game|${g.launch}`, label: g.name, sub: g.source, group: "Games" })),
  ];

  const typingBack = () => {
    const el = document.activeElement as HTMLElement | null;
    if (el?.tagName === "INPUT") {
      el.blur();
      api.hideKeyboard();
      focusEl(el.closest<HTMLElement>("[data-nav]"));
      return true;
    }
    return false;
  };

  const macroAdd = (step: MacroStep) => a.type === "Macro" && setAction({ ...a, steps: [...a.steps, step] });

  return (
    <>
      <Dialog
        wide
        title={initial.buttons.length ? "Edit binding" : "New binding"}
        sub={b.buttons.length ? b.buttons.map((x) => BUTTON_NAMES[x]).join(" + ") : "Choose the buttons first"}
        onClose={() => {
          if (!listening) onClose();
        }}
        onNav={(nav) => {
          if (listening) return true;
          if (nav === "back" && typingBack()) return true;
          if (nav === "menu") {
            save();
            return true;
          }
          if (nav === "x" && onDelete) {
            onDelete();
            return true;
          }
          return false;
        }}
        prompts={[
          { b: "A", label: "Select" },
          ...(onDelete ? [{ b: "X" as Button, label: "Delete" }] : []),
          { b: "Menu", label: "Save" },
          { b: "B", label: "Cancel" },
        ]}
        actions={
          <>
            {onDelete && (
              <button className="btn btn-danger" data-nav onClick={onDelete}>
                <Trash2 /> Delete
              </button>
            )}
            <button className="btn btn-primary" data-nav onClick={save} disabled={!b.buttons.length}>
              Save
            </button>
          </>
        }
      >
        <div className="form-row">
          <span className="form-label">Buttons</span>
          <button ref={captureBox} className={`capture${listening ? " listening" : ""}`} data-nav data-autofocus onClick={() => setListening(true)}>
            {listening ? (
              captured.current.size ? <Combo buttons={[...captured.current]} /> : "Press a button or a combination, then let go"
            ) : b.buttons.length ? (
              <>
                <Combo buttons={b.buttons} size="lg" />
                <span style={{ marginLeft: "auto" }}>Select to record again</span>
              </>
            ) : (
              "Select, then press the buttons on your controller"
            )}
          </button>
        </div>

        {b.buttons.length === 1 && (
          <div className="form-row">
            <span className="form-label">When</span>
            <div className="segmented">
              {TRIGGERS.map((t) => (
                <button key={t.id} className="segment" data-nav aria-pressed={b.trigger === t.id} onClick={() => setB((x) => ({ ...x, trigger: t.id }))}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="form-row">
          <span className="form-label">Action</span>
          <button className="row card" data-nav onClick={() => setSub("type")}>
            <span className="row-main">
              <div className="row-title">{ACTION_TYPES.find((t) => t.type === a.type)?.label}</div>
              <div className="row-sub">{ACTION_TYPES.find((t) => t.type === a.type)?.hint}</div>
            </span>
            <span className="row-value"><ChevronRight /></span>
          </button>
        </div>

        {a.type === "Keys" && (
          <>
            <div className="form-row">
              <span className="form-label">Keys</span>
              <button className="row card" data-nav onClick={() => setSub("keys")}>
                <span className="row-main" style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  {a.keys.length ? a.keys.map((k) => <span key={k} className="keycap">{k}</span>) : <span className="row-sub">Choose keys</span>}
                </span>
                <span className="row-value"><ChevronRight /></span>
              </button>
            </div>
            {b.buttons.length === 1 && b.trigger === "Press" && (
              <div className="form-row">
                <span className="form-label">Repeat</span>
                <button className="row" data-nav onClick={() => setB((x) => ({ ...x, repeat: !x.repeat }))}>
                  <span className="row-main"><div className="row-title">Repeat while held</div><div className="row-sub">Like holding a key down on a keyboard</div></span>
                  <span className="switch" role="switch" aria-checked={b.repeat} />
                </button>
              </div>
            )}
          </>
        )}

        {a.type === "Mouse" && (
          <div className="form-row">
            <span className="form-label">Button</span>
            <div className="segmented">
              {(["Left", "Right", "Middle", "Back", "Forward"] as MouseButton[]).map((m) => (
                <button key={m} className="segment" data-nav aria-pressed={a.button === m} onClick={() => setAction({ type: "Mouse", button: m })}>
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}

        {a.type === "Scroll" && (
          <div className="form-row">
            <span className="form-label">Direction</span>
            <div className="segmented">
              {([["Up", 120, false], ["Down", -120, false], ["Left", -120, true], ["Right", 120, true]] as const).map(([label, amount, horizontal]) => (
                <button
                  key={label}
                  className="segment"
                  data-nav
                  aria-pressed={a.amount === amount && a.horizontal === horizontal}
                  onClick={() => {
                    setAction({ type: "Scroll", amount, horizontal });
                    setB((x) => ({ ...x, repeat: true }));
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {a.type === "System" && (
          <div className="form-row">
            <span className="form-label">Which</span>
            <button className="row card" data-nav onClick={() => setSub("system")}>
              <span className="row-main"><div className="row-title">{describeAction(a)}</div></span>
              <span className="row-value"><ChevronRight /></span>
            </button>
          </div>
        )}

        {a.type === "Launch" && (
          <div className="form-row">
            <span className="form-label">Open</span>
            <button className="row card" data-nav onClick={() => setSub("launch")}>
              <span className="row-main">
                <div className="row-title">{a.path ? describeAction(a) : "Choose an app or game"}</div>
                {a.path && <div className="row-sub">{a.path}</div>}
              </span>
              <span className="row-value"><ChevronRight /></span>
            </button>
          </div>
        )}

        {a.type === "Text" && (
          <div className="form-row">
            <span className="form-label">Text</span>
            <TextField value={a.text} placeholder="What to type" onChange={(text) => setAction({ type: "Text", text })} />
          </div>
        )}

        {a.type === "Url" && (
          <div className="form-row">
            <span className="form-label">Address</span>
            <TextField value={a.url} placeholder="https://" onChange={(url) => setAction({ type: "Url", url })} />
          </div>
        )}

        {a.type === "Command" && (
          <div className="form-row">
            <span className="form-label">Command</span>
            <TextField value={a.command} placeholder="For example: start ms-settings:display" onChange={(command) => setAction({ type: "Command", command })} />
          </div>
        )}

        {a.type === "Macro" && (
          <div className="form-row" style={{ alignItems: "start" }}>
            <span className="form-label" style={{ paddingTop: "0.6rem" }}>Steps</span>
            <div>
              <div className="list">
                {a.steps.map((s, i) => (
                  <div key={i} style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                    <span className="num" style={{ color: "var(--muted)", width: "1.2rem", fontSize: "0.7rem" }}>{i + 1}</span>
                    {s.type === "Keys" && (
                      <button className="row card" data-nav onClick={() => setSub({ macroKeys: i })}>
                        <span className="row-main" style={{ display: "flex", gap: "0.4rem" }}>
                          {s.keys.length ? s.keys.map((k) => <span key={k} className="keycap">{k}</span>) : <span className="row-sub">Choose keys</span>}
                        </span>
                      </button>
                    )}
                    {s.type === "Text" && (
                      <TextField value={s.text} placeholder="Text to type" onChange={(text) => setAction({ ...a, steps: a.steps.map((x, j) => (j === i ? { type: "Text", text } : x)) })} />
                    )}
                    {s.type === "Wait" && (
                      <button
                        className="row card"
                        data-nav
                        data-adjust
                        ref={(el) => {
                          if (!el || el.dataset.bound) return;
                          el.dataset.bound = "1";
                          el.addEventListener("nav-adjust", (e) => {
                            const d = (e as CustomEvent<number>).detail;
                            setB((x) => {
                              if (x.action.type !== "Macro") return x;
                              const steps = x.action.steps.map((st, j) => (j === i && st.type === "Wait" ? { ...st, ms: Math.max(50, Math.min(10000, st.ms + d * 50)) } : st));
                              return { ...x, action: { ...x.action, steps } };
                            });
                          });
                        }}
                      >
                        <span className="row-main"><div className="row-title">Wait</div></span>
                        <span className="row-value num">{s.ms} ms</span>
                      </button>
                    )}
                    <button className="btn" data-nav aria-label="Remove step" onClick={() => setAction({ ...a, steps: a.steps.filter((_, j) => j !== i) })}>
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.6rem" }}>
                <button className="btn" data-nav onClick={() => macroAdd({ type: "Keys", keys: [] })}><Plus /> Keys</button>
                <button className="btn" data-nav onClick={() => macroAdd({ type: "Text", text: "" })}><Plus /> Text</button>
                <button className="btn" data-nav onClick={() => macroAdd({ type: "Wait", ms: 250 })}><Plus /> Wait</button>
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {sub === "type" && (
        <ListPicker
          title="What should it do"
          items={ACTION_TYPES.map((t) => ({ id: t.type, label: t.label, sub: t.hint }))}
          selected={a.type}
          onClose={() => setSub(null)}
          onPick={(id) => {
            if (id !== a.type) setAction(defaultAction(id as Action["type"]));
            setSub(id === "Keys" ? "keys" : id === "System" ? "system" : id === "Launch" ? "launch" : null);
          }}
        />
      )}
      {sub === "keys" && a.type === "Keys" && (
        <KeyPicker initial={a.keys} onClose={() => setSub(null)} onDone={(keys) => { setAction({ type: "Keys", keys }); setSub(null); }} />
      )}
      {sub && typeof sub === "object" && a.type === "Macro" && (
        <KeyPicker
          initial={(a.steps[sub.macroKeys] as { keys?: string[] })?.keys ?? []}
          onClose={() => setSub(null)}
          onDone={(keys) => {
            setAction({ ...a, steps: a.steps.map((x, j) => (j === sub.macroKeys ? { type: "Keys", keys } : x)) });
            setSub(null);
          }}
        />
      )}
      {sub === "system" && (
        <ListPicker
          title="Windows action"
          items={SYSTEM_ACTIONS.map((s) => ({ id: s.id, label: s.label, group: s.group }))}
          selected={a.type === "System" ? a.action : undefined}
          onClose={() => setSub(null)}
          onPick={(id) => {
            setAction({ type: "System", action: id as never });
            setSub(null);
          }}
        />
      )}
      {sub === "launch" && (
        <ListPicker
          title="Open an app or game"
          sub="Pin more apps from the Apps or Windows page"
          items={launchItems}
          onClose={() => setSub(null)}
          onPick={(id) => {
            const [, path, args] = id.split("|");
            setAction({ type: "Launch", path, args: args ?? "" });
            setSub(null);
          }}
        />
      )}
    </>
  );
}

export function newBinding(buttons: Button[] = []): Binding {
  return { id: uid(), buttons, trigger: "Press", action: { type: "Keys", keys: [] }, repeat: false };
}
