import { useEffect, useState } from "react";
import { api } from "./api";

/** The Windows icon of a program on disk, as a data URL. */
export function useIcon(path: string | null | undefined) {
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setIcon(null);
    if (path && /^[a-z]:\\/i.test(path)) api.appIcon(path).then((i) => live && setIcon(i));
    return () => {
      live = false;
    };
  }, [path]);
  return icon;
}
