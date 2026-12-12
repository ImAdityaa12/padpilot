import { useRef } from "react";
import { Keyboard } from "lucide-react";
import { api } from "../lib/api";
import { focusEl } from "../lib/nav";

/** A text box you fill with the on-screen keyboard: select it and the keyboard opens. */
export function TextField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className="field"
      data-nav
      onClick={() => {
        input.current?.focus();
        api.showKeyboard();
      }}
    >
      <Keyboard />
      <input
        ref={input}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") stopTyping();
        }}
      />
    </div>
  );
}

/** If a text box is being typed in, leave it and hide the keyboard. Returns true if it was. */
export function stopTyping() {
  const el = document.activeElement as HTMLElement | null;
  if (el?.tagName !== "INPUT") return false;
  el.blur();
  api.hideKeyboard();
  focusEl(el.closest<HTMLElement>("[data-nav]"));
  return true;
}
