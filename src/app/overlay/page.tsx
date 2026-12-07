"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { parsePoeClipboardItem, type ParsedPoeItem } from "@/lib/itemParser";
import { formatChaos, formatDivine, gemTradeUrl, tradeUrl } from "@/lib/format";
import type { PobSummary } from "@/app/api/pob/parse/route";
import type { TreePlanResult } from "@/lib/treePlanner";

type OverlayBridge = {
  isElectron: boolean;
  onClipboardItem: (cb: (text: string) => void) => () => void;
  onLevelUp: (cb: (ev: { character: string; level: number }) => void) => () => void;
  onZoneChange: (cb: (ev: { zone: string }) => void) => () => void;
  onClickThrough: (cb: (enabled: boolean) => void) => () => void;
  readClipboard: () => Promise<string>;
  getLogStatus: () => Promise<{ path: string | null; watching: boolean }>;
  pickLogFile: () => Promise<{ path: string | null; watching: boolean }>;
  toggleClickThrough: () => void;
  hideOverlay: () => void;
  openExternal: (url: string) => void;
};

declare global {
  interface Window {
    poeOverlay?: OverlayBridge;
  }
}

type PriceHit = {
  name: string;
  ninja?: { chaos: number; divine: number };
  watch?: { chaos: number; divine: number };
};

