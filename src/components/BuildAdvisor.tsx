"use client";

import { useMemo, useState } from "react";
import { useApp } from "./AppProvider";
import {
  analyzePobBuild,
  type AdviceCategory,
  type AdviceSeverity,
  type SimPatch,
} from "@/lib/advisor";
import {
  ITEM_CATEGORIES,
  TRADE_STATS,
  buildTradeSearchUrl,
  type ItemCategory,
  type TradeSearchSpec,
  type TradeStatKey,
  type TradeStatusOption,
} from "@/lib/tradeBuilder";
import type { PobSummary } from "@/app/api/pob/parse/route";
import { TreePathPlanner } from "./TreePathPlanner";

type Tab = "all" | AdviceCategory | "gear";

const SEV_STYLE: Record<AdviceSeverity, string> = {
  critical: "border-down/60 bg-down/15 text-down",
  high: "border-unique/60 bg-unique/15 text-[#f09b59]",
  medium: "border-gold/50 bg-gold/10 text-gold-bright",
  tip: "border-gem/50 bg-gem/10 text-gem",
};

function ScoreBar({ label, score }: { label: string; score: number }) {
  const color = score >= 80 ? "bg-up" : score >= 50 ? "bg-gold" : "bg-down";
  return (
    <div className="bg-panel2 rounded p-2.5 space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="tabular-nums font-semibold text-text">{score}%</span>
      </div>
      <div className="h-1.5 bg-panel rounded overflow-hidden">
        <div className={`h-full rounded transition-all ${color}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

function TradeSearchCard({
  initial,
  league,
  es,
}: {
  initial: TradeSearchSpec;
  league: string;
  es: boolean;
}) {
  const [spec, setSpec] = useState<TradeSearchSpec>(initial);
  const [addKey, setAddKey] = useState<TradeStatKey | "">("");

  const url = useMemo(() => buildTradeSearchUrl(league, spec), [league, spec]);

  if (spec.gemName) {
    return (
      <div className="rounded border border-line bg-panel p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <span className="text-gem font-semibold">{spec.gemName}</span>
          <span className="text-muted ml-2">{spec.label}</span>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="btn !border-gold/70 !text-gold-bright text-xs"
        >
          {es ? "Buscar gema en Trade ↗" : "Search gem on Trade ↗"}
        </a>
      </div>
    );
  }

  const availableToAdd = (Object.keys(TRADE_STATS) as TradeStatKey[]).filter(
    (k) => !spec.stats.some((s) => s.statKey === k),
  );

  const updateStat = (idx: number, patch: Partial<{ min: number; enabled: boolean }>) => {
    setSpec((prev) => ({
      ...prev,
      stats: prev.stats.map((st, i) => (i === idx ? { ...st, ...patch } : st)),
    }));
  };

  const addStat = (key: TradeStatKey) => {
    setSpec((prev) => ({
      ...prev,
      stats: [...prev.stats, { statKey: key, min: 1, enabled: true }],
    }));
    setAddKey("");
  };

  return (
    <div className="rounded border border-line bg-panel p-3 space-y-2.5 text-xs">
      {/* Header row: item category + open trade button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-gold-bright">{spec.label}</span>
          <select
            className="input text-xs py-0.5 px-2"
            value={spec.category}
            onChange={(e) => setSpec((p) => ({ ...p, category: e.target.value as ItemCategory }))}
          >
            {ITEM_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {es ? c.es : c.en}
              </option>
            ))}
          </select>
        </div>

        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="btn !border-gold !text-gold-bright bg-gold/10 font-semibold text-xs"
        >
          {es ? "Buscar en PoE Trade ↗" : "Open PoE Trade Search ↗"}
        </a>
      </div>

      {/* Filters row: Sale mode, Max Req Level, Links, Colors, Budget, DPS */}
      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted">
        <select
          className="input py-0.5 px-1.5 text-xs text-text"
          value={spec.status ?? "securable"}
          onChange={(e) => setSpec((p) => ({ ...p, status: e.target.value as TradeStatusOption }))}
        >
          <option value="securable">Instant Buyout</option>
          <option value="available">{es ? "Instant + Online" : "Instant + In Person"}</option>
          <option value="online">{es ? "Solo Online" : "In Person (Online)"}</option>
        </select>

        <label className="flex items-center gap-1">
          <span>{es ? "Req Lv ≤" : "Req Lv ≤"}</span>
          <input
            type="number"
            min={1}
            max={100}
            className="input w-14 py-0.5 px-1.5 text-xs text-right tabular-nums"
            value={spec.maxReqLevel ?? ""}
            onChange={(e) =>
              setSpec((p) => ({
                ...p,
                maxReqLevel: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
        </label>

        <label className="flex items-center gap-1">
          <span>Links ≥</span>
          <select
            className="input py-0.5 px-1.5 text-xs"
            value={spec.minLinks ?? 0}
            onChange={(e) => {
              const n = Number(e.target.value);
              setSpec((p) => ({ ...p, minLinks: n > 0 ? n : undefined }));
            }}
          >
            <option value={0}>{es ? "Cualq." : "Any"}</option>
            <option value={4}>4L</option>
            <option value={5}>5L</option>
            <option value={6}>6L</option>
          </select>
        </label>

        {spec.minLinks && spec.minLinks >= 2 && (
          <div className="flex items-center gap-1">
            <span>{es ? "Colores:" : "Colors:"}</span>
            {(["r", "g", "b"] as const).map((col) => (
              <input
                key={col}
                type="number"
                min={0}
                max={6}
                placeholder={col.toUpperCase()}
                className={`input w-10 py-0.5 px-1 text-xs text-center tabular-nums ${
                  col === "r" ? "text-[#f56565]" : col === "g" ? "text-[#5cb85c]" : "text-[#63b3ed]"
                }`}
                value={spec.colors?.[col] ?? ""}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSpec((p) => ({
                    ...p,
                    colors: { ...p.colors, [col]: v > 0 ? v : undefined },
                  }));
                }}
              />
            ))}
          </div>
        )}

        {spec.minEdps !== undefined && (
          <label className="flex items-center gap-1">
            <span>eDPS ≥</span>
            <input
              type="number"
              min={0}
              className="input w-16 py-0.5 px-1.5 text-xs text-right tabular-nums"
              value={spec.minEdps}
              onChange={(e) => setSpec((p) => ({ ...p, minEdps: Number(e.target.value) || 0 }))}
            />
          </label>
        )}

        {spec.minPdps !== undefined && (
          <label className="flex items-center gap-1">
            <span>pDPS ≥</span>
            <input
              type="number"
              min={0}
              className="input w-16 py-0.5 px-1.5 text-xs text-right tabular-nums"
              value={spec.minPdps}
              onChange={(e) => setSpec((p) => ({ ...p, minPdps: Number(e.target.value) || 0 }))}
            />
          </label>
        )}

        <label className="flex items-center gap-1">
          <span>{es ? "Máx Chaos" : "Max Chaos"}</span>
          <input
            type="number"
            min={0}
            placeholder="∞"
            className="input w-14 py-0.5 px-1.5 text-xs text-right tabular-nums"
            value={spec.maxChaos ?? ""}
            onChange={(e) =>
              setSpec((p) => ({
                ...p,
                maxChaos: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
        </label>
      </div>

      {/* Editable mod chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {spec.stats.map((st, idx) => {
          const meta = TRADE_STATS[st.statKey];
          return (
            <div
              key={st.statKey}
              className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] ${
                st.enabled
                  ? "border-gold/50 bg-panel2 text-text"
                  : "border-line bg-panel text-muted opacity-60"
              }`}
            >
              <input
                type="checkbox"
                checked={st.enabled}
                onChange={(e) => updateStat(idx, { enabled: e.target.checked })}
              />
              <span>{es ? meta.es : meta.en}</span>
              <span className="text-muted">≥</span>
              <input
                type="number"
                min={0}
                className="bg-panel border border-line rounded w-12 px-1 py-0 text-right tabular-nums text-gold-bright"
                value={st.min}
                onChange={(e) => updateStat(idx, { min: Number(e.target.value) || 0 })}
              />
            </div>
          );
        })}

        {availableToAdd.length > 0 && (
          <select
            className="input text-[11px] py-1 px-2 text-muted"
            value={addKey}
            onChange={(e) => {
              if (e.target.value) addStat(e.target.value as TradeStatKey);
            }}
          >
            <option value="">{es ? "+ Añadir mod…" : "+ Add mod…"}</option>
            {availableToAdd.map((k) => (
              <option key={k} value={k}>
                {es ? TRADE_STATS[k].es : TRADE_STATS[k].en}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

export function BuildAdvisor({
  pob,
  activeSims,
  onToggleSim,
}: {
  pob: PobSummary;
  activeSims: Record<string, SimPatch>;
  onToggleSim: (id: string, patch: SimPatch) => void;
}) {
  const { lang, priceLeague } = useApp();
  const report = useMemo(() => analyzePobBuild(pob, lang), [pob, lang]);
  const [tab, setTab] = useState<Tab>("all");
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<string | null>(null);

  const es = lang === "es";
  const league = priceLeague ?? "Standard";

  const sevLabel: Record<AdviceSeverity, string> = {
    critical: es ? "Crítico" : "Critical",
    high: es ? "Prioridad alta" : "High priority",
    medium: es ? "Mejora" : "Upgrade",
    tip: es ? "Recomendación" : "Tip",
  };

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "all", label: es ? "Todas" : "All", count: report.advice.length },
    { id: "resistances", label: es ? "Resistencias" : "Resistances", count: report.advice.filter((a) => a.category === "resistances").length },
    { id: "damage", label: es ? "Daño" : "Damage", count: report.advice.filter((a) => a.category === "damage").length },
    { id: "defences", label: es ? "Defensas" : "Defences", count: report.advice.filter((a) => a.category === "defences").length },
    { id: "nodes", label: es ? "Ruta de Nodos" : "Node Path", count: pob.allocatedNodes?.length ? undefined : report.advice.filter((a) => a.category === "nodes").length },
    { id: "gear", label: es ? "Equipo" : "Equipped Gear", count: pob.equippedItems.length },
  ];

  const visibleAdvice = (
    tab === "all"
      ? report.advice
      : tab === "gear"
        ? []
        : report.advice.filter((a) => a.category === tab)
  ).filter((a) => !(a.id === "nodes-core" && pob.allocatedNodes?.length > 0));

  const copyNode = (name: string) => {
    const clean = name.split("/")[0].split("(")[0].trim();
    navigator.clipboard?.writeText(clean).catch(() => {});
    setCopied(name);
    setTimeout(() => setCopied((c) => (c === name ? null : c)), 1400);
  };

  const wikiUrl = (name: string) =>
    `https://www.poewiki.net/wiki/${encodeURIComponent(name.split("/")[0].split("(")[0].trim().replace(/\s+/g, "_"))}`;

  return (
    <section className="panel p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="title-serif text-xl text-gold-bright">
              {es ? "Asistente interactivo de mejoras" : "Interactive Upgrade Advisor"}
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded border border-gold/40 bg-gold/10 text-gold-bright">
              {report.stageLabel}
            </span>
          </div>
          <p className="text-xs text-muted mt-1">{report.stageGoal}</p>
        </div>
        <span className="text-xs px-2.5 py-1 rounded bg-panel2 border border-line text-gold tabular-nums shrink-0">
          {es ? "Salud de build" : "Build readiness"}: <b>{report.scores.overall}%</b>
        </span>
      </div>

      {/* Readiness score bars */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <ScoreBar label={es ? "Resistencias" : "Resistances"} score={report.scores.resistances} />
        <ScoreBar label={es ? "Vida y Defensas" : "Life & Defences"} score={report.scores.defences} />
        <ScoreBar label={es ? "Daño" : "Damage"} score={report.scores.damage} />
        <ScoreBar label={es ? "Links" : "Links"} score={report.scores.links} />
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-line pb-3">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={`btn text-xs ${tab === tb.id ? "!border-gold !text-gold-bright bg-gold/10" : ""}`}
          >
            {tb.label}
            {tb.count !== undefined && <span className="ml-1 opacity-70">({tb.count})</span>}
          </button>
        ))}
      </div>

      {/* Interactive Passive Tree Map & Path Planner (visible in All and Node Path tabs!) */}
      {(tab === "nodes" || tab === "all") && pob.allocatedNodes?.length > 0 && (
        <TreePathPlanner pob={pob} report={report} es={es} />
      )}

      {/* Advice cards */}
      {tab !== "gear" && (
        <div className="space-y-3">
          {visibleAdvice.length === 0 && (
            <div className="text-sm text-muted py-6 text-center">
              {es
                ? "¡Todo se ve muy bien en esta categoría! No se detectaron problemas."
                : "Everything looks solid in this category! No issues detected."}
            </div>
          )}

          {visibleAdvice.map((card) => {
            const isDone = !!done[card.id];
            const isSimActive = !!activeSims[card.id];
            return (
              <article
                key={card.id}
                className={`rounded-md border p-4 space-y-3 transition-opacity ${
                  isDone ? "opacity-50 border-line bg-panel2/40" : "border-line bg-panel2/80"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] uppercase tracking-wider px-2 py-0.5 rounded border ${SEV_STYLE[card.severity]}`}>
                        {sevLabel[card.severity]}
                      </span>
                      <h3 className={`font-semibold text-sm ${isDone ? "line-through text-muted" : "text-text"}`}>
                        {card.title}
                      </h3>
                    </div>
                    <p className="text-xs text-muted">{card.reason}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {card.simPatch && (
                      <button
                        className={`btn text-xs ${
                          isSimActive ? "!border-up !text-up bg-up/10" : "!border-gold/70 !text-gold-bright"
                        }`}
                        onClick={() => onToggleSim(card.id, card.simPatch!)}
                      >
                        {isSimActive ? "✓ " : "⚡ "}
                        {card.simPatch.label}
                      </button>
                    )}
                    <label className="flex items-center gap-1.5 text-xs text-muted cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={(e) => setDone((d) => ({ ...d, [card.id]: e.target.checked }))}
                      />
                      {es ? "Hecho" : "Done"}
                    </label>
                  </div>
                </div>

                {/* Where to get it */}
                {card.whereToGet.length > 0 && (
                  <div className="space-y-1 text-xs">
                    <div className="text-gold font-medium">
                      {es ? "Qué necesitas y dónde conseguirlo:" : "What you need & where to get it:"}
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-text/90">
                      {card.whereToGet.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Interactive Trade Search Builders by Item Type & Mods */}
                {card.searches && card.searches.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs text-gold font-medium">
                      {es
                        ? `Constructor de búsqueda en Trade (${league}) — ajusta tipo de ítem, links y mods:`
                        : `Trade Search Builder (${league}) — customize item type, links & mods:`}
                    </div>
                    {card.searches.map((sc) => (
                      <TradeSearchCard key={sc.id} initial={sc} league={league} es={es} />
                    ))}
                  </div>
                )}

                {/* Recommended passive tree nodes */}
                {card.nodes && card.nodes.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="text-gold font-medium">
                      {es ? "Nodos del árbol pasivo / Masteries (Ctrl+F en PoB):" : "Passive Tree Nodes / Masteries (Ctrl+F in PoB):"}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {card.nodes.map((nd) => (
                        <div
                          key={nd.name}
                          className="rounded border border-line bg-panel p-2.5 flex flex-col justify-between gap-1.5"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-gold-bright">{nd.name}</span>
                              <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-panel2 text-muted">
                                {nd.kind}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted mt-0.5">{nd.note}</p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              className="btn text-[11px] py-0.5 px-2"
                              onClick={() => copyNode(nd.name)}
                            >
                              {copied === nd.name
                                ? es
                                  ? "✓ Copiado"
                                  : "✓ Copied"
                                : es
                                  ? "Copiar para PoB"
                                  : "Copy for PoB"}
                            </button>
                            <a
                              href={wikiUrl(nd.name)}
                              target="_blank"
                              rel="noreferrer"
                              className="btn text-[11px] py-0.5 px-2"
                            >
                              Wiki ↗
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Equipped Gear Slot Audit with 1-click Trade upgrade search */}
      {tab === "gear" && (
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          {pob.equippedItems.map((it) => {
            const weak = report.weakSlots.find((w) => w.slot === it.slot);
            const rarityColor =
              it.rarity === "UNIQUE"
                ? "text-unique"
                : it.rarity === "RARE"
                  ? "text-gold-bright"
                  : it.rarity === "MAGIC"
                    ? "text-[#8888ff]"
                    : "text-text";
            return (
              <div
                key={it.slot}
                className={`rounded border p-3 space-y-2 flex flex-col justify-between ${
                  weak ? "border-unique/50 bg-unique/5" : "border-line bg-panel2/60"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-muted">{it.slot}</div>
                      <div className={`font-semibold text-sm ${rarityColor}`}>{it.name}</div>
                      {it.baseType !== it.name && (
                        <div className="text-[11px] text-muted">{it.baseType}</div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1 justify-end">
                      {it.hasLife && (
                        <span className="px-1.5 py-0.5 rounded bg-up/15 text-up text-[10px]">Life</span>
                      )}
                      {it.hasRes && (
                        <span className="px-1.5 py-0.5 rounded bg-gold/15 text-gold text-[10px]">Res</span>
                      )}
                      {it.hasMoveSpeed && (
                        <span className="px-1.5 py-0.5 rounded bg-gem/15 text-gem text-[10px]">MS</span>
                      )}
                    </div>
                  </div>

                  {weak && (
                    <div className="text-[11px] text-[#f09b59] bg-panel rounded px-2 py-1 border border-unique/30">
                      ⚠ {weak.issues.join(" · ")}
                    </div>
                  )}

                  {it.mods.length > 0 && (
                    <ul className="space-y-0.5 text-[11px] text-muted">
                      {it.mods.slice(0, 6).map((m, i) => (
                        <li key={i} className="truncate" title={m}>
                          {m}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {weak && (
                  <a
                    href={buildTradeSearchUrl(league, weak.tradeSearch)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn !border-gold/70 !text-gold-bright text-[11px] text-center"
                  >
                    {es ? `Buscar mejor ${it.slot} en Trade ↗` : `Search better ${it.slot} on Trade ↗`}
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
