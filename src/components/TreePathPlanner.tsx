"use client";

import { useEffect, useState } from "react";
import type { PobSummary } from "@/app/api/pob/parse/route";
import type { BuildReport } from "@/lib/advisor";
import type { PathReasonTag, PlanFocus, TreePlanResult } from "@/lib/treePlanner";
import { PassiveTreeCanvas } from "./PassiveTreeCanvas";

const TAG_STYLE: Record<PathReasonTag, string> = {
  life: "border-up/50 bg-up/15 text-up",
  damage: "border-unique/60 bg-unique/15 text-[#f09b59]",
  resistances: "border-gold/60 bg-gold/15 text-gold-bright",
  suppression: "border-gem/50 bg-gem/15 text-gem",
  crit: "border-[#c084fc]/50 bg-[#c084fc]/15 text-[#c084fc]",
  reservation: "border-[#63b3ed]/50 bg-[#63b3ed]/15 text-[#63b3ed]",
};

export function TreePathPlanner({
  pob,
  report,
  es,
}: {
  pob: PobSummary;
  report: BuildReport;
  es: boolean;
}) {
  const [focus, setFocus] = useState<PlanFocus>("balanced");
  const [plan, setPlan] = useState<TreePlanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({});
  const [showAllocated, setShowAllocated] = useState(false);
  const [focusNodeId, setFocusNodeId] = useState<number | null>(null);

  useEffect(() => {
    if (!pob.allocatedNodes || pob.allocatedNodes.length === 0) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);

    const st = pob.stats;
    const elemTarget = report.stage === "early_campaign" ? 50 : 75;
    const missingElemRes =
      Math.max(0, elemTarget - (st.FireResist ?? 0)) +
      Math.max(0, elemTarget - (st.ColdResist ?? 0)) +
      Math.max(0, elemTarget - (st.LightningResist ?? 0));

    fetch("/api/tree/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        allocatedNodes: pob.allocatedNodes,
        level: pob.level,
        className: pob.className,
        mainSkill: pob.mainSkill,
        mainSkillType: pob.mainSkillType,
        element: report.archetype.element,
        isMine: report.archetype.isMine,
        isTrap: report.archetype.isTrap,
        isBow: report.archetype.isBow,
        isMelee: report.archetype.isMelee,
        lifeInc: Math.round(st["Spec:LifeInc"] ?? 0),
        es: Math.round(st.EnergyShield ?? 0),
        missingElemRes,
        suppress: Math.round(st.EffectiveSpellSuppressionChance ?? st.SpellSuppressionChance ?? 0),
        crit: st.CritChance ?? 0,
        hitChance: st.HitChance ?? 100,
        focus,
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        const p = d.plan as TreePlanResult;
        setPlan(p);
        try {
          localStorage.setItem("poe_tree_plan_v1", JSON.stringify(p));
        } catch {}
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(String(e.message ?? e));
      })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [pob, report, focus]);

  const tagLabel: Record<PathReasonTag, string> = {
    life: es ? "Vida / ES" : "Life / ES",
    damage: es ? "Daño" : "Damage",
    resistances: es ? "Resistencias" : "Resistances",
    suppression: "Spell Suppress",
    crit: es ? "Crítico" : "Crit",
    reservation: es ? "Reserva Maná" : "Reservation",
  };

  const focuses: { id: PlanFocus; label: string }[] = [
    { id: "balanced", label: es ? "Balanceado" : "Balanced" },
    { id: "damage", label: es ? "Priorizar Daño" : "Prioritize Damage" },
    { id: "defence", label: es ? "Priorizar Vida/Defensa" : "Prioritize Life/Def" },
    { id: "resistances", label: es ? "Resistencias" : "Resistances" },
  ];

  const copyName = (name: string) => {
    navigator.clipboard?.writeText(name).catch(() => {});
    setCopied(name);
    setTimeout(() => setCopied((c) => (c === name ? null : c)), 1400);
  };

  if (!pob.allocatedNodes || pob.allocatedNodes.length === 0) {
    return (
      <div className="rounded border border-line bg-panel2 p-4 text-xs text-muted">
        {es
          ? "Este PoB no incluye nodos asignados en el árbol pasivo."
          : "This PoB does not include allocated passive tree nodes."}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Focus bar */}
      <div className="rounded border border-line bg-panel2 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <div className="font-semibold text-gold-bright">
            {es
              ? `Ruta de nodos para tus próximos niveles (desde Lv ${pob.level})`
              : `Passive Tree Roadmap for your next levels (from Lv ${pob.level})`}
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            {es
              ? "Calculado sobre el grafo oficial del árbol de PoE 1 desde tus nodos actuales (camino más corto en puntos)."
              : "Computed on GGG's official PoE 1 passive tree graph from your current allocated nodes (shortest path in points)."}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {focuses.map((f) => (
            <button
              key={f.id}
              onClick={() => setFocus(f.id)}
              className={`btn text-[11px] py-1 px-2 ${
                focus === f.id ? "!border-gold !text-gold-bright bg-gold/10" : ""
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="py-6 text-center text-xs text-muted animate-pulse">
          {es ? "Calculando ruta óptima en el árbol pasivo…" : "Computing optimal passive tree path…"}
        </div>
      )}

      {error && <div className="text-xs text-down">{error}</div>}

      {plan && !loading && (
        <>
          <PassiveTreeCanvas
            allocatedNodes={pob.allocatedNodes}
            steps={plan.steps}
            focusNodeId={focusNodeId}
            es={es}
          />

          <div className="space-y-2.5">
            {plan.steps.map((st) => {
              const isDone = !!doneSteps[st.step];
              return (
                <div
                  key={st.step}
                  className={`rounded border p-3.5 space-y-2.5 transition-opacity ${
                    isDone ? "opacity-50 border-line bg-panel2/40" : "border-line bg-panel2/80"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-panel border border-line text-gold tabular-nums">
                          {es ? `Paso ${st.step}` : `Step ${st.step}`} · Lv {st.fromLevel}–{st.toLevel} ({st.pointsCost} pts)
                        </span>
                        <span className={`text-[10px] uppercase px-2 py-0.5 rounded border ${TAG_STYLE[st.reasonTag]}`}>
                          {tagLabel[st.reasonTag]}
                        </span>
                        <span className={`font-semibold text-sm ${isDone ? "line-through text-muted" : "text-gold-bright"}`}>
                          {st.target.name}
                        </span>
                      </div>

                      {/* Target notable stats */}
                      <ul className="text-xs text-text/90 space-y-0.5 pl-1">
                        {st.target.stats.map((line, i) => (
                          <li key={i}>• {line}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        className="btn text-[11px] py-0.5 px-2 !border-[#2dd4bf]/60 !text-[#99f6e4]"
                        onClick={() => setFocusNodeId(st.target.id)}
                      >
                        {es ? "Ver en árbol" : "Locate"}
                      </button>
                      <button
                        className="btn text-[11px] py-0.5 px-2"
                        onClick={() => copyName(st.target.name)}
                      >
                        {copied === st.target.name
                          ? es
                            ? "✓ Copiado"
                            : "✓ Copied"
                          : es
                            ? "Copiar (Ctrl+F)"
                            : "Copy (Ctrl+F)"}
                      </button>
                      <a
                        href={`https://www.poewiki.net/wiki/${encodeURIComponent(st.target.name.replace(/\s+/g, "_"))}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn text-[11px] py-0.5 px-2"
                      >
                        Wiki ↗
                      </a>
                      <label className="flex items-center gap-1 text-[11px] text-muted cursor-pointer ml-1">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={(e) =>
                            setDoneSteps((prev) => ({ ...prev, [st.step]: e.target.checked }))
                          }
                        />
                        {es ? "Hecho" : "Done"}
                      </label>
                    </div>
                  </div>

                  {/* Exact node-by-node path */}
                  <div className="pt-2 border-t border-line/60">
                    <div className="text-[11px] text-muted mb-1.5">
                      {es ? "Camino paso a paso desde tu árbol actual:" : "Step-by-step path from your current tree:"}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[11px]">
                      {st.path.map((nd, idx) => (
                        <span key={nd.id} className="flex items-center gap-1">
                          {idx > 0 && <span className="text-muted">→</span>}
                          <span
                            title={nd.stats.join("\n")}
                            className={`px-2 py-0.5 rounded border ${
                              nd.id === st.target.id
                                ? "border-gold bg-gold/15 text-gold-bright font-semibold"
                                : "border-line bg-panel text-text/80"
                            }`}
                          >
                            {nd.name}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Already allocated notables */}
          {plan.allocatedNotables.length > 0 && (
            <div className="pt-1 text-xs">
              <button
                className="text-muted hover:text-gold"
                onClick={() => setShowAllocated((v) => !v)}
              >
                {showAllocated ? "▾" : "▸"}{" "}
                {es ? "Notables ya asignados en tu PoB" : "Notables already allocated in your PoB"} (
                {plan.allocatedNotables.length})
              </button>
              {showAllocated && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {plan.allocatedNotables.map((n) => (
                    <span
                      key={n.id}
                      title={n.stats.join("\n")}
                      className="px-2 py-0.5 rounded bg-panel border border-line text-[11px] text-muted"
                    >
                      {n.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
