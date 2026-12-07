"use client";

import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import {
  BUILD_PRESETS,
  DAMAGE_COLORS,
  DAMAGE_TYPES,
  ENEMY_PRESETS,
  calculateWithSensitivity,
  type BuildConfig,
  type DamageType,
  type MoreMod,
} from "@/lib/damage";
import type { DictKey } from "@/lib/i18n";
import type { PobSummary } from "@/app/api/pob/parse/route";
import { BuildAdvisor } from "@/components/BuildAdvisor";
import type { SimPatch } from "@/lib/advisor";

const STORAGE_KEY = "poe_calc_build_v1";
const EXAMPLE_POBBIN = "https://pobb.in/eQVFNoqVZrza";

function formatDps(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 10_000) return `${(v / 1_000).toFixed(1)}k`;
  return Math.round(v).toLocaleString();
}

function NumInput({
  value,
  onChange,
  step = 1,
  min,
  max,
  className = "w-full",
}: {
  value: number;
  onChange: (n: number) => void;
  step?: number;
  min?: number;
  max?: number;
  className?: string;
}) {
  return (
    <input
      type="number"
      step={step}
      min={min}
      max={max}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className={`input tabular-nums text-right ${className}`}
    />
  );
}

type PobWhatIf = {
  extraMore: number; // % more damage
  extraSpeed: number; // % more attack/cast speed
  extraCritMulti: number; // +X% crit multi
  extraPen: number; // -X% enemy res / pen
  extraTaken: number; // +X% inc damage taken (shock, etc.)
  hitCount: number; // projectiles / totems / overlap multiplier
};

const DEFAULT_WHATIF: PobWhatIf = {
  extraMore: 0,
  extraSpeed: 0,
  extraCritMulti: 0,
  extraPen: 0,
  extraTaken: 0,
  hitCount: 1,
};

function guessPrimaryElement(s: PobSummary): DamageType {
  const txt = `${s.mainSkill} ${s.gems.map((g) => g.name).join(" ")}`.toLowerCase();
  if (txt.includes("lightning") || txt.includes("arc") || txt.includes("spark") || txt.includes("shock")) return "lightning";
  if (txt.includes("cold") || txt.includes("ice") || txt.includes("frost") || txt.includes("hatred") || txt.includes("winter")) return "cold";
  if (txt.includes("fire") || txt.includes("ignite") || txt.includes("combustion") || txt.includes("immolate")) return "fire";
  if (txt.includes("chaos") || txt.includes("poison") || txt.includes("hexblast") || txt.includes("bane") || txt.includes("void manipulation")) return "chaos";
  return "phys";
}

