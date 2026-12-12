// Controller navigation: a stack of layers (page, dialog, picker), each with a root
// element. Directions move focus to the nearest [data-nav] element in that direction.
import { useEffect, useRef } from "react";
import type { NavAction } from "./types";

type Handler = (a: NavAction) => boolean | void;

interface Layer {
  id: number;
  root: () => HTMLElement | null;
  handler: { current?: Handler };
  last: HTMLElement | null;
}

const layers: Layer[] = [];
let nextId = 1;
let focused: HTMLElement | null = null;
const listeners = new Set<(el: HTMLElement | null) => void>();

export function onFocusChange(cb: (el: HTMLElement | null) => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function top() {
  return layers[layers.length - 1];
}

function candidates(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-nav]")).filter((el) => {
    if (el.hasAttribute("disabled") || el.dataset.nav === "off") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

export function focusEl(el: HTMLElement | null, opts: { scroll?: boolean } = {}) {
  if (focused && focused !== el) focused.removeAttribute("data-focused");
  focused = el;
  if (!el) return;
  el.setAttribute("data-focused", "");
  el.focus({ preventScroll: true });
  if (opts.scroll !== false) el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  const layer = top();
  if (layer && layer.root()?.contains(el)) layer.last = el;
  listeners.forEach((l) => l(el));
}

export function getFocused() {
  return focused;
}

/** Focuses the layer's remembered element, its [data-autofocus] element or its first item. */
export function ensureFocus(force = false) {
  const layer = top();
  const root = layer?.root();
  if (!layer || !root) return;
  if (!force && focused && focused.isConnected && root.contains(focused)) return;
  const remembered = layer.last && layer.last.isConnected && root.contains(layer.last) ? layer.last : null;
  const auto = root.querySelector<HTMLElement>("[data-autofocus]");
  focusEl(remembered ?? auto ?? candidates(root)[0] ?? null);
}

function move(dir: "up" | "down" | "left" | "right") {
  const layer = top();
  const root = layer?.root();
  if (!root) return false;
  if (!focused || !focused.isConnected || !root.contains(focused)) {
    ensureFocus(true);
    return true;
  }
  const c = focused.getBoundingClientRect();
  const cx = c.left + c.width / 2;
  const cy = c.top + c.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of candidates(root)) {
    if (el === focused) continue;
    const r = el.getBoundingClientRect();
    const rx = r.left + r.width / 2;
    const ry = r.top + r.height / 2;
    let primary: number;
    let overlap: number;
    let offset: number;
    if (dir === "down" || dir === "up") {
      primary = dir === "down" ? r.top - c.bottom : c.top - r.bottom;
      if ((dir === "down" ? ry <= cy : ry >= cy) || primary < -c.height / 2) continue;
      overlap = Math.min(r.right, c.right) - Math.max(r.left, c.left);
      offset = Math.abs(rx - cx);
    } else {
      primary = dir === "right" ? r.left - c.right : c.left - r.right;
      if ((dir === "right" ? rx <= cx : rx >= cx) || primary < -c.width / 2) continue;
      overlap = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top);
      offset = Math.abs(ry - cy);
    }
    const score = Math.max(primary, 0) + (overlap > 0 ? offset * 0.3 : offset * 2 + 400);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) {
    focusEl(best);
    return true;
  }
  return false;
}

export function dispatch(action: NavAction) {
  const layer = top();
  if (!layer) return;
  if (focused && !focused.isConnected) focused = null;
  if (focused && (action === "left" || action === "right") && focused.dataset.adjust !== undefined) {
    focused.dispatchEvent(new CustomEvent("nav-adjust", { detail: action === "left" ? -1 : 1 }));
    return;
  }
  if (layer.handler.current?.(action)) return;
  switch (action) {
    case "up":
    case "down":
    case "left":
    case "right":
      move(action);
      break;
    case "accept":
      if (focused && focused.isConnected) focused.click();
      else ensureFocus(true);
      break;
  }
}

export function scrollBy(dy: number) {
  const layer = top();
  const root = layer?.root();
  if (!root) return;
  const container = (focused?.closest("[data-scroll]") as HTMLElement | null) ?? root.querySelector<HTMLElement>("[data-scroll]");
  container?.scrollBy({ top: dy * 6 });
}

/** Registers a navigation layer for as long as the component is mounted and `active`. */
export function useNavLayer(ref: React.RefObject<HTMLElement | null>, handler?: Handler, active = true) {
  const handlerRef = useRef<Handler | undefined>(handler);
  handlerRef.current = handler;
  useEffect(() => {
    if (!active) return;
    const layer: Layer = { id: nextId++, root: () => ref.current, handler: handlerRef, last: null };
    const prev = focused;
    layers.push(layer);
    requestAnimationFrame(() => ensureFocus(true));
    return () => {
      const i = layers.findIndex((l) => l.id === layer.id);
      if (i >= 0) layers.splice(i, 1);
      const below = top();
      if (below) {
        const back = below.last?.isConnected ? below.last : prev?.isConnected ? prev : null;
        if (back) focusEl(back, { scroll: false });
        else requestAnimationFrame(() => ensureFocus(true));
      }
    };
  }, [active, ref]);
}

/** Moves focus to an element when the mouse points at it, so mouse and pad share one focus. */
export function installPointerFocus() {
  const onOver = (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-nav]");
    const root = top()?.root();
    if (el && root?.contains(el) && el !== focused) focusEl(el, { scroll: false });
  };
  window.addEventListener("mouseover", onOver);
  return () => window.removeEventListener("mouseover", onOver);
}

/** Keyboard fallback so the overlay also works with a keyboard (and in a browser preview). */
export function installKeyboardNav() {
  const map: Record<string, NavAction> = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    Enter: "accept", Escape: "back", q: "lb", e: "rb", x: "x", y: "y", "1": "lt", "3": "rt", m: "menu", v: "view",
  };
  const onKey = (ev: KeyboardEvent) => {
    const typing = (ev.target as HTMLElement)?.tagName === "INPUT" || (ev.target as HTMLElement)?.tagName === "TEXTAREA";
    if (typing && !["ArrowUp", "ArrowDown", "Escape", "Enter"].includes(ev.key)) return;
    if (typing && ev.key === "Enter") return;
    const a = map[ev.key];
    if (a) {
      ev.preventDefault();
      dispatch(a);
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
