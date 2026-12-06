export type DamageType = "phys" | "lightning" | "cold" | "fire" | "chaos";

export const DAMAGE_TYPES: DamageType[] = ["phys", "lightning", "cold", "fire", "chaos"];

export const DAMAGE_COLORS: Record<DamageType, string> = {
  phys: "#d5cfc2",
  lightning: "#63b3ed",
  cold: "#76e4f7",
  fire: "#f56565",
  chaos: "#c084fc",
};

export type Range = { min: number; max: number };

export type MoreMod = {
  id: string;
  name: string;
  value: number; // percentage, e.g. 39 for "39% more damage"
  enabled: boolean;
};

export type BuildConfig = {
  name: string;
  ascendancy: string;
  skill: string;
  skillType: "attack" | "spell";
  damageEffectiveness: number; // % e.g. 100, 150, 220
  base: Record<DamageType, Range>;
  added: Record<DamageType, Range>;
  // Conversions (% of phys converted to elem/chaos, normalized if > 100%)
  convPhysToLightning: number;
  convPhysToCold: number;
  convPhysToFire: number;
  convPhysToChaos: number;
  // Gain % of physical as extra
  extraPhysAsLightning: number;
  extraPhysAsCold: number;
  extraPhysAsFire: number;
  extraPhysAsChaos: number;
  // Speed
  baseSpeed: number; // attacks or casts per second
  incSpeed: number; // % increased
  moreSpeed: number; // % more
  // Crit & hit
  baseCrit: number; // %
  incCrit: number; // % increased
  critMulti: number; // total % (default base 150%)
  hitChance: number; // % (spells always 100%)
  // Generic & specific scaling
  incDamage: number; // % increased total
  moreMods: MoreMod[];
  // Enemy & debuffs
  enemyPreset: "normal" | "boss" | "pinnacle";
  enemyRes: Record<DamageType, number>; // phys = phys DR %, others = res %
  penetration: Record<"lightning" | "cold" | "fire" | "chaos", number>;
  resReduction: Record<"lightning" | "cold" | "fire" | "chaos", number>; // curses + exposure (positive number reduces res)
  incTaken: number; // % increased damage taken (shock, intimidate, wither, etc.)
  // Extra hit multipliers (e.g. projectiles hitting, overlap, shotgun, totems)
  hitMultiplier: number; // e.g. 1, or 3 totems
};

export type TypeBreakdown = {
  type: DamageType;
  min: number;
  max: number;
  avgHit: number;
  effRes: number;
  mitigationMult: number;
  dps: number;
  share: number;
};

export type DamageResult = {
  totalDps: number;
  avgHit: number;
  nonCritAvgHit: number;
  critAvgHit: number;
  actionsPerSec: number;
  effCritChance: number; // 0..100
  effHitChance: number; // 0..100
  critFactor: number;
  totalMoreMult: number;
  breakdown: TypeBreakdown[];
  sensitivity: {
    more10: number;
    inc50: number;
    speed10: number;
    critMulti50: number;
    pen10: number;
  };
};

export const ENEMY_PRESETS: Record<
  BuildConfig["enemyPreset"],
  Record<DamageType, number>
> = {
  normal: { phys: 0, lightning: 0, cold: 0, fire: 0, chaos: 0 },
  boss: { phys: 15, lightning: 30, cold: 30, fire: 30, chaos: 20 },
  pinnacle: { phys: 30, lightning: 50, cold: 50, fire: 50, chaos: 30 },
};

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : 0));
}

