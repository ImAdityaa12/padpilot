import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles/app.css";
import { windowLabel } from "./lib/api";
import { installKeyboardNav, installPointerFocus } from "./lib/nav";
import { StoreProvider } from "./lib/store";
import { ToastProvider } from "./components/Toast";
import { Gamebar } from "./overlay/Gamebar";
import { KeyboardApp } from "./keyboard/Keyboard";

function Root() {
  const label = windowLabel();
  useEffect(() => {
    const a = installPointerFocus();
    const b = label === "overlay" ? installKeyboardNav() : () => {};
    return () => {
      a();
      b();
    };
  }, [label]);
  if (label === "keyboard") return <KeyboardApp />;
  return (
    <StoreProvider>
      <ToastProvider>
        <Gamebar />
      </ToastProvider>
    </StoreProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
