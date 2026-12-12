import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api, listen } from "../../lib/api";
import { getFocused, onFocusChange } from "../../lib/nav";
import { uid, useStore } from "../../lib/store";
import { describeAction, STICK_MODES, TRIGGERS } from "../../lib/labels";
import { ALL_BUTTONS, isDown, type Binding, type Button, type PadState, type Profile, type StickMode, type WindowEntry } from "../../lib/types";
import { Combo, Glyph } from "../../components/Glyph";
import { PadDiagram } from "../../components/PadDiagram";
import { Confirm } from "../../components/Dialog";
import { ListPicker } from "../../components/Pickers";
import { useToast } from "../../components/Toast";
import { BindingEditor, newBinding } from "../BindingEditor";
import { usePageNav } from "../Gamebar";

const LEFT: Button[] = ["LT", "LB", "View", "LS", "Up", "Left", "Down", "Right"];
const RIGHT: Button[] = ["RT", "RB", "Menu", "Y", "X", "B", "A", "RS"];

const KIND_LABEL = { Desktop: "Used everywhere else", Game: "When a game is in front", App: "" } as const;

function StickRow({ label, value, onChange }: { label: string; value: StickMode; onChange: (m: StickMode) => void }) {
  const i = STICK_MODES.findIndex((m) => m.id === value);
  const step = (d: number) => onChange(STICK_MODES[(i + d + STICK_MODES.length) % STICK_MODES.length].id);
  return (
    <button
      className="row card"
      data-nav
      data-adjust
      onClick={() => step(1)}
      ref={(el) => {
        if (!el) return;
        (el as HTMLElement & { _step?: (d: number) => void })._step = step;
        if (el.dataset.bound) return;
        el.dataset.bound = "1";
        el.addEventListener("nav-adjust", (e) => (el as HTMLElement & { _step?: (d: number) => void })._step?.((e as CustomEvent<number>).detail));
      }}
    >
      <span className="row-main">
        <div className="row-sub">{label}</div>
        <div className="row-title">{STICK_MODES[i]?.label}</div>
      </span>
      <span className="row-value">
        <ChevronLeft />
        <ChevronRight />
      </span>
    </button>
  );
}