function pos(v: number) {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

export function calculateDamage(cfg: BuildConfig): DamageResult {
  const eff = pos(cfg.damageEffectiveness) / 100;

  // 1. Base + flat added * damage effectiveness
  const raw: Record<DamageType, Range> = {
    phys: {
      min: pos(cfg.base.phys.min) + pos(cfg.added.phys.min) * eff,
      max: pos(cfg.base.phys.max) + pos(cfg.added.phys.max) * eff,
    },
    lightning: {
      min: pos(cfg.base.lightning.min) + pos(cfg.added.lightning.min) * eff,
      max: pos(cfg.base.lightning.max) + pos(cfg.added.lightning.max) * eff,
    },
    cold: {
      min: pos(cfg.base.cold.min) + pos(cfg.added.cold.min) * eff,
      max: pos(cfg.base.cold.max) + pos(cfg.added.cold.max) * eff,
    },
    fire: {
      min: pos(cfg.base.fire.min) + pos(cfg.added.fire.min) * eff,
      max: pos(cfg.base.fire.max) + pos(cfg.added.fire.max) * eff,
    },
    chaos: {
      min: pos(cfg.base.chaos.min) + pos(cfg.added.chaos.min) * eff,
      max: pos(cfg.base.chaos.max) + pos(cfg.added.chaos.max) * eff,
    },
  };

  // 2. Physical conversions (normalized if sum > 100%)
  const cL = pos(cfg.convPhysToLightning);
  const cC = pos(cfg.convPhysToCold);
  const cF = pos(cfg.convPhysToFire);
  const cCh = pos(cfg.convPhysToChaos);
  const convSum = cL + cC + cF + cCh;
  const scale = convSum > 100 ? 100 / convSum : 1;
  const fL = (cL * scale) / 100;
  const fC = (cC * scale) / 100;
  const fF = (cF * scale) / 100;
  const fCh = (cCh * scale) / 100;
  const fRemain = Math.max(0, 1 - (fL + fC + fF + fCh));

  const postConv: Record<DamageType, Range> = {
    phys: { min: raw.phys.min * fRemain, max: raw.phys.max * fRemain },
    lightning: {
      min: raw.lightning.min + raw.phys.min * (fL + pos(cfg.extraPhysAsLightning) / 100),
      max: raw.lightning.max + raw.phys.max * (fL + pos(cfg.extraPhysAsLightning) / 100),
    },
    cold: {
      min: raw.cold.min + raw.phys.min * (fC + pos(cfg.extraPhysAsCold) / 100),
      max: raw.cold.max + raw.phys.max * (fC + pos(cfg.extraPhysAsCold) / 100),
    },
    fire: {
      min: raw.fire.min + raw.phys.min * (fF + pos(cfg.extraPhysAsFire) / 100),
      max: raw.fire.max + raw.phys.max * (fF + pos(cfg.extraPhysAsFire) / 100),
    },
    chaos: {
      min: raw.chaos.min + raw.phys.min * (fCh + pos(cfg.extraPhysAsChaos) / 100),
      max: raw.chaos.max + raw.phys.max * (fCh + pos(cfg.extraPhysAsChaos) / 100),
    },
  };

  // 3. Increased & More multipliers
  const incMult = Math.max(0, 1 + (Number.isFinite(cfg.incDamage) ? cfg.incDamage : 0) / 100);
  let totalMoreMult = 1;
  for (const m of cfg.moreMods) {
    if (!m.enabled) continue;
    totalMoreMult *= Math.max(0, 1 + (Number.isFinite(m.value) ? m.value : 0) / 100);
  }
  const takenMult = Math.max(0, 1 + (Number.isFinite(cfg.incTaken) ? cfg.incTaken : 0) / 100);

  // 4. Speed, Hit Chance, Crit
  const actionsPerSec =
    pos(cfg.baseSpeed) *
    Math.max(0.05, 1 + (Number.isFinite(cfg.incSpeed) ? cfg.incSpeed : 0) / 100) *
    Math.max(0.05, 1 + (Number.isFinite(cfg.moreSpeed) ? cfg.moreSpeed : 0) / 100);

  const effHitChance = cfg.skillType === "spell" ? 100 : clamp(cfg.hitChance, 5, 100);
  const hitProb = effHitChance / 100;

  const rawCrit = clamp(pos(cfg.baseCrit) * Math.max(0, 1 + (Number.isFinite(cfg.incCrit) ? cfg.incCrit : 0) / 100), 0, 100);
  // In PoE, attacks roll accuracy a second time to confirm crits.
  const effCritChance = cfg.skillType === "attack" ? rawCrit * hitProb : rawCrit;
  const critProb = effCritChance / 100;
  const critMultRatio = Math.max(1, pos(cfg.critMulti) / 100);
  const critFactor = 1 + critProb * (critMultRatio - 1);

  const countMult = Math.max(0.1, pos(cfg.hitMultiplier) || 1);

  // 5. Per-element mitigation & DPS
  let nonCritAvgHit = 0;
  const breakdown: TypeBreakdown[] = DAMAGE_TYPES.map((t) => {
    const baseMin = postConv[t].min * incMult * totalMoreMult * takenMult;
    const baseMax = postConv[t].max * incMult * totalMoreMult * takenMult;

    let effRes: number;
    let mitigationMult: number;
    if (t === "phys") {
      effRes = clamp(cfg.enemyRes.phys, 0, 90);
      mitigationMult = 1 - effRes / 100;
    } else {
      const reduced = Math.min(75, cfg.enemyRes[t] - pos(cfg.resReduction[t]));
      effRes = clamp(reduced - pos(cfg.penetration[t]), -200, 75);
      mitigationMult = 1 - effRes / 100;
    }

    const min = baseMin * mitigationMult;
    const max = baseMax * mitigationMult;
    const nonCritAvg = (min + max) / 2;
    nonCritAvgHit += nonCritAvg;
    const avgHit = nonCritAvg * critFactor;
    const dps = avgHit * actionsPerSec * hitProb * countMult;

    return { type: t, min, max, avgHit, effRes, mitigationMult, dps, share: 0 };
  });

  const totalDps = breakdown.reduce((s, b) => s + b.dps, 0);
  for (const b of breakdown) {
    b.share = totalDps > 0 ? (b.dps / totalDps) * 100 : 0;
  }

  const avgHit = nonCritAvgHit * critFactor;
  const critAvgHit = nonCritAvgHit * critMultRatio;

  return {
    totalDps,
    avgHit,
    nonCritAvgHit,
    critAvgHit,
    actionsPerSec,
    effCritChance,
    effHitChance,
    critFactor,
    totalMoreMult,
    breakdown,
    sensitivity: {
      more10: 0,
      inc50: 0,
      speed10: 0,
      critMulti50: 0,
      pen10: 0,
    },
  };
}

export function calculateWithSensitivity(cfg: BuildConfig): DamageResult {
  const base = calculateDamage(cfg);
  if (base.totalDps <= 0) return base;
  const pct = (next: number) => ((next - base.totalDps) / base.totalDps) * 100;

  const more10 = pct(
    calculateDamage({
      ...cfg,
      moreMods: [...cfg.moreMods, { id: "__s", name: "+10%", value: 10, enabled: true }],
    }).totalDps,
  );
  const inc50 = pct(calculateDamage({ ...cfg, incDamage: cfg.incDamage + 50 }).totalDps);
  const speed10 = pct(calculateDamage({ ...cfg, incSpeed: cfg.incSpeed + 10 }).totalDps);
  const critMulti50 = pct(calculateDamage({ ...cfg, critMulti: cfg.critMulti + 50 }).totalDps);
  const pen10 = pct(
    calculateDamage({
      ...cfg,
      penetration: {
        lightning: cfg.penetration.lightning + 10,
        cold: cfg.penetration.cold + 10,
        fire: cfg.penetration.fire + 10,
        chaos: cfg.penetration.chaos + 10,
      },
    }).totalDps,
  );

  return {
    ...base,
    sensitivity: { more10, inc50, speed10, critMulti50, pen10 },
  };
}

/* ------------------------------------------------------------------ */
/* Presets so users can test immediately or use as a starting point    */
/* ------------------------------------------------------------------ */

const ZERO_RANGES: Record<DamageType, Range> = {
  phys: { min: 0, max: 0 },
  lightning: { min: 0, max: 0 },
  cold: { min: 0, max: 0 },
  fire: { min: 0, max: 0 },
  chaos: { min: 0, max: 0 },
};

export const BUILD_PRESETS: Record<string, BuildConfig> = {
  la_deadeye: {
    name: "Lightning Arrow Deadeye",
    ascendancy: "Deadeye",
    skill: "Lightning Arrow",
    skillType: "attack",
    damageEffectiveness: 154,
    base: {
      phys: { min: 65, max: 145 },
      lightning: { min: 45, max: 520 },
      cold: { min: 180, max: 340 },
      fire: { min: 210, max: 400 },
      chaos: { min: 0, max: 0 },
    },
    added: {
      phys: { min: 10, max: 20 },
      lightning: { min: 20, max: 320 },
      cold: { min: 55, max: 110 },
      fire: { min: 40, max: 80 },
      chaos: { min: 0, max: 0 },
    },
    convPhysToLightning: 50,
    convPhysToCold: 0,
    convPhysToFire: 0,
    convPhysToChaos: 0,
    extraPhysAsLightning: 0,
    extraPhysAsCold: 0,
    extraPhysAsFire: 0,
    extraPhysAsChaos: 0,
    baseSpeed: 1.65,
    incSpeed: 115,
    moreSpeed: 20,
    baseCrit: 8.2,
    incCrit: 450,
    critMulti: 420,
    hitChance: 100,
    incDamage: 480,
    moreMods: [
      { id: "1", name: "Trinity Support", value: 30, enabled: true },
      { id: "2", name: "Elemental Damage with Attacks", value: 34, enabled: true },
      { id: "3", name: "Inspiration Support", value: 25, enabled: true },
      { id: "4", name: "Returning Projectiles / Mirage", value: 35, enabled: true },
      { id: "5", name: "Far Shot (Deadeye)", value: 30, enabled: true },
    ],
    enemyPreset: "pinnacle",
    enemyRes: { ...ENEMY_PRESETS.pinnacle },
    penetration: { lightning: 20, cold: 20, fire: 20, chaos: 0 },
    resReduction: { lightning: 36, cold: 36, fire: 36, chaos: 0 },
    incTaken: 25,
    hitMultiplier: 1,
  },
  boneshatter_jugg: {
    name: "Boneshatter Juggernaut",
    ascendancy: "Juggernaut",
    skill: "Boneshatter",
    skillType: "attack",
    damageEffectiveness: 250,
    base: {
      phys: { min: 420, max: 760 },
      lightning: { min: 0, max: 0 },
      cold: { min: 0, max: 0 },
      fire: { min: 0, max: 0 },
      chaos: { min: 0, max: 0 },
    },
    added: {
      phys: { min: 45, max: 85 },
      lightning: { min: 0, max: 0 },
      cold: { min: 0, max: 0 },
      fire: { min: 0, max: 0 },
      chaos: { min: 0, max: 0 },
    },
    convPhysToLightning: 0,
    convPhysToCold: 0,
    convPhysToFire: 0,
    convPhysToChaos: 0,
    extraPhysAsLightning: 0,
    extraPhysAsCold: 0,
    extraPhysAsFire: 0,
    extraPhysAsChaos: 0,
    baseSpeed: 1.5,
    incSpeed: 185,
    moreSpeed: 15,
    baseCrit: 5,
    incCrit: 0,
    critMulti: 150,
    hitChance: 100,
    incDamage: 520,
    moreMods: [
      { id: "1", name: "Brutality Support", value: 39, enabled: true },
      { id: "2", name: "Melee Physical Damage", value: 49, enabled: true },
      { id: "3", name: "Close Combat Support", value: 39, enabled: true },
      { id: "4", name: "Trauma Stacks (20x)", value: 80, enabled: true },
      { id: "5", name: "Impale (avg effective)", value: 55, enabled: true },
    ],
    enemyPreset: "pinnacle",
    enemyRes: { ...ENEMY_PRESETS.pinnacle },
    penetration: { lightning: 0, cold: 0, fire: 0, chaos: 0 },
    resReduction: { lightning: 0, cold: 0, fire: 0, chaos: 0 },
    incTaken: 20,
    hitMultiplier: 1,
  },
  arc_hiero: {
    name: "Archmage Arc Hierophant",
    ascendancy: "Hierophant",
    skill: "Arc",
    skillType: "spell",
    damageEffectiveness: 120,
    base: {
      phys: { min: 0, max: 0 },
      lightning: { min: 180, max: 1020 },
      cold: { min: 0, max: 0 },
      fire: { min: 0, max: 0 },
      chaos: { min: 0, max: 0 },
    },
    added: {
      phys: { min: 0, max: 0 },
      lightning: { min: 450, max: 2200 },
      cold: { min: 0, max: 0 },
      fire: { min: 0, max: 0 },
      chaos: { min: 0, max: 0 },
    },
    convPhysToLightning: 0,
    convPhysToCold: 0,
    convPhysToFire: 0,
    convPhysToChaos: 0,
    extraPhysAsLightning: 0,
    extraPhysAsCold: 0,
    extraPhysAsFire: 0,
    extraPhysAsChaos: 0,
    baseSpeed: 1.43,
    incSpeed: 110,
    moreSpeed: 54,
    baseCrit: 6,
    incCrit: 380,
    critMulti: 360,
    hitChance: 100,
    incDamage: 420,
    moreMods: [
      { id: "1", name: "Spell Echo (more dmg)", value: 10, enabled: true },
      { id: "2", name: "Lightning Penetration", value: 0, enabled: false },
      { id: "3", name: "Controlled Destruction", value: 39, enabled: false },
      { id: "4", name: "Arc Remaining Chains (7x15%)", value: 105, enabled: true },
      { id: "5", name: "Righteous Fire (Spell)", value: 39, enabled: true },
    ],
    enemyPreset: "pinnacle",
    enemyRes: { ...ENEMY_PRESETS.pinnacle },
    penetration: { lightning: 34, cold: 0, fire: 0, chaos: 0 },
    resReduction: { lightning: 54, cold: 0, fire: 0, chaos: 0 },
    incTaken: 35,
    hitMultiplier: 1,
  },
  empty: {
    name: "Custom Build",
    ascendancy: "Slayer",
    skill: "My Skill",
    skillType: "attack",
    damageEffectiveness: 100,
    base: { ...ZERO_RANGES, phys: { min: 100, max: 200 } },
    added: { ...ZERO_RANGES },
    convPhysToLightning: 0,
    convPhysToCold: 0,
    convPhysToFire: 0,
    convPhysToChaos: 0,
    extraPhysAsLightning: 0,
    extraPhysAsCold: 0,
    extraPhysAsFire: 0,
    extraPhysAsChaos: 0,
    baseSpeed: 1.5,
    incSpeed: 50,
    moreSpeed: 0,
    baseCrit: 6,
    incCrit: 100,
    critMulti: 250,
    hitChance: 100,
    incDamage: 250,
    moreMods: [
      { id: "1", name: "Support Gem 1", value: 35, enabled: true },
      { id: "2", name: "Support Gem 2", value: 30, enabled: true },
    ],
    enemyPreset: "boss",
    enemyRes: { ...ENEMY_PRESETS.boss },
    penetration: { lightning: 0, cold: 0, fire: 0, chaos: 0 },
    resReduction: { lightning: 0, cold: 0, fire: 0, chaos: 0 },
    incTaken: 0,
    hitMultiplier: 1,
  },
};
