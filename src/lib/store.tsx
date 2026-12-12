import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, listen } from "./api";
import type { Config, Game, Status } from "./types";

interface Store {
  config: Config | null;
  saveConfig: (next: Config) => Promise<void>;
  updateConfig: (fn: (c: Config) => Config) => Promise<void>;
  status: Status | null;
  games: Game[];
  refreshGames: () => Promise<void>;
  loadingGames: boolean;
  /** Changes whenever the library is rescanned, so changed cover files reload */
  gamesStamp: number;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [loadingGames, setLoadingGames] = useState(false);
  const [gamesStamp, setGamesStamp] = useState(() => Date.now());

  useEffect(() => {
    api.getConfig().then(setConfig);
    api.getStatus().then(setStatus);
    api.getLibrary(false).then(setGames);
    const subs = [
      listen<Status>("status", setStatus),
      listen<null>("library-updated", () => api.getLibrary(false).then(setGames)),
      listen<null>("overlay-shown", () => api.getConfig().then(setConfig)),
    ];
    return () => subs.forEach((p) => p.then((u) => u()));
  }, []);

  const saveConfig = useCallback(async (next: Config) => {
    setConfig(next);
    await api.saveConfig(next);
  }, []);

  const updateConfig = useCallback(
    async (fn: (c: Config) => Config) => {
      if (!config) return;
      await saveConfig(fn(structuredClone(config)));
    },
    [config, saveConfig],
  );

  const refreshGames = useCallback(async () => {
    setLoadingGames(true);
    try {
      setGames(await api.getLibrary(true));
      setGamesStamp(Date.now());
    } finally {
      setLoadingGames(false);
    }
  }, []);

  return (
    <Ctx.Provider value={{ config, saveConfig, updateConfig, status, games, refreshGames, loadingGames, gamesStamp }}>
      {children}
    </Ctx.Provider>
  );
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}