export default function CalculatorPage() {
  const { t } = useApp();
  const [mode, setMode] = useState<"manual" | "pob">("manual");
  const [cfg, setCfg] = useState<BuildConfig>(BUILD_PRESETS.la_deadeye);
  const [hydrated, setHydrated] = useState(false);
  const [baseline, setBaseline] = useState<number | null>(null);

  // PoB import state
  const [pobInput, setPobInput] = useState("");
  const [pobLoading, setPobLoading] = useState(false);
  const [pobError, setPobError] = useState<string | null>(null);
  const [pobSummary, setPobSummary] = useState<PobSummary | null>(null);
  const [whatIf, setWhatIf] = useState<PobWhatIf>(DEFAULT_WHATIF);
  const [activeSims, setActiveSims] = useState<Record<string, SimPatch>>({});
  const [showOtherGroups, setShowOtherGroups] = useState(false);

  // Live GGG Account import state
  const [gggAccount, setGggAccount] = useState("");
  const [gggChars, setGggChars] = useState<{ name: string; class: string; level: number; league: string }[]>([]);
  const [gggChar, setGggChar] = useState("");
  const [gggBusy, setGggBusy] = useState(false);
  const [gggErr, setGggErr] = useState<string | null>(null);

  const toggleSim = (id: string, p: SimPatch) => {
    setActiveSims((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = p;
      return next;
    });
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setCfg(JSON.parse(saved));
      const savedPob = localStorage.getItem("poe_pob_summary_v1");
      if (savedPob) {
        setPobSummary(JSON.parse(savedPob));
        setMode("pob");
      }
      const ga = localStorage.getItem("poe_ggg_account_v1");
      if (ga) {
        const parsed = JSON.parse(ga) as { account: string; character: string };
        if (parsed.account) setGggAccount(parsed.account);
        if (parsed.character) setGggChar(parsed.character);
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated && pobSummary) {
      try {
        localStorage.setItem("poe_pob_summary_v1", JSON.stringify(pobSummary));
      } catch {}
    }
  }, [pobSummary, hydrated]);

  useEffect(() => {
    if (hydrated) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
      } catch {}
    }
  }, [cfg, hydrated]);

  const res = useMemo(() => calculateWithSensitivity(cfg), [cfg]);

  // Simulated DPS for PoB What-If mode (combines manual sliders + active Advisor upgrade simulations)
  const pobSim = useMemo(() => {
    if (!pobSummary) return null;
    const st = pobSummary.stats;
    const baseDps = st.FullDPS && st.FullDPS > 0 ? st.FullDPS : st.CombinedDPS ?? st.TotalDPS ?? 0;
    const baseHitDps = st.TotalDPS ?? baseDps;
    const baseDotDps = st.TotalDotDPS ?? 0;
    const baseSpeed = st.Speed ?? 1;
    const baseCrit = Math.min(100, Math.max(0, st.CritChance ?? 0)) / 100;
    const baseCritMult = Math.max(1, st.CritMultiplier ?? 1.5);

    const sims = Object.values(activeSims);
    let moreMult = Math.max(0, 1 + whatIf.extraMore / 100);
    let extraSpeedTotal = whatIf.extraSpeed;
    let extraCritMultiTotal = whatIf.extraCritMulti;
    let extraPenTotal = whatIf.extraPen;
    let extraTakenTotal = whatIf.extraTaken;

    for (const sim of sims) {
      if (sim.extraMore) moreMult *= Math.max(0, 1 + sim.extraMore / 100);
      if (sim.extraSpeed) extraSpeedTotal += sim.extraSpeed;
      if (sim.extraCritMulti) extraCritMultiTotal += sim.extraCritMulti;
      if (sim.extraPen) extraPenTotal += sim.extraPen;
      if (sim.extraTaken) extraTakenTotal += sim.extraTaken;
    }

    const oldCritFactor = 1 + baseCrit * (baseCritMult - 1);
    const newCritMult = Math.max(1, baseCritMult + extraCritMultiTotal / 100);
    const newCritFactor = 1 + baseCrit * (newCritMult - 1);
    const critRatio = oldCritFactor > 0 ? newCritFactor / oldCritFactor : 1;

    const speedMult = Math.max(0.1, 1 + extraSpeedTotal / 100);
    const penMult = Math.max(0.1, 1 + extraPenTotal / 100);
    const takenMult = Math.max(0.1, 1 + extraTakenTotal / 100);
    const countMult = Math.max(0.1, whatIf.hitCount || 1);

    const simHitDps = baseHitDps * moreMult * speedMult * critRatio * penMult * takenMult * countMult;
    const simDotDps = baseDotDps * moreMult * penMult * takenMult;
    const simTotalDps =
      baseHitDps > 0 || baseDotDps > 0
        ? simHitDps + simDotDps
        : baseDps * moreMult * speedMult * critRatio * penMult * takenMult * countMult;

    const deltaPct = baseDps > 0 ? ((simTotalDps - baseDps) / baseDps) * 100 : 0;

    return {
      baseDps,
      simTotalDps,
      simHitDps,
      simDotDps,
      simSpeed: baseSpeed * speedMult,
      newCritMult,
      deltaPct,
    };
  }, [pobSummary, whatIf, activeSims]);

  const patch = (p: Partial<BuildConfig>) => setCfg((prev) => ({ ...prev, ...p }));

  const patchRange = (
    bucket: "base" | "added",
    type: DamageType,
    side: "min" | "max",
    val: number,
  ) => {
    setCfg((prev) => ({
      ...prev,
      [bucket]: {
        ...prev[bucket],
        [type]: { ...prev[bucket][type], [side]: val },
      },
    }));
  };

  const applyEnemyPreset = (preset: BuildConfig["enemyPreset"]) => {
    patch({ enemyPreset: preset, enemyRes: { ...ENEMY_PRESETS[preset] } });
  };

  const addMoreMod = () => {
    const next: MoreMod = {
      id: String(Date.now()),
      name: `Support ${cfg.moreMods.length + 1}`,
      value: 25,
      enabled: true,
    };
    patch({ moreMods: [...cfg.moreMods, next] });
  };

  const updateMoreMod = (id: string, p: Partial<MoreMod>) => {
    patch({
      moreMods: cfg.moreMods.map((m) => (m.id === id ? { ...m, ...p } : m)),
    });
  };

  const removeMoreMod = (id: string) => {
    patch({ moreMods: cfg.moreMods.filter((m) => m.id !== id) });
  };

  const importPob = async (overrideInput?: string) => {
    const raw = (overrideInput ?? pobInput).trim();
    if (!raw) return;
    if (overrideInput) setPobInput(overrideInput);
    setPobLoading(true);
    setPobError(null);
    try {
      const r = await fetch("/api/pob/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: raw }),
      });
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
      const s = d.summary as PobSummary;
      setPobSummary(s);
      setWhatIf(DEFAULT_WHATIF);
      setActiveSims({});
      setMode("pob");

      // Also pre-fill the manual calculator cleanly so switching tabs works seamlessly
      const st = s.stats;
      const speed = st.Speed && st.Speed > 0 ? Number(st.Speed.toFixed(2)) : 1.5;
      const critChance = st.CritChance ? Number(st.CritChance.toFixed(2)) : 5;
      const critMulti = st.CritMultiplier ? Math.round(st.CritMultiplier * 100) : 150;
      const hitChance = st.HitChance ? Math.round(st.HitChance) : 100;
      const avgDmg = st.AverageDamage ?? (st.TotalDPS && speed ? st.TotalDPS / speed : 1000);
      const critProb = Math.min(1, critChance / 100) * (s.mainSkillType === "attack" ? hitChance / 100 : 1);
      const critFactor = 1 + critProb * (Math.max(1, critMulti / 100) - 1);
      const baseHit = Math.max(1, Math.round(avgDmg / critFactor));
      const primaryEl = guessPrimaryElement(s);

      const zero = { min: 0, max: 0 };
      const baseRanges = { phys: { ...zero }, lightning: { ...zero }, cold: { ...zero }, fire: { ...zero }, chaos: { ...zero } };
      baseRanges[primaryEl] = { min: Math.round(baseHit * 0.85), max: Math.round(baseHit * 1.15) };

      setCfg({
        ...BUILD_PRESETS.empty,
        name: `${s.mainSkill} ${s.ascendClassName} (Lv ${s.level})`,
        ascendancy: s.ascendClassName || s.className,
        skill: s.mainSkill,
        skillType: s.mainSkillType,
        damageEffectiveness: 100,
        base: baseRanges,
        added: { phys: { ...zero }, lightning: { ...zero }, cold: { ...zero }, fire: { ...zero }, chaos: { ...zero } },
        baseSpeed: speed,
        incSpeed: 0,
        moreSpeed: 0,
        baseCrit: critChance,
        incCrit: 0,
        critMulti,
        hitChance,
        incDamage: 0,
        moreMods: [{ id: "1", name: "Extra More %", value: 0, enabled: true }],
        enemyPreset: s.enemyBoss,
        enemyRes: { ...ENEMY_PRESETS.normal },
      });
    } catch (e) {
      setPobError(String((e as Error).message ?? e));
    } finally {
      setPobLoading(false);
    }
  };

  const loadGggCharacters = async () => {
    if (!gggAccount.trim()) return;
    setGggBusy(true);
    setGggErr(null);
    try {
      const r = await fetch(`/api/ggg/characters?account=${encodeURIComponent(gggAccount.trim())}`);
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
      setGggChars(d.characters ?? []);
      if (d.characters?.[0]?.name) setGggChar(d.characters[0].name);
    } catch (e) {
      setGggErr(String((e as Error).message ?? e));
    } finally {
      setGggBusy(false);
    }
  };

  const syncGggCharacter = async () => {
    if (!gggAccount.trim() || !gggChar.trim()) return;
    setGggBusy(true);
    setGggErr(null);
    try {
      const r = await fetch(
        `/api/ggg/import?account=${encodeURIComponent(gggAccount.trim())}&character=${encodeURIComponent(gggChar.trim())}`,
      );
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
      const s = d.summary as PobSummary;
      setPobSummary(s);
      setWhatIf(DEFAULT_WHATIF);
      setActiveSims({});
      setMode("pob");
      try {
        localStorage.setItem("poe_ggg_account_v1", JSON.stringify({ account: gggAccount.trim(), character: gggChar.trim() }));
      } catch {}
    } catch (e) {
      setGggErr(String((e as Error).message ?? e));
    } finally {
      setGggBusy(false);
    }
  };

  const baselineDelta =
    baseline !== null && baseline > 0 ? ((res.totalDps - baseline) / baseline) * 100 : null;

  const sensRows = [
    { label: "+10% More Damage", val: res.sensitivity.more10 },
    { label: "+50% Increased Damage", val: res.sensitivity.inc50 },
    { label: "+10% Increased Speed", val: res.sensitivity.speed10 },
    { label: "+50% Crit Multiplier", val: res.sensitivity.critMulti50 },
    { label: "+10% Elem/Chaos Pen", val: res.sensitivity.pen10 },
  ];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="title-serif text-3xl text-gold-bright">{t("calcTitle")}</h1>
          <p className="text-muted mt-1 text-sm max-w-3xl">{t("calcIntro")}</p>
        </div>

        {/* Mode toggle */}
        <div className="flex rounded-md border border-line overflow-hidden text-sm">
          <button
            className={`px-3 py-1.5 transition-colors ${
              mode === "pob" ? "bg-gold text-bg font-semibold" : "bg-panel2 text-muted hover:text-text"
            }`}
            onClick={() => setMode("pob")}
          >
            {t("calcModePob")}
          </button>
          <button
            className={`px-3 py-1.5 transition-colors ${
              mode === "manual" ? "bg-gold text-bg font-semibold" : "bg-panel2 text-muted hover:text-text"
            }`}
            onClick={() => setMode("manual")}
          >
            {t("calcModeManual")}
          </button>
        </div>
      </section>

      {/* Path of Building / pobb.in importer (always accessible at top) */}
      <section className="panel p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs uppercase tracking-wider text-gold font-semibold">
            {t("calcPobTitle")}
          </div>
          <button
            className="text-xs text-gold hover:text-gold-bright underline"
            onClick={() => importPob(EXAMPLE_POBBIN)}
            disabled={pobLoading}
          >
            {t("calcTryExample")}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className="input flex-1 min-w-[260px]"
            placeholder={t("calcPobPlaceholder")}
            value={pobInput}
            onChange={(e) => setPobInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && importPob()}
          />
          <button className="btn" onClick={() => importPob()} disabled={pobLoading || !pobInput.trim()}>
            {pobLoading ? t("calcImporting") : t("calcImport")}
          </button>
        </div>
        {pobError && <div className="text-xs text-down">{pobError}</div>}

        {/* Live GGG Account Import */}
        <div className="pt-2 border-t border-line/60 space-y-2">
          <div className="text-xs uppercase tracking-wider text-muted font-semibold">
            Importar personaje en vivo desde Cuenta PoE (perfil público)
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="input w-64"
              placeholder="Account Name (ej. Nombre#1234)"
              value={gggAccount}
              onChange={(e) => setGggAccount(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadGggCharacters()}
            />
            <button className="btn" onClick={loadGggCharacters} disabled={gggBusy || !gggAccount.trim()}>
              {gggBusy ? "…" : "Buscar personajes"}
            </button>
            {gggChars.length > 0 && (
              <>
                <select
                  className="input"
                  value={gggChar}
                  onChange={(e) => setGggChar(e.target.value)}
                >
                  {gggChars.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} — Lv {c.level} {c.class} ({c.league})
                    </option>
                  ))}
                </select>
                <button
                  className="btn !border-gold !text-gold-bright"
                  onClick={syncGggCharacter}
                  disabled={gggBusy || !gggChar}
                >
                  {gggBusy ? "…" : "↻ Sincronizar en vivo"}
                </button>
              </>
            )}
          </div>
          {gggErr && <div className="text-xs text-down">{gggErr}</div>}
        </div>
      </section>

      {/* ==================== POB WHAT-IF MODE ==================== */}
      {mode === "pob" && !pobSummary && (
        <section className="panel p-8 text-center space-y-3">
          <p className="text-muted text-sm max-w-xl mx-auto">{t("calcPobNoBuild")}</p>
          <button className="btn" onClick={() => importPob(EXAMPLE_POBBIN)} disabled={pobLoading}>
            {t("calcTryExample")} ({EXAMPLE_POBBIN})
          </button>
        </section>
      )}

      {mode === "pob" && pobSummary && pobSim && (
        <div className="grid lg:grid-cols-5 gap-6 items-start">
          {/* LEFT: Imported build overview + What-if controls */}
          <div className="lg:col-span-3 space-y-5">
            {/* Build Header + Main 6-link */}
            <section className="panel p-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="title-serif text-2xl text-gold-bright">
                    {pobSummary.mainSkill}
                  </h2>
                  <div className="text-sm text-muted">
                    {pobSummary.ascendClassName} ({pobSummary.className}) · Lv {pobSummary.level}
                    {pobSummary.weaponName && (
                      <>
                        {" · "}
                        <span className="text-unique">{pobSummary.weaponName}</span>
                      </>
                    )}
                  </div>
                </div>
                <span className="text-xs px-2 py-1 rounded bg-panel2 border border-line text-muted uppercase">
                  {pobSummary.mainSkillType}
                </span>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs uppercase tracking-wider text-muted">{t("calcMainLinks")}</div>
                  {pobSummary.skillGroups.length > 1 && (
                    <select
                      className="input text-xs py-1"
                      value={pobSummary.skillGroups.find((sg) => sg.isMain)?.index ?? ""}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        const chosen = pobSummary.skillGroups.find((sg) => sg.index === idx);
                        if (!chosen) return;
                        const active = chosen.gems.filter((g) => g.enabled && !g.isSupport);
                        const nextSkill =
                          active[chosen.mainActiveIndex - 1]?.name ||
                          active[0]?.name ||
                          chosen.label ||
                          chosen.gems[0]?.name ||
                          pobSummary.mainSkill;
                        setPobSummary({
                          ...pobSummary,
                          mainSkill: nextSkill,
                          gems: chosen.gems,
                          skillGroups: pobSummary.skillGroups.map((sg) => ({
                            ...sg,
                            isMain: sg.index === idx,
                          })),
                        });
                      }}
                    >
                      {pobSummary.skillGroups.map((sg) => {
                        const act = sg.gems.find((g) => g.enabled && !g.isSupport)?.name ?? sg.gems[0]?.name ?? `Group ${sg.index}`;
                        return (
                          <option key={sg.index} value={sg.index}>
                            {act} ({sg.slot || `#${sg.index}`} · {sg.gems.length}L)
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pobSummary.gems.map((g, i) => (
                    <span
                      key={`${g.name}-${i}`}
                      className={`px-2.5 py-1 rounded text-xs border ${
                        !g.enabled
                          ? "opacity-40 line-through border-line bg-panel2 text-muted"
                          : !g.isSupport
                            ? "border-gold bg-gold/15 text-gold-bright font-semibold"
                            : "border-gem/50 bg-gem/10 text-gem"
                      }`}
                    >
                      {g.name}{" "}
                      <span className="opacity-75">
                        {g.level}/{g.quality}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {pobSummary.skillGroups.length > 1 && (
                <div className="pt-1">
                  <button
                    className="text-xs text-muted hover:text-gold"
                    onClick={() => setShowOtherGroups((v) => !v)}
                  >
                    {showOtherGroups ? "▾" : "▸"} {t("calcOtherSkills")} ({pobSummary.skillGroups.length - 1})
                  </button>
                  {showOtherGroups && (
                    <div className="mt-2 space-y-2 text-xs">
                      {pobSummary.skillGroups
                        .filter((sg) => !sg.isMain)
                        .map((sg) => (
                          <div key={sg.index} className="bg-panel2 rounded p-2 border border-line/60">
                            <div className="text-muted mb-1">
                              {sg.slot || `Group ${sg.index}`}
                              {sg.label ? ` — ${sg.label}` : ""}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {sg.gems.map((g, gi) => (
                                <span
                                  key={`${g.name}-${gi}`}
                                  className={`px-1.5 py-0.5 rounded bg-panel border border-line/50 ${
                                    !g.enabled ? "opacity-40 line-through" : g.isSupport ? "text-gem" : "text-text"
                                  }`}
                                >
                                  {g.name} ({g.level}/{g.quality})
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Interactive Upgrade Advisor */}
            <BuildAdvisor pob={pobSummary} activeSims={activeSims} onToggleSim={toggleSim} />

            {/* What-If Simulator */}
            <section className="panel p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="title-serif text-lg text-gold">{t("calcWhatIfTitle")}</h2>
                  <p className="text-xs text-muted mt-0.5">{t("calcWhatIfNote")}</p>
                </div>
                <button
                  className="btn text-xs"
                  onClick={() => {
                    setWhatIf(DEFAULT_WHATIF);
                    setActiveSims({});
                  }}
                >
                  {t("calcReset")}
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-muted">+% More Damage (soporte / buff / arma)</span>
                  <NumInput
                    value={whatIf.extraMore}
                    onChange={(v) => setWhatIf((w) => ({ ...w, extraMore: v }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">+% More Attack / Cast Speed</span>
                  <NumInput
                    value={whatIf.extraSpeed}
                    onChange={(v) => setWhatIf((w) => ({ ...w, extraSpeed: v }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">+% Crit Multiplier</span>
                  <NumInput
                    value={whatIf.extraCritMulti}
                    onChange={(v) => setWhatIf((w) => ({ ...w, extraCritMulti: v }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">-Res / Penetración extra (%)</span>
                  <NumInput
                    value={whatIf.extraPen}
                    onChange={(v) => setWhatIf((w) => ({ ...w, extraPen: v }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">+% Daño recibido extra (Shock / Wither)</span>
                  <NumInput
                    value={whatIf.extraTaken}
                    onChange={(v) => setWhatIf((w) => ({ ...w, extraTaken: v }))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">{t("calcHitMult")}</span>
                  <NumInput
                    min={0.1}
                    step={0.5}
                    value={whatIf.hitCount}
                    onChange={(v) => setWhatIf((w) => ({ ...w, hitCount: v }))}
                  />
                </label>
              </div>
            </section>

            {/* PoB Defence summary */}
            <section className="panel p-4 space-y-3">
              <h2 className="title-serif text-lg text-gold">{t("calcDefence")}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-muted">Life</div>
                  <div className="text-base text-text tabular-nums">
                    {Math.round(pobSummary.stats.Life ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-muted">Energy Shield</div>
                  <div className="text-base text-text tabular-nums">
                    {Math.round(pobSummary.stats.EnergyShield ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-muted">Total EHP</div>
                  <div className="text-base text-gold tabular-nums">
                    {formatDps(pobSummary.stats.TotalEHP ?? 0)}
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-muted">Spell Suppress</div>
                  <div className="text-base text-text tabular-nums">
                    {Math.round(pobSummary.stats.SpellSuppressionChance ?? 0)}%
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-muted">Armour / Evasion</div>
                  <div className="text-sm text-text tabular-nums">
                    {formatDps(pobSummary.stats.Armour ?? 0)} / {formatDps(pobSummary.stats.Evasion ?? 0)}
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5 col-span-3">
                  <div className="text-muted">Resistances (Fire / Cold / Light / Chaos)</div>
                  <div className="text-sm tabular-nums flex gap-3 mt-0.5">
                    <span style={{ color: DAMAGE_COLORS.fire }}>{Math.round(pobSummary.stats.FireResist ?? 0)}%</span>
                    <span style={{ color: DAMAGE_COLORS.cold }}>{Math.round(pobSummary.stats.ColdResist ?? 0)}%</span>
                    <span style={{ color: DAMAGE_COLORS.lightning }}>{Math.round(pobSummary.stats.LightningResist ?? 0)}%</span>
                    <span style={{ color: DAMAGE_COLORS.chaos }}>{Math.round(pobSummary.stats.ChaosResist ?? 0)}%</span>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT: Live Simulated DPS from PoB */}
          <div className="lg:col-span-2 space-y-4 lg:sticky lg:top-20">
            <section className="panel p-5 space-y-4 border-gold/40">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted">{t("calcSimulatedDps")}</div>
                <div className="title-serif text-4xl sm:text-5xl text-gold-bright tabular-nums mt-1">
                  {formatDps(pobSim.simTotalDps)}
                </div>
                <div className="flex items-center gap-2 text-xs mt-1">
                  <span className="text-muted tabular-nums">
                    {t("calcPobBaseDps")}: {formatDps(pobSim.baseDps)}
                  </span>
                  {Math.abs(pobSim.deltaPct) > 0.05 && (
                    <span className={`font-semibold tabular-nums ${pobSim.deltaPct > 0 ? "text-up" : "text-down"}`}>
                      ({pobSim.deltaPct > 0 ? "+" : ""}
                      {pobSim.deltaPct.toFixed(1)}%)
                    </span>
                  )}
                </div>
                {Object.keys(activeSims).length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-2">
                    {Object.entries(activeSims).map(([id, sim]) => (
                      <button
                        key={id}
                        onClick={() => toggleSim(id, sim)}
                        className="text-[11px] px-2 py-0.5 rounded bg-up/15 border border-up/40 text-up hover:opacity-80"
                        title="Remove"
                      >
                        ⚡ {sim.label} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-sm pt-2 border-t border-line">
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-xs text-muted">Hit DPS</div>
                  <div className="text-lg text-text tabular-nums">{formatDps(pobSim.simHitDps)}</div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-xs text-muted">DoT DPS</div>
                  <div className="text-lg text-text tabular-nums">{formatDps(pobSim.simDotDps)}</div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-xs text-muted">
                    {pobSummary.mainSkillType === "spell" ? t("calcCastStat") : t("calcSpeedStat")}
                  </div>
                  <div className="text-lg text-text tabular-nums">{pobSim.simSpeed.toFixed(2)}</div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-xs text-muted">{t("calcEffCrit")}</div>
                  <div className="text-lg text-text tabular-nums">
                    {(pobSummary.stats.CritChance ?? 0).toFixed(1)}%{" "}
                    <span className="text-xs text-muted">×{pobSim.newCritMult.toFixed(2)}</span>
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-xs text-muted">{t("calcAvgHit")}</div>
                  <div className="text-lg text-text tabular-nums">
                    {formatDps(
                      pobSummary.stats.AverageDamage ??
                        (pobSummary.stats.TotalDPS && pobSummary.stats.Speed
                          ? pobSummary.stats.TotalDPS / pobSummary.stats.Speed
                          : 0),
                    )}
                  </div>
                </div>
                <div className="bg-panel2 rounded p-2.5">
                  <div className="text-xs text-muted">{t("calcHitChance")}</div>
                  <div className="text-lg text-text tabular-nums">
                    {Math.round(pobSummary.stats.HitChance ?? 100)}%
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== MANUAL CALCULATOR MODE ==================== */}
      {mode === "manual" && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">{t("calcPreset")}:</span>
            <select
              className="input"
              defaultValue="la_deadeye"
              onChange={(e) => {
                const p = BUILD_PRESETS[e.target.value];
                if (p) setCfg(p);
              }}
            >
              <option value="la_deadeye">Lightning Arrow Deadeye</option>
              <option value="boneshatter_jugg">Boneshatter Juggernaut</option>
              <option value="arc_hiero">Archmage Arc Hierophant</option>
              <option value="empty">Custom / Empty</option>
            </select>
            <button
              className="btn"
              onClick={() => {
                setCfg(BUILD_PRESETS.empty);
                setBaseline(null);
              }}
            >
              {t("calcReset")}
            </button>
          </div>

          <div className="grid lg:grid-cols-5 gap-6 items-start">
            {/* LEFT COLUMN: BUILD INPUTS */}
            <div className="lg:col-span-3 space-y-5">
              {/* Identity */}
              <section className="panel p-4 space-y-3">
                <h2 className="title-serif text-lg text-gold">{t("calcIdentity")}</h2>
                <div className="grid sm:grid-cols-2 gap-3 text-sm">
                  <label className="space-y-1">
                    <span className="text-xs text-muted">{t("calcBuildName")}</span>
                    <input
                      className="input w-full"
                      value={cfg.name}
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-muted">{t("calcSkill")}</span>
                    <input
                      className="input w-full"
                      value={cfg.skill}
                      onChange={(e) => patch({ skill: e.target.value })}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-muted">{t("calcSkillType")}</span>
                    <select
                      className="input w-full"
                      value={cfg.skillType}
                      onChange={(e) =>
                        patch({ skillType: e.target.value as "attack" | "spell" })
                      }
                    >
                      <option value="attack">{t("calcAttack")}</option>
                      <option value="spell">{t("calcSpell")}</option>
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-xs text-muted">{t("calcDmgEff")}</span>
                      <NumInput
                        value={cfg.damageEffectiveness}
                        min={0}
                        onChange={(v) => patch({ damageEffectiveness: v })}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-xs text-muted">{t("calcHitMult")}</span>
                      <NumInput
                        value={cfg.hitMultiplier}
                        min={0.1}
                        step={0.5}
                        onChange={(v) => patch({ hitMultiplier: v })}
                      />
                    </label>
                  </div>
                </div>
              </section>

              {/* Base & Added Damage */}
              <section className="panel p-4 space-y-3 overflow-x-auto">
                <h2 className="title-serif text-lg text-gold">{t("calcBaseAdded")}</h2>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t("calcSkillType")}</th>
                      <th>{t("calcBaseCol")}</th>
                      <th>{t("calcAddedCol")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DAMAGE_TYPES.map((dt) => (
                      <tr key={dt}>
                        <td>
                          <span className="flex items-center gap-2 font-medium">
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-sm"
                              style={{ background: DAMAGE_COLORS[dt] }}
                            />
                            {t(`dmg_${dt}` as DictKey)}
                          </span>
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <NumInput
                              className="w-24"
                              min={0}
                              value={cfg.base[dt].min}
                              onChange={(v) => patchRange("base", dt, "min", v)}
                            />
                            <span className="text-muted">–</span>
                            <NumInput
                              className="w-24"
                              min={0}
                              value={cfg.base[dt].max}
                              onChange={(v) => patchRange("base", dt, "max", v)}
                            />
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <NumInput
                              className="w-24"
                              min={0}
                              value={cfg.added[dt].min}
                              onChange={(v) => patchRange("added", dt, "min", v)}
                            />
                            <span className="text-muted">–</span>
                            <NumInput
                              className="w-24"
                              min={0}
                              value={cfg.added[dt].max}
                              onChange={(v) => patchRange("added", dt, "max", v)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {/* Conversions & Extra */}
              <section className="panel p-4 space-y-3">
                <h2 className="title-serif text-lg text-gold">{t("calcConvTitle")}</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcConv")} {t("dmg_lightning")}</span>
                    <NumInput min={0} max={100} value={cfg.convPhysToLightning} onChange={(v) => patch({ convPhysToLightning: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcConv")} {t("dmg_cold")}</span>
                    <NumInput min={0} max={100} value={cfg.convPhysToCold} onChange={(v) => patch({ convPhysToCold: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcConv")} {t("dmg_fire")}</span>
                    <NumInput min={0} max={100} value={cfg.convPhysToFire} onChange={(v) => patch({ convPhysToFire: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcConv")} {t("dmg_chaos")}</span>
                    <NumInput min={0} max={100} value={cfg.convPhysToChaos} onChange={(v) => patch({ convPhysToChaos: v })} />
                  </label>

                  <label className="space-y-1">
                    <span className="text-muted">{t("calcExtra")} {t("dmg_lightning")}</span>
                    <NumInput min={0} value={cfg.extraPhysAsLightning} onChange={(v) => patch({ extraPhysAsLightning: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcExtra")} {t("dmg_cold")}</span>
                    <NumInput min={0} value={cfg.extraPhysAsCold} onChange={(v) => patch({ extraPhysAsCold: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcExtra")} {t("dmg_fire")}</span>
                    <NumInput min={0} value={cfg.extraPhysAsFire} onChange={(v) => patch({ extraPhysAsFire: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcExtra")} {t("dmg_chaos")}</span>
                    <NumInput min={0} value={cfg.extraPhysAsChaos} onChange={(v) => patch({ extraPhysAsChaos: v })} />
                  </label>
                </div>
              </section>

              {/* Speed & Crit */}
              <section className="panel p-4 space-y-3">
                <h2 className="title-serif text-lg text-gold">{t("calcSpeedCrit")}</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcBaseSpeed")}</span>
                    <NumInput step={0.05} min={0.1} value={cfg.baseSpeed} onChange={(v) => patch({ baseSpeed: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcIncSpeed")}</span>
                    <NumInput value={cfg.incSpeed} onChange={(v) => patch({ incSpeed: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcMoreSpeed")}</span>
                    <NumInput value={cfg.moreSpeed} onChange={(v) => patch({ moreSpeed: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcHitChance")}</span>
                    <NumInput
                      min={5}
                      max={100}
                      value={cfg.skillType === "spell" ? 100 : cfg.hitChance}
                      onChange={(v) => patch({ hitChance: v })}
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-muted">{t("calcBaseCrit")}</span>
                    <NumInput step={0.1} min={0} max={100} value={cfg.baseCrit} onChange={(v) => patch({ baseCrit: v })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted">{t("calcIncCrit")}</span>
                    <NumInput value={cfg.incCrit} onChange={(v) => patch({ incCrit: v })} />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-muted">{t("calcCritMulti")}</span>
                    <NumInput min={100} value={cfg.critMulti} onChange={(v) => patch({ critMulti: v })} />
                  </label>
                </div>
              </section>

              {/* Scaling: Increased & More multipliers */}
              <section className="panel p-4 space-y-3">
                <h2 className="title-serif text-lg text-gold">{t("calcScaling")}</h2>
                <label className="block space-y-1 text-xs max-w-xs">
                  <span className="text-muted">{t("calcIncDamage")}</span>
                  <NumInput value={cfg.incDamage} onChange={(v) => patch({ incDamage: v })} />
                </label>

                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted">{t("calcMoreMods")}</span>
                    <button className="btn text-xs" onClick={addMoreMod}>
                      {t("calcAddMore")}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {cfg.moreMods.map((m) => (
                      <div key={m.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={(e) => updateMoreMod(m.id, { enabled: e.target.checked })}
                        />
                        <input
                          className={`input flex-1 ${!m.enabled ? "opacity-50" : ""}`}
                          value={m.name}
                          onChange={(e) => updateMoreMod(m.id, { name: e.target.value })}
                        />
                        <div className="flex items-center gap-1">
                          <NumInput
                            className="w-20"
                            value={m.value}
                            onChange={(v) => updateMoreMod(m.id, { value: v })}
                          />
                          <span className="text-xs text-muted">%</span>
                        </div>
                        <button
                          className="btn text-xs text-muted hover:text-down"
                          onClick={() => removeMoreMod(m.id)}
                          aria-label={t("remove")}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* Enemy & Debuffs */}
              <section className="panel p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="title-serif text-lg text-gold">{t("calcEnemyTitle")}</h2>
                  <div className="flex gap-1">
                    {(
                      [
                        ["normal", "calcEnemyNormal"],
                        ["boss", "calcEnemyBoss"],
                        ["pinnacle", "calcEnemyPinnacle"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        className={`btn text-xs ${cfg.enemyPreset === k ? "!border-gold !text-gold-bright" : ""}`}
                        onClick={() => applyEnemyPreset(k)}
                      >
                        {t(lbl)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t("calcSkillType")}</th>
                        <th className="num">{t("calcEnemyRes")}</th>
                        <th className="num">{t("calcResRed")}</th>
                        <th className="num">{t("calcPen")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {DAMAGE_TYPES.map((dt) => (
                        <tr key={dt}>
                          <td>
                            <span className="flex items-center gap-2">
                              <span
                                className="inline-block w-2.5 h-2.5 rounded-sm"
                                style={{ background: DAMAGE_COLORS[dt] }}
                              />
                              {t(`dmg_${dt}` as DictKey)}
                            </span>
                          </td>
                          <td className="num">
                            <NumInput
                              className="w-20"
                              value={cfg.enemyRes[dt]}
                              onChange={(v) =>
                                patch({ enemyRes: { ...cfg.enemyRes, [dt]: v } })
                              }
                            />
                          </td>
                          <td className="num">
                            {dt === "phys" ? (
                              <span className="text-muted text-xs">—</span>
                            ) : (
                              <NumInput
                                className="w-20"
                                min={0}
                                value={cfg.resReduction[dt]}
                                onChange={(v) =>
                                  patch({ resReduction: { ...cfg.resReduction, [dt]: v } })
                                }
                              />
                            )}
                          </td>
                          <td className="num">
                            {dt === "phys" ? (
                              <span className="text-muted text-xs">—</span>
                            ) : (
                              <NumInput
                                className="w-20"
                                min={0}
                                value={cfg.penetration[dt]}
                                onChange={(v) =>
                                  patch({ penetration: { ...cfg.penetration, [dt]: v } })
                                }
                              />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <label className="block space-y-1 text-xs max-w-sm pt-1">
                  <span className="text-muted">{t("calcIncTaken")}</span>
                  <NumInput value={cfg.incTaken} onChange={(v) => patch({ incTaken: v })} />
                </label>
              </section>
            </div>

            {/* RIGHT COLUMN: LIVE RESULTS */}
            <div className="lg:col-span-2 space-y-4 lg:sticky lg:top-20">
              {/* Hero DPS card */}
              <section className="panel p-5 space-y-4 border-gold/40">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-muted">{t("calcTotalDps")}</div>
                    <div className="title-serif text-4xl sm:text-5xl text-gold-bright tabular-nums mt-1">
                      {formatDps(res.totalDps)}
                    </div>
                    <div className="text-xs text-muted tabular-nums mt-0.5">
                      {Math.round(res.totalDps).toLocaleString()} DPS · {cfg.skill}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {baselineDelta !== null && (
                      <span
                        className={`text-sm font-semibold tabular-nums ${
                          baselineDelta > 0.05
                            ? "text-up"
                            : baselineDelta < -0.05
                              ? "text-down"
                              : "text-muted"
                        }`}
                      >
                        {baselineDelta > 0 ? "+" : ""}
                        {baselineDelta.toFixed(1)}% {t("calcVsBaseline")}
                      </span>
                    )}
                    <div className="flex gap-1">
                      <button
                        className="btn text-xs"
                        onClick={() => setBaseline(res.totalDps)}
                      >
                        {t("calcSaveBaseline")}
                      </button>
                      {baseline !== null && (
                        <button
                          className="btn text-xs text-muted"
                          onClick={() => setBaseline(null)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-sm pt-2 border-t border-line">
                  <div className="bg-panel2 rounded p-2.5">
                    <div className="text-xs text-muted">{t("calcAvgHit")}</div>
                    <div className="text-lg text-text tabular-nums">{formatDps(res.avgHit)}</div>
                  </div>
                  <div className="bg-panel2 rounded p-2.5">
                    <div className="text-xs text-muted">{t("calcCritHit")}</div>
                    <div className="text-lg text-text tabular-nums">{formatDps(res.critAvgHit)}</div>
                  </div>
                  <div className="bg-panel2 rounded p-2.5">
                    <div className="text-xs text-muted">
                      {cfg.skillType === "spell" ? t("calcCastStat") : t("calcSpeedStat")}
                    </div>
                    <div className="text-lg text-text tabular-nums">{res.actionsPerSec.toFixed(2)}</div>
                  </div>
                  <div className="bg-panel2 rounded p-2.5">
                    <div className="text-xs text-muted">{t("calcEffCrit")}</div>
                    <div className="text-lg text-text tabular-nums">
                      {res.effCritChance.toFixed(1)}%{" "}
                      <span className="text-xs text-muted">×{(cfg.critMulti / 100).toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="bg-panel2 rounded p-2.5 col-span-2 flex items-center justify-between">
                    <span className="text-xs text-muted">{t("calcMoreTotal")}</span>
                    <span className="text-base text-gold tabular-nums">
                      ×{res.totalMoreMult.toFixed(2)} ({((res.totalMoreMult - 1) * 100).toFixed(0)}%)
                    </span>
                  </div>
                </div>
              </section>

              {/* Breakdown by element */}
              <section className="panel p-4 space-y-3">
                <h2 className="title-serif text-lg text-gold">{t("calcBreakdown")}</h2>
                <div className="flex h-5 w-full overflow-hidden rounded bg-panel2">
                  {res.breakdown
                    .filter((b) => b.share > 0.1)
                    .map((b) => (
                      <div
                        key={b.type}
                        style={{ width: `${b.share}%`, background: DAMAGE_COLORS[b.type] }}
                        title={`${t(`dmg_${b.type}` as DictKey)}: ${b.share.toFixed(1)}%`}
                        className="h-full"
                      />
                    ))}
                </div>
                <table className="tbl text-xs">
                  <thead>
                    <tr>
                      <th>{t("calcSkillType")}</th>
                      <th className="num">{t("calcEffRes")}</th>
                      <th className="num">DPS</th>
                      <th className="num">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.breakdown
                      .filter((b) => b.dps > 0)
                      .sort((a, b) => b.dps - a.dps)
                      .map((b) => (
                        <tr key={b.type}>
                          <td>
                            <span className="flex items-center gap-2">
                              <span
                                className="inline-block w-2 h-2 rounded-full"
                                style={{ background: DAMAGE_COLORS[b.type] }}
                              />
                              {t(`dmg_${b.type}` as DictKey)}
                            </span>
                          </td>
                          <td className="num text-muted">{b.effRes.toFixed(0)}%</td>
                          <td className="num">{formatDps(b.dps)}</td>
                          <td className="num text-gold">{b.share.toFixed(1)}%</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </section>

              {/* Sensitivity */}
              <section className="panel p-4 space-y-2.5">
                <h2 className="title-serif text-lg text-gold">{t("calcSensitivity")}</h2>
                <div className="space-y-2 text-xs">
                  {sensRows.map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted">{row.label}</span>
                        <span className={row.val > 0 ? "text-up tabular-nums" : "text-muted tabular-nums"}>
                          +{row.val.toFixed(1)}% DPS
                        </span>
                      </div>
                      <div className="h-1.5 bg-panel2 rounded overflow-hidden">
                        <div
                          className="h-full bg-gold rounded"
                          style={{ width: `${Math.min(100, Math.max(0, row.val * 4))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
