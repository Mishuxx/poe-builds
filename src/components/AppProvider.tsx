"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { translate, type DictKey, type Lang } from "@/lib/i18n";

export type League = {
  id: string;
  hardcore: boolean;
  ssf: boolean;
  ruthless: boolean;
  permanent: boolean;
  tradeable: boolean;
};

export type ListItem = {
  key: string;
  league: string;
  name: string;
  label?: string;
  icon?: string;
  chaos: number;
  qty: number;
};

type Divine = { ninja: { chaos: number } | null; watch: { chaos: number } | null } | null;

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: DictKey) => string;
  leagues: League[];
  leaguesError: string | null;
  league: string | null;
  setLeague: (l: string) => void;
  priceLeague: string | null; // trade league used for prices (maps SSF -> trade)
  divine: Divine;
  divineChaos: number | null;
  list: ListItem[];
  addToList: (i: Omit<ListItem, "qty">) => void;
  updateQty: (key: string, league: string, qty: number) => void;
  removeFromList: (key: string, league: string) => void;
  clearList: () => void;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

function tradeLeagueFor(l: League | undefined, all: League[]): string | null {
  if (!l) return null;
  if (l.tradeable) return l.id;
  const match = all.find(
    (x) => x.tradeable && x.hardcore === l.hardcore && x.ruthless === l.ruthless && x.permanent === l.permanent,
  );
  return match?.id ?? null;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("es");
  const [leagues, setLeagues] = useState<League[]>([]);
  const [leaguesError, setLeaguesError] = useState<string | null>(null);
  const [league, setLeagueState] = useState<string | null>(null);
  const [divine, setDivine] = useState<Divine>(null);
  const [list, setList] = useState<ListItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  // Restore persisted preferences.
  useEffect(() => {
    try {
      const l = localStorage.getItem("lang") as Lang | null;
      if (l === "es" || l === "en") setLangState(l);
      else if (!navigator.language.toLowerCase().startsWith("es")) setLangState("en");
      const lg = localStorage.getItem("league");
      if (lg) setLeagueState(lg);
      const ls = localStorage.getItem("buildList");
      if (ls) setList(JSON.parse(ls));
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (hydrated) localStorage.setItem("buildList", JSON.stringify(list));
  }, [list, hydrated]);

  // Load leagues.
  useEffect(() => {
    fetch("/api/leagues")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setLeagues(d.leagues);
      })
      .catch((e) => setLeaguesError(String(e.message ?? e)));
  }, []);

  // Pick a default league once both are known.
  useEffect(() => {
    if (!hydrated || leagues.length === 0) return;
    if (!league || !leagues.some((l) => l.id === league)) {
      const def = leagues.find((l) => !l.permanent && !l.hardcore && !l.ssf && !l.ruthless) ?? leagues[0];
      setLeagueState(def.id);
    }
  }, [hydrated, leagues, league]);

  const priceLeague = useMemo(
    () => tradeLeagueFor(leagues.find((l) => l.id === league), leagues),
    [league, leagues],
  );

  useEffect(() => {
    if (!priceLeague) return;
    setDivine(null);
    fetch(`/api/currency?league=${encodeURIComponent(priceLeague)}`)
      .then((r) => r.json())
      .then((d) => !d.error && setDivine(d))
      .catch(() => {});
  }, [priceLeague]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem("lang", l);
  }, []);
  const setLeague = useCallback((l: string) => {
    setLeagueState(l);
    localStorage.setItem("league", l);
  }, []);
  const t = useCallback((k: DictKey) => translate(lang, k), [lang]);

  const addToList = useCallback((i: Omit<ListItem, "qty">) => {
    setList((prev) => {
      const ex = prev.find((p) => p.key === i.key && p.league === i.league);
      if (ex) return prev.map((p) => (p === ex ? { ...p, qty: p.qty + 1, chaos: i.chaos } : p));
      return [...prev, { ...i, qty: 1 }];
    });
  }, []);
  const updateQty = useCallback((key: string, lg: string, qty: number) => {
    setList((prev) => prev.map((p) => (p.key === key && p.league === lg ? { ...p, qty: Math.max(1, qty) } : p)));
  }, []);
  const removeFromList = useCallback((key: string, lg: string) => {
    setList((prev) => prev.filter((p) => !(p.key === key && p.league === lg)));
  }, []);
  const clearList = useCallback(() => setList([]), []);

  const divineChaos = divine?.ninja?.chaos ?? divine?.watch?.chaos ?? null;

  const value: Ctx = {
    lang,
    setLang,
    t,
    leagues,
    leaguesError,
    league,
    setLeague,
    priceLeague,
    divine,
    divineChaos,
    list,
    addToList,
    updateQty,
    removeFromList,
    clearList,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