export function Controls() {
  const { config, saveConfig, status } = useStore();
  const toast = useToast();
  const [profileId, setProfileId] = useState<string>(status?.profile_id ?? "desktop");
  const [editing, setEditing] = useState<{ binding: Binding; isNew: boolean } | null>(null);
  const [pressed, setPressed] = useState<Set<Button>>(new Set());
  const [focusBtn, setFocusBtn] = useState<Button | null>(null);
  const [pickApp, setPickApp] = useState<WindowEntry[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const profile = config?.profiles.find((p) => p.id === profileId) ?? config?.profiles[0];

  useEffect(() => {
    // The pad reports about 30 times a second; only re-render when a button changes
    let last = -1;
    const un = listen<PadState>("pad", (s) => {
      if (s.buttons === last) return;
      last = s.buttons;
      setPressed(new Set(ALL_BUTTONS.filter((b) => isDown(s, b))));
    });
    const off = onFocusChange((el) => setFocusBtn((el?.dataset.button as Button) ?? null));
    return () => {
      un.then((u) => u());
      off();
    };
  }, []);

  const guideReserved = config?.settings.overlay_button === "Guide";
  const reserved = useMemo<Button[]>(() => (guideReserved ? ["Guide"] : []), [guideReserved]);

  const updateProfile = (fn: (p: Profile) => void) => {
    if (!config || !profile) return;
    const next = structuredClone(config);
    const p = next.profiles.find((x) => x.id === profile.id)!;
    fn(p);
    return saveConfig(next);
  };

  const single = (b: Button) => profile?.bindings.find((x) => x.buttons.length === 1 && x.buttons[0] === b && x.trigger === "Press");
  const extras = useMemo(
    () => profile?.bindings.filter((x) => x.buttons.length > 1 || x.trigger !== "Press") ?? [],
    [profile],
  );

  const openButton = (b: Button) => {
    const existing = single(b);
    setEditing({ binding: existing ? structuredClone(existing) : newBinding([b]), isNew: !existing });
  };

  const saveBinding = (b: Binding) => {
    let replaced = false;
    updateProfile((p) => {
      p.bindings = p.bindings.filter((x) => {
        if (x.id === b.id) return false;
        const same = x.buttons.length === b.buttons.length && x.buttons.every((y) => b.buttons.includes(y)) && x.trigger === b.trigger;
        if (same) replaced = true;
        return !same;
      });
      p.bindings.push(b);
    })?.then(() => toast(replaced ? "Saved, the old binding for these buttons was replaced" : "Binding saved"));
    setEditing(null);
  };

  const deleteBinding = (id: string) => {
    updateProfile((p) => {
      p.bindings = p.bindings.filter((x) => x.id !== id);
    })?.then(() => toast("Binding removed"));
    setEditing(null);
  };

  usePageNav(
    [
      { b: "A", label: "Edit" },
      { b: "Y", label: "Add binding" },
      { b: "X", label: profile?.kind === "App" ? "Delete profile" : "Reset profile" },
      { b: "B", label: "Close" },
    ],
    (a) => {
      if (a === "y") {
        setEditing({ binding: newBinding(), isNew: true });
        return true;
      }
      if (a === "x") {
        if (!getFocused()?.closest(".controls-main")) return false;
        setConfirmDelete(true);
        return true;
      }
      return false;
    },
  );

  if (!config || !profile) return null;

  const label = (b: Button) => {
    const s = single(b);
    if (b === "Guide") return "Opens the gamebar";
    return s ? describeAction(s.action) : "Not set";
  };

  const addProfile = async () => {
    const wins = await api.listWindows();
    const seen = new Set<string>();
    setPickApp(wins.filter((w) => w.exe && !seen.has(w.exe) && seen.add(w.exe) && !config.profiles.some((p) => p.match_exe.includes(w.exe))));
  };

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Controls</h1>
        <span className="page-sub">
          {status?.profile_name ? `In use now: ${status.profile_name}` : ""}
        </span>
      </div>
      <div className="controls">
        <aside>
          <h3 className="section-label">Profiles</h3>
          <div className="list profile-list">
            {config.profiles.map((p) => (
              <button
                key={p.id}
                className="row"
                data-nav
                aria-current={p.id === profile.id}
                data-autofocus={p.id === profile.id || undefined}
                onClick={() => setProfileId(p.id)}
              >
                <span className="row-main">
                  <div className="row-title">{p.name}</div>
                  <div className="profile-kind">{p.kind === "App" ? p.match_exe.join(", ") : KIND_LABEL[p.kind]}</div>
                </span>
                {status?.profile_id === p.id && <span className="status-dot ok" aria-label="In use" />}
              </button>
            ))}
            <button className="row" data-nav onClick={addProfile}>
              <span className="row-icon"><Plus /></span>
              <span className="row-main"><div className="row-title">Profile for an app</div></span>
            </button>
          </div>
        </aside>

        <div className="controls-main">
          <div className="card pad-stage">
            <div className="pad-labels left">
              {LEFT.map((b) => (
                <button key={b} className={`pad-label${pressed.has(b) ? " lit" : ""}`} data-nav data-button={b} onClick={() => openButton(b)}>
                  <Glyph b={b} />
                  <span>{label(b)}</span>
                </button>
              ))}
            </div>
            <PadDiagram pressed={pressed} focus={focusBtn} />
            <div className="pad-labels right">
              {RIGHT.map((b) => (
                <button key={b} className={`pad-label${pressed.has(b) ? " lit" : ""}`} data-nav data-button={b} onClick={() => openButton(b)}>
                  <Glyph b={b} />
                  <span>{label(b)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sticks">
            <StickRow label="Left stick" value={profile.left_stick} onChange={(m) => updateProfile((p) => void (p.left_stick = m))} />
            <StickRow label="Right stick" value={profile.right_stick} onChange={(m) => updateProfile((p) => void (p.right_stick = m))} />
          </div>

          <section className="section">
            <h3 className="section-label">Combinations, holds and double taps</h3>
            <div className="list">
              {extras.map((x) => (
                <button key={x.id} className="row binding-row" data-nav onClick={() => setEditing({ binding: structuredClone(x), isNew: false })}>
                  <span className="row-main">
                    <div className="row-title">
                      <Combo buttons={x.buttons} />
                      {x.trigger !== "Press" && <span className="trigger-tag">{TRIGGERS.find((t) => t.id === x.trigger)?.label}</span>}
                    </div>
                  </span>
                  <span className="row-value">{describeAction(x.action)}</span>
                </button>
              ))}
              <button className="row" data-nav onClick={() => setEditing({ binding: newBinding(), isNew: true })}>
                <span className="row-icon"><Plus /></span>
                <span className="row-main"><div className="row-title">Add a binding</div><div className="row-sub">Any button, combination, hold or double tap</div></span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {editing && (
        <BindingEditor
          initial={editing.binding}
          reserved={reserved}
          onClose={() => setEditing(null)}
          onSave={saveBinding}
          onDelete={editing.isNew ? undefined : () => deleteBinding(editing.binding.id)}
        />
      )}

      {pickApp && (
        <ListPicker
          title="Profile for an app"
          sub="Pick an open app. Its profile starts as a copy of Desktop"
          items={pickApp.map((w) => ({ id: w.exe, label: w.exe.replace(/\.exe$/i, ""), sub: w.title, icon: w.icon ? <img src={w.icon} alt="" /> : undefined }))}
          onClose={() => setPickApp(null)}
          onPick={(exe) => {
            const base = config.profiles.find((p) => p.kind === "Desktop")!;
            const id = uid();
            const next = structuredClone(config);
            next.profiles.push({ ...structuredClone(base), id, name: exe.replace(/\.exe$/i, "").replace(/^./, (s) => s.toUpperCase()), kind: "App", match_exe: [exe] });
            saveConfig(next).then(() => toast("Profile created"));
            setProfileId(id);
            setPickApp(null);
          }}
        />
      )}

      {confirmDelete && (
        <Confirm
          title={profile.kind === "App" && !["browser"].includes(profile.id) ? `Delete the ${profile.name} profile?` : `Reset ${profile.name} to its defaults?`}
          sub={profile.kind === "App" && !["browser"].includes(profile.id) ? "The app goes back to the Desktop layout" : "Your changes to this profile are lost"}
          confirm={profile.kind === "App" && !["browser"].includes(profile.id) ? "Delete" : "Reset"}
          danger
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            setConfirmDelete(false);
            if (profile.kind === "App" && profile.id !== "browser") {
              const next = structuredClone(config);
              next.profiles = next.profiles.filter((p) => p.id !== profile.id);
              await saveConfig(next);
              setProfileId("desktop");
              toast("Profile deleted");
            } else {
              const fresh = await api.resetProfile(profile.id);
              await saveConfig(fresh);
              toast("Profile reset");
            }
          }}
        />
      )}
    </>
  );
}