export default function OverlayPage() {
  const { lang, priceLeague, divineChaos } = useApp();
  const es = lang === "es";
  const league = priceLeague ?? "Standard";

  const [tab, setTab] = useState<"hud" | "item" | "log">("hud");
  const [opacity, setOpacity] = useState(0.92);
  const [clickThrough, setClickThrough] = useState(false);
  const [isElectron, setIsElectron] = useState(false);

  // Synced PoB & Tree Plan
  const [pob, setPob] = useState<PobSummary | null>(null);
  const [plan, setPlan] = useState<TreePlanResult | null>(null);
  const [liveLevel, setLiveLevel] = useState<number | null>(null);
  const [liveZone, setLiveZone] = useState<string | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [logStatus, setLogStatus] = useState<{ path: string | null; watching: boolean }>({
    path: null,
    watching: false,
  });

  // Quick PoB import & Live GGG account sync inside overlay
  const [pobUrl, setPobUrl] = useState("");
  const [pobBusy, setPobBusy] = useState(false);
  const [gggAccount, setGggAccount] = useState("");
  const [gggChars, setGggChars] = useState<{ name: string; class: string; level: number; league: string }[]>([]);
  const [gggChar, setGggChar] = useState("");
  const [gggBusy, setGggBusy] = useState(false);
  const [gggErr, setGggErr] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [showConnect, setShowConnect] = useState(false);
  const lastAutoSyncRef = useRef(0);

  // Item / Price check
  const [parsedItem, setParsedItem] = useState<ParsedPoeItem | null>(null);
  const [priceHits, setPriceHits] = useState<PriceHit[]>([]);
  const [priceLoading, setPriceLoading] = useState(false);
  const [itemMsg, setItemMsg] = useState<string | null>(null);

  // Make body transparent when inside Electron overlay
  useEffect(() => {
    const prevBg = document.body.style.background;
    const prevImg = document.body.style.backgroundImage;
    const prevHtmlBg = document.documentElement.style.background;
    if (window.poeOverlay?.isElectron) {
      setIsElectron(true);
      document.documentElement.style.background = "transparent";
      document.body.style.background = "transparent";
      document.body.style.backgroundImage = "none";
    }
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBg;
      document.body.style.backgroundImage = prevImg;
    };
  }, []);

  // Load saved PoB + tree plan + GGG account from localStorage
  useEffect(() => {
    try {
      const p = localStorage.getItem("poe_pob_summary_v1");
      if (p) {
        const parsed = JSON.parse(p) as PobSummary;
        setPob(parsed);
        setLiveLevel(parsed.level);
      }
      const tp = localStorage.getItem("poe_tree_plan_v1");
      if (tp) setPlan(JSON.parse(tp) as TreePlanResult);
      const ga = localStorage.getItem("poe_ggg_account_v1");
      if (ga) {
        const parsed = JSON.parse(ga) as { account: string; character: string };
        if (parsed.account) setGggAccount(parsed.account);
        if (parsed.character) setGggChar(parsed.character);
      }
    } catch {}
  }, []);

  const refreshTreePlan = useCallback(async (s: PobSummary) => {
    if (!s.allocatedNodes?.length) return;
    const skillLow = s.mainSkill.toLowerCase();
    const elem = skillLow.includes("cold") || skillLow.includes("ice") || skillLow.includes("icicle") || skillLow.includes("frost")
      ? "cold"
      : skillLow.includes("lightning") || skillLow.includes("arc") || skillLow.includes("spark")
        ? "lightning"
        : skillLow.includes("fire") || skillLow.includes("ignite")
          ? "fire"
          : skillLow.includes("chaos") || skillLow.includes("poison") || skillLow.includes("hexblast")
            ? "chaos"
            : "phys";
    const r2 = await fetch("/api/tree/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        allocatedNodes: s.allocatedNodes,
        level: s.level,
        className: s.className,
        mainSkill: s.mainSkill,
        mainSkillType: s.mainSkillType,
        element: elem,
        isMine: skillLow.includes("mine"),
        isTrap: skillLow.includes("trap"),
        isBow: skillLow.includes("arrow") || skillLow.includes("shot"),
        isMelee: s.mainSkillType === "attack" && !skillLow.includes("arrow") && !skillLow.includes("shot"),
        lifeInc: Math.round(s.stats["Spec:LifeInc"] ?? 0),
        es: Math.round(s.stats.EnergyShield ?? 0),
        missingElemRes:
          Math.max(0, 75 - (s.stats.FireResist ?? 0)) +
          Math.max(0, 75 - (s.stats.ColdResist ?? 0)) +
          Math.max(0, 75 - (s.stats.LightningResist ?? 0)),
        suppress: Math.round(s.stats.EffectiveSpellSuppressionChance ?? 0),
        crit: s.stats.CritChance ?? 0,
        hitChance: s.stats.HitChance ?? 100,
        focus: "balanced",
      }),
    });
    const d2 = await r2.json();
    if (d2.plan) {
      setPlan(d2.plan);
      localStorage.setItem("poe_tree_plan_v1", JSON.stringify(d2.plan));
    }
  }, []);

  const syncGggCharacter = useCallback(
    async (accOverride?: string, charOverride?: string) => {
      const acc = (accOverride ?? gggAccount).trim();
      const ch = (charOverride ?? gggChar).trim();
      if (!acc || !ch) return;
      setGggBusy(true);
      setGggErr(null);
      try {
        const r = await fetch(
          `/api/ggg/import?account=${encodeURIComponent(acc)}&character=${encodeURIComponent(ch)}`,
        );
        const d = await r.json();
        if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
        const s = d.summary as PobSummary;
        setPob(s);
        setLiveLevel(s.level);
        setLastSync(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
        setShowConnect(false);
        localStorage.setItem("poe_pob_summary_v1", JSON.stringify(s));
        localStorage.setItem("poe_ggg_account_v1", JSON.stringify({ account: acc, character: ch }));
        await refreshTreePlan(s);
      } catch (e) {
        setGggErr(String((e as Error).message ?? e));
      } finally {
        setGggBusy(false);
      }
    },
    [gggAccount, gggChar, refreshTreePlan],
  );

  const loadGggCharacters = async () => {
    if (!gggAccount.trim()) return;
    setGggBusy(true);
    setGggErr(null);
    try {
      const r = await fetch(`/api/ggg/characters?account=${encodeURIComponent(gggAccount.trim())}`);
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
      setGggChars(d.characters ?? []);
      if (d.characters?.[0]?.name) {
        setGggChar(d.characters[0].name);
      }
    } catch (e) {
      setGggErr(String((e as Error).message ?? e));
    } finally {
      setGggBusy(false);
    }
  };

  const inspectText = useCallback(
    async (raw: string) => {
      const item = parsePoeClipboardItem(raw);
      setTab("item");
      if (!item) {
        setParsedItem(null);
        setPriceHits([]);
        setItemMsg(
          es
            ? "No se detectó un ítem de PoE en el portapapeles. Pasa el mouse sobre un ítem en el juego, presiona Ctrl+C y luego Ctrl+D."
            : "No PoE item found in clipboard. Hover an item in-game, press Ctrl+C, then Ctrl+D.",
        );
        return;
      }
      setItemMsg(null);
      setParsedItem(item);
      setPriceHits([]);

      if ((item.rarity === "Unique" || item.rarity === "Gem") && item.priceKind) {
        setPriceLoading(true);
        try {
          const r = await fetch(
            `/api/prices?league=${encodeURIComponent(league)}&kind=${item.priceKind}&q=${encodeURIComponent(item.name)}&pageSize=5`,
          );
          const d = await r.json();
          if (Array.isArray(d.rows)) setPriceHits(d.rows);
        } catch {}
        setPriceLoading(false);
      }
    },
    [es, league],
  );

  // Subscribe to Electron IPC events
  useEffect(() => {
    const api = window.poeOverlay;
    if (!api) return;
    api.getLogStatus().then(setLogStatus).catch(() => {});

    const offClip = api.onClipboardItem((txt) => inspectText(txt));
    const offLvl = api.onLevelUp((ev) => {
      setLiveLevel(ev.level);
      setEvents((prev) => [`⬆ ${ev.character} → Lv ${ev.level}`, ...prev].slice(0, 15));
      // Auto-sync live character from GGG on level-up (throttled to 25s)
      const now = Date.now();
      if (gggAccount && gggChar && now - lastAutoSyncRef.current > 25_000) {
        lastAutoSyncRef.current = now;
        syncGggCharacter();
      }
    });
    const offZone = api.onZoneChange((ev) => {
      setLiveZone(ev.zone);
      setEvents((prev) => [`🗺 ${ev.zone}`, ...prev].slice(0, 15));
      const now = Date.now();
      if (gggAccount && gggChar && now - lastAutoSyncRef.current > 35_000) {
        lastAutoSyncRef.current = now;
        syncGggCharacter();
      }
    });
    const offCt = api.onClickThrough((enabled) => setClickThrough(enabled));

    return () => {
      offClip();
      offLvl();
      offZone();
      offCt();
    };
  }, [inspectText, gggAccount, gggChar, syncGggCharacter]);

  const readClipNow = async () => {
    try {
      const txt = window.poeOverlay
        ? await window.poeOverlay.readClipboard()
        : await navigator.clipboard.readText();
      inspectText(txt);
    } catch {
      setItemMsg(es ? "No se pudo leer el portapapeles." : "Could not read clipboard.");
    }
  };

  const quickImportPob = async () => {
    if (!pobUrl.trim()) return;
    setPobBusy(true);
    try {
      const r = await fetch("/api/pob/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: pobUrl.trim() }),
      });
      const d = await r.json();
      if (d.summary) {
        const s = d.summary as PobSummary;
        setPob(s);
        setLiveLevel(s.level);
        localStorage.setItem("poe_pob_summary_v1", JSON.stringify(s));
        // Also compute tree plan immediately
        if (s.allocatedNodes?.length) {
          const r2 = await fetch("/api/tree/plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              allocatedNodes: s.allocatedNodes,
              level: s.level,
              className: s.className,
              mainSkill: s.mainSkill,
              mainSkillType: s.mainSkillType,
              element: "cold",
              isMine: s.mainSkill.toLowerCase().includes("mine"),
              isTrap: s.mainSkill.toLowerCase().includes("trap"),
              isBow: s.mainSkill.toLowerCase().includes("arrow") || s.mainSkill.toLowerCase().includes("shot"),
              isMelee: false,
              lifeInc: Math.round(s.stats["Spec:LifeInc"] ?? 0),
              es: Math.round(s.stats.EnergyShield ?? 0),
              missingElemRes:
                Math.max(0, 75 - (s.stats.FireResist ?? 0)) +
                Math.max(0, 75 - (s.stats.ColdResist ?? 0)) +
                Math.max(0, 75 - (s.stats.LightningResist ?? 0)),
              suppress: Math.round(s.stats.EffectiveSpellSuppressionChance ?? 0),
              crit: s.stats.CritChance ?? 0,
              hitChance: s.stats.HitChance ?? 100,
              focus: "balanced",
            }),
          });
          const d2 = await r2.json();
          if (d2.plan) {
            setPlan(d2.plan);
            localStorage.setItem("poe_tree_plan_v1", JSON.stringify(d2.plan));
          }
        }
      }
    } catch {}
    setPobBusy(false);
  };

  const openUrl = (url: string) => {
    if (window.poeOverlay) window.poeOverlay.openExternal(url);
    else window.open(url, "_blank", "noreferrer");
  };

  const curLvl = liveLevel ?? pob?.level ?? 1;
  const fire = Math.round(pob?.stats.FireResist ?? 0);
  const cold = Math.round(pob?.stats.ColdResist ?? 0);
  const light = Math.round(pob?.stats.LightningResist ?? 0);
  const chaos = Math.round(pob?.stats.ChaosResist ?? -60);

  return (
    <div
      className="max-w-md mx-auto rounded-lg border border-gold/50 overflow-hidden shadow-2xl text-xs"
      style={{
        backgroundColor: `rgba(17, 13, 10, ${opacity})`,
        backdropFilter: "blur(6px)",
      }}
    >
      {/* Draggable header bar */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-2 bg-panel/90 border-b border-line select-none"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="title-serif text-sm text-gold-bright font-semibold truncate">
            PoE Atlas HUD
          </span>
          {liveLevel && (
            <span className="px-1.5 py-0.5 rounded bg-gold/15 text-gold-bright text-[10px] tabular-nums">
              Lv {liveLevel}
            </span>
          )}
          {clickThrough && (
            <span className="px-1.5 py-0.5 rounded bg-up/20 text-up text-[10px]">
              LOCKED (Shift+F8)
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-1"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
        >
          <input
            type="range"
            min={0.35}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            title={es ? "Opacidad" : "Opacity"}
            className="w-12 accent-gold cursor-pointer"
          />
          {isElectron && (
            <button
              className="btn text-[10px] py-0.5 px-1.5"
              onClick={() => window.poeOverlay?.hideOverlay()}
              title="Shift+Space"
            >
              _
            </button>
          )}
          <button
            className="btn text-[10px] py-0.5 px-1.5"
            onClick={() => openUrl("http://localhost:3000/calculator")}
            title={es ? "Abrir app completa" : "Open full app"}
          >
            ↗
          </button>
        </div>
      </div>

      {/* Tabs + Quick Clipboard Check button */}
      <div className="flex items-center justify-between gap-1 px-2.5 py-1.5 bg-panel2/80 border-b border-line">
        <div className="flex gap-1">
          {(
            [
              ["hud", es ? "Nodos / HUD" : "Nodes / HUD"],
              ["item", es ? "Item (Ctrl+D)" : "Item (Ctrl+D)"],
              ["log", "Client.txt"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-2 py-1 rounded text-[11px] transition-colors ${
                tab === id
                  ? "bg-gold text-bg font-semibold"
                  : "text-muted hover:text-text"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <button className="btn text-[10px] py-0.5 px-2" onClick={readClipNow}>
          📋 {es ? "Leer ítem" : "Check"}
        </button>
      </div>

      {/* BODY */}
      <div className="p-3 space-y-3 max-h-[540px] overflow-y-auto">
        {/* ==================== TAB 1: HUD & NODE ROADMAP ==================== */}
        {tab === "hud" && (
          <>
            {/* Live GGG Account Sync panel */}
            {(!pob || showConnect) && (
              <div className="rounded border border-gold/40 bg-panel2/80 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-gold-bright">
                    {es ? "Conectar Cuenta PoE (En Vivo)" : "Connect PoE Account (Live Sync)"}
                  </span>
                  {pob && (
                    <button className="text-muted text-[11px]" onClick={() => setShowConnect(false)}>
                      ×
                    </button>
                  )}
                </div>
                <div className="flex gap-1">
                  <input
                    className="input flex-1 text-xs py-1"
                    placeholder={es ? "Cuenta PoE (ej. Nombre#1234)" : "PoE Account (e.g. Name#1234)"}
                    value={gggAccount}
                    onChange={(e) => setGggAccount(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadGggCharacters()}
                  />
                  <button className="btn text-xs py-1" onClick={loadGggCharacters} disabled={gggBusy}>
                    {gggBusy ? "…" : es ? "Buscar" : "Find"}
                  </button>
                </div>
                {gggChars.length > 0 && (
                  <div className="flex gap-1">
                    <select
                      className="input flex-1 text-xs py-1"
                      value={gggChar}
                      onChange={(e) => setGggChar(e.target.value)}
                    >
                      {gggChars.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} (Lv {c.level} {c.class} · {c.league})
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn text-xs py-1 !border-gold !text-gold-bright"
                      onClick={() => syncGggCharacter()}
                      disabled={gggBusy}
                    >
                      {gggBusy ? "…" : es ? "Sincronizar" : "Sync"}
                    </button>
                  </div>
                )}
                {gggErr && <div className="text-[11px] text-down">{gggErr}</div>}

                <div className="border-t border-line/60 pt-2 flex gap-1">
                  <input
                    className="input flex-1 text-xs py-1"
                    placeholder={es ? "O pega un link pobb.in/..." : "Or paste a pobb.in/... link"}
                    value={pobUrl}
                    onChange={(e) => setPobUrl(e.target.value)}
                  />
                  <button className="btn text-xs py-1" onClick={quickImportPob} disabled={pobBusy}>
                    {pobBusy ? "…" : "PoB"}
                  </button>
                </div>
              </div>
            )}

            {pob && (
              <>
                {/* Build bar + Resists + Live Sync button */}
                <div className="rounded border border-line bg-panel2/70 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-gold-bright truncate">
                      {pob.mainSkill} · {pob.ascendClassName}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-muted tabular-nums">Lv {curLvl}</span>
                      {gggAccount && gggChar ? (
                        <button
                          className="btn text-[10px] py-0 px-1.5 !border-up/60 !text-up"
                          onClick={() => syncGggCharacter()}
                          disabled={gggBusy}
                          title={es ? "Sincronizar personaje en vivo desde GGG" : "Sync live character from GGG"}
                        >
                          {gggBusy ? "…" : "↻"}
                        </button>
                      ) : null}
                      <button
                        className="btn text-[10px] py-0 px-1.5"
                        onClick={() => setShowConnect((v) => !v)}
                        title={es ? "Cambiar cuenta / PoB" : "Change account / PoB"}
                      >
                        ⚙
                      </button>
                    </div>
                  </div>
                  {(liveZone || lastSync) && (
                    <div className="flex items-center justify-between text-[10px] text-muted">
                      <span className="truncate">{liveZone ? `🗺 ${liveZone}` : ""}</span>
                      {lastSync && <span className="text-up shrink-0">● Sync {lastSync}</span>}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-line/60 tabular-nums">
                    <span>
                      Life: <b className="text-text">{Math.round(pob.stats.Life ?? 0)}</b>
                    </span>
                    <span className="flex gap-2">
                      <span className={fire < 75 ? "text-down font-bold" : "text-[#f56565]"}>F {fire}%</span>
                      <span className={cold < 75 ? "text-down font-bold" : "text-[#76e4f7]"}>C {cold}%</span>
                      <span className={light < 75 ? "text-down font-bold" : "text-[#63b3ed]"}>L {light}%</span>
                      <span className="text-[#c084fc]">Ch {chaos}%</span>
                    </span>
                  </div>
                </div>

                {/* Next Passive Tree Steps */}
                {plan && plan.steps.length > 0 ? (
                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider text-gold font-semibold">
                      {es ? "Próximos nodos del árbol" : "Next Passive Tree Nodes"}
                    </div>
                    {plan.steps.slice(0, 4).map((st) => {
                      const isCurrent = curLvl + 1 >= st.fromLevel && curLvl < st.toLevel;
                      return (
                        <div
                          key={st.step}
                          className={`rounded border p-2 space-y-1 ${
                            isCurrent
                              ? "border-[#2dd4bf] bg-[#0f766e]/20"
                              : "border-line bg-panel2/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-gold-bright">
                              {st.step}. {st.target.name}
                            </span>
                            <span className="text-[10px] text-[#99f6e4] tabular-nums">
                              Lv {st.fromLevel}–{st.toLevel} ({st.pointsCost}p)
                            </span>
                          </div>
                          <div className="text-[11px] text-muted leading-snug">
                            {st.path.map((n) => n.name).join(" → ")}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-muted text-[11px]">
                    {es
                      ? "Abre la pestaña Ruta de Nodos en /calculator una vez para sincronizar el camino."
                      : "Open the Node Path tab in /calculator once to sync your tree roadmap."}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ==================== TAB 2: ITEM & PRICE CHECK ==================== */}
        {tab === "item" && (
          <div className="space-y-2.5">
            {itemMsg && <div className="text-muted text-[11px]">{itemMsg}</div>}
            {!parsedItem && !itemMsg && (
              <div className="text-muted text-center py-4">
                {es
                  ? "En PoE, pasa el mouse por un ítem, presiona Ctrl+C y luego Ctrl+D (o pulsa 'Leer ítem')."
                  : "In PoE, hover an item, press Ctrl+C, then Ctrl+D (or click 'Check')."}
              </div>
            )}

            {parsedItem && (
              <div className="rounded border border-line bg-panel2/80 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div
                      className={`font-semibold text-sm ${
                        parsedItem.rarity === "Unique"
                          ? "text-unique"
                          : parsedItem.rarity === "Gem"
                            ? "text-gem"
                            : parsedItem.rarity === "Rare"
                              ? "text-gold-bright"
                              : "text-text"
                      }`}
                    >
                      {parsedItem.name}
                    </div>
                    <div className="text-[11px] text-muted">
                      {parsedItem.baseType !== parsedItem.name ? `${parsedItem.baseType} · ` : ""}
                      {parsedItem.itemClass}
                      {parsedItem.itemLevel ? ` · iLvl ${parsedItem.itemLevel}` : ""}
                      {parsedItem.links >= 4 ? ` · ${parsedItem.links}L` : ""}
                    </div>
                  </div>
                  <button
                    className="btn text-[11px] py-0.5 px-2 !border-gold/70 !text-gold-bright"
                    onClick={() =>
                      openUrl(
                        parsedItem.rarity === "Gem"
                          ? gemTradeUrl(league, parsedItem.name)
                          : tradeUrl(league, parsedItem.name, parsedItem.baseType),
                      )
                    }
                  >
                    Trade ↗
                  </button>
                </div>

                {/* Live prices for Uniques & Gems */}
                {(parsedItem.rarity === "Unique" || parsedItem.rarity === "Gem") && (
                  <div className="rounded bg-panel border border-line p-2 space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-muted">
                      {es ? `Precio en ${league}` : `Price in ${league}`}
                    </div>
                    {priceLoading ? (
                      <div className="text-muted animate-pulse">{es ? "Consultando…" : "Checking…"}</div>
                    ) : priceHits.length > 0 ? (
                      priceHits.slice(0, 3).map((h, i) => {
                        const c = h.ninja?.chaos ?? h.watch?.chaos ?? 0;
                        return (
                          <div key={i} className="flex justify-between tabular-nums">
                            <span className="truncate max-w-[180px]">{h.name}</span>
                            <span className="text-gold-bright font-semibold">
                              {formatChaos(c)}c ({formatDivine(c, divineChaos)}d)
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-muted">{es ? "Sin datos de precio en ninja/watch." : "No ninja/watch price data."}</div>
                    )}
                  </div>
                )}

                {/* Quick Stat & Build Fit evaluation for Rares / Gear */}
                {(parsedItem.summary.life > 0 ||
                  parsedItem.summary.totalElemRes > 0 ||
                  parsedItem.summary.chaosRes > 0 ||
                  parsedItem.summary.moveSpeed > 0 ||
                  parsedItem.summary.suppress > 0 ||
                  parsedItem.summary.plusGems > 0) && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {parsedItem.summary.life > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-up/15 text-up">
                        +{parsedItem.summary.life} Life
                      </span>
                    )}
                    {parsedItem.summary.totalElemRes > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-gold/15 text-gold-bright">
                        +{parsedItem.summary.totalElemRes}% Elem Res
                      </span>
                    )}
                    {parsedItem.summary.coldRes > 0 && cold < 75 && pob && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0f766e]/30 text-[#99f6e4]">
                        ✓ +{parsedItem.summary.coldRes}% Cold (te falta)
                      </span>
                    )}
                    {parsedItem.summary.lightRes > 0 && light < 75 && pob && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0f766e]/30 text-[#99f6e4]">
                        ✓ +{parsedItem.summary.lightRes}% Light (te falta)
                      </span>
                    )}
                    {parsedItem.summary.fireRes > 0 && fire < 75 && pob && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0f766e]/30 text-[#99f6e4]">
                        ✓ +{parsedItem.summary.fireRes}% Fire (te falta)
                      </span>
                    )}
                    {parsedItem.summary.moveSpeed > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-gem/15 text-gem">
                        +{parsedItem.summary.moveSpeed}% MS
                      </span>
                    )}
                    {parsedItem.summary.suppress > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-gem/15 text-gem">
                        +{parsedItem.summary.suppress}% Suppress
                      </span>
                    )}
                    {parsedItem.summary.plusGems > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-unique/20 text-[#f09b59]">
                        +{parsedItem.summary.plusGems} Gem Lv
                      </span>
                    )}
                  </div>
                )}

                {parsedItem.mods.length > 0 && (
                  <ul className="space-y-0.5 text-[11px] text-muted border-t border-line/60 pt-1.5">
                    {parsedItem.mods.slice(0, 6).map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: CLIENT.TXT LOG ==================== */}
        {tab === "log" && (
          <div className="space-y-2.5 text-[11px]">
            <div className="rounded border border-line bg-panel2/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-gold">Client.txt</span>
                <span className={logStatus.watching ? "text-up" : "text-muted"}>
                  {logStatus.watching ? "● Activo" : "○ Inactivo"}
                </span>
              </div>
              <div className="text-muted break-all">
                {logStatus.path ??
                  (es
                    ? "No detectado automáticamente (solo disponible dentro del overlay Electron)."
                    : "Not auto-detected (available inside Electron overlay).")}
              </div>
              {isElectron && (
                <button
                  className="btn text-[11px] py-0.5 px-2"
                  onClick={async () => {
                    const st = await window.poeOverlay!.pickLogFile();
                    setLogStatus(st);
                  }}
                >
                  {es ? "Seleccionar Client.txt…" : "Select Client.txt…"}
                </button>
              )}
            </div>

            <div className="space-y-1">
              <div className="text-muted uppercase text-[10px]">
                {es ? "Atajos globales (Electron)" : "Global hotkeys (Electron)"}
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-text/90">
                <span><b className="text-gold">Shift + Space</b>: {es ? "Mostrar/Ocultar" : "Show/Hide"}</span>
                <span><b className="text-gold">Ctrl + D</b>: {es ? "Leer ítem" : "Check item"}</span>
                <span><b className="text-gold">Shift + F8</b>: Click-through</span>
              </div>
            </div>

            {events.length > 0 && (
              <div className="space-y-1 border-t border-line pt-2">
                <div className="text-muted uppercase text-[10px]">{es ? "Eventos recientes" : "Recent events"}</div>
                {events.map((ev, i) => (
                  <div key={i} className="text-text/90">
                    {ev}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
