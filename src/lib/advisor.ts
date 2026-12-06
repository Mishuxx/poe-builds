import type { PobItem, PobSummary } from "@/app/api/pob/parse/route";
import type { Lang } from "./i18n";
import { slotToCategory, type TradeSearchSpec, type TradeStatFilter, type TradeStatKey } from "./tradeBuilder";

export type AdviceCategory = "resistances" | "damage" | "defences" | "nodes";
export type AdviceSeverity = "critical" | "high" | "medium" | "tip";
export type ProgressionStage = "early_campaign" | "late_campaign" | "early_maps" | "endgame";

export type RecommendedNode = {
  name: string;
  kind: "notable" | "keystone" | "mastery";
  note: string;
};

export type SimPatch = {
  extraMore?: number;
  extraSpeed?: number;
  extraCritMulti?: number;
  extraPen?: number;
  extraTaken?: number;
  label: string;
};

export type AdviceCard = {
  id: string;
  category: AdviceCategory;
  severity: AdviceSeverity;
  title: string;
  reason: string;
  whereToGet: string[];
  searches?: TradeSearchSpec[];
  nodes?: RecommendedNode[];
  simPatch?: SimPatch;
};

export type BuildScores = {
  resistances: number;
  defences: number;
  damage: number;
  links: number;
  overall: number;
};

export type WeakSlot = {
  slot: string;
  item: PobItem;
  issues: string[];
  tradeSearch: TradeSearchSpec;
};

export type BuildReport = {
  stage: ProgressionStage;
  stageLabel: string;
  stageGoal: string;
  scores: BuildScores;
  archetype: {
    element: "cold" | "lightning" | "fire" | "chaos" | "phys";
    isMine: boolean;
    isTrap: boolean;
    isBow: boolean;
    isMelee: boolean;
    isSpell: boolean;
  };
  advice: AdviceCard[];
  weakSlots: WeakSlot[];
};

const L = (lang: Lang, es: string, en: string) => (lang === "es" ? es : en);

function detectStage(level: number, lang: Lang): {
  stage: ProgressionStage;
  stageLabel: string;
  stageGoal: string;
} {
  if (level <= 38) {
    return {
      stage: "early_campaign",
      stageLabel: L(lang, `Campaña temprana · Actos 1–4 (Lv ${level})`, `Early Campaign · Acts 1–4 (Lv ${level})`),
      stageGoal: L(
        lang,
        "Prioridad: 3L–4L, velocidad de movimiento, vida básica y llegar a ~50%+ resistencias antes de Acto 5.",
        "Focus: 3L–4L, movement speed, basic life, and ~50%+ resists before Act 5.",
      ),
    };
  }
  if (level <= 67) {
    return {
      stage: "late_campaign",
      stageLabel: L(lang, `Campaña media/tardía · Actos 5–10 (Lv ${level})`, `Mid/Late Campaign · Acts 5–10 (Lv ${level})`),
      stageGoal: L(
        lang,
        "Prioridad: capear resistencias elementales al 75% tras Kitava (Acto 5), 4-Link sólido, vida estable y Laberinto Cruel (Lv 55). No necesitas 6L ni Chaos Res todavía.",
        "Focus: cap elemental resists to 75% after Act 5 Kitava, solid 4-Link, steady life, and Cruel Lab (Lv 55). No need for 6L or Chaos Res yet.",
      ),
    };
  }
  if (level <= 84) {
    return {
      stage: "early_maps",
      stageLabel: L(lang, `Mapas tempranos · Blancos/Amarillos (Lv ${level})`, `Early Maps · White/Yellow (Lv ${level})`),
      stageGoal: L(
        lang,
        "Prioridad: re-capear resistencias al 75% tras Acto 10 (-60%), pasar a 5L/6L, subir vida a 3.2k+, empezar Spell Suppression y Chaos Res ≥ 0%.",
        "Focus: re-cap resists to 75% after Act 10 (-60%), upgrade to 5L/6L, reach 3.2k+ life, start Spell Suppression and Chaos Res ≥ 0%.",
      ),
    };
  }
  return {
    stage: "endgame",
    stageLabel: L(lang, `Endgame · Mapas Rojos y Jefes (Lv ${level})`, `Endgame · Red Maps & Bosses (Lv ${level})`),
    stageGoal: L(
      lang,
      "Prioridad: 6-Link con gemas 20/20+, 100% Spell Suppression o capa defensiva completa, Chaos Res 30%+, escalado de crítico/penetración y equipo endgame.",
      "Focus: 6-Link with 20/20+ gems, 100% Spell Suppression or full defence layer, 30%+ Chaos Res, crit/penetration scaling, and endgame gear.",
    ),
  };
}

function detectArchetype(s: PobSummary): BuildReport["archetype"] {
  const txt = `${s.mainSkill} ${s.gems.map((g) => g.name).join(" ")} ${s.weaponName ?? ""}`.toLowerCase();
  let element: BuildReport["archetype"]["element"] = "phys";
  if (txt.includes("cold") || txt.includes("ice") || txt.includes("icicle") || txt.includes("frost") || txt.includes("hatred") || txt.includes("winter")) {
    element = "cold";
  } else if (txt.includes("lightning") || txt.includes("arc") || txt.includes("spark") || txt.includes("shock") || txt.includes("wrath")) {
    element = "lightning";
  } else if (txt.includes("fire") || txt.includes("pyroclast") || txt.includes("ignite") || txt.includes("righteous") || txt.includes("anger")) {
    element = "fire";
  } else if (txt.includes("chaos") || txt.includes("poison") || txt.includes("hexblast") || txt.includes("bane") || txt.includes("viper")) {
    element = "chaos";
  }
  const isMine = txt.includes("mine");
  const isTrap = txt.includes("trap");
  const isBow = txt.includes("bow") || txt.includes("arrow") || txt.includes("tornado shot") || txt.includes("rain of arrows");
  const isSpell = s.mainSkillType === "spell" || isMine || isTrap;
  const isMelee = !isSpell && !isBow;
  return { element, isMine, isTrap, isBow, isMelee, isSpell };
}

export function analyzePobBuild(s: PobSummary, lang: Lang): BuildReport {
  const st = s.stats;
  const arch = detectArchetype(s);
  const { stage, stageLabel, stageGoal } = detectStage(s.level, lang);
  const advice: AdviceCard[] = [];

  const fire = Math.round(st.FireResist ?? 0);
  const cold = Math.round(st.ColdResist ?? 0);
  const light = Math.round(st.LightningResist ?? 0);
  const chaos = Math.round(st.ChaosResist ?? -60);
  const life = Math.round(st.Life ?? 0);
  const es = Math.round(st.EnergyShield ?? 0);
  const lifeInc = Math.round(st["Spec:LifeInc"] ?? 0);
  const suppress = Math.round(st.EffectiveSpellSuppressionChance ?? st.SpellSuppressionChance ?? 0);
  const crit = st.CritChance ?? 0;
  const critMult = (st.CritMultiplier ?? 1.5) * 100;
  const hitChance = st.HitChance ?? 100;
  const msMod = st.EffectiveMovementSpeedMod ?? 1;

  const allGemNames = s.skillGroups.flatMap((g) => g.gems.filter((gm) => gm.enabled).map((gm) => gm.name.toLowerCase()));
  const mainLinkCount = s.gems.filter((g) => g.enabled).length;

  // Level-calibrated realistic single-item mod floors
  const itemLifeMin = stage === "early_campaign" ? 30 : stage === "late_campaign" ? 45 : stage === "early_maps" ? 65 : 80;
  const itemResMin = stage === "early_campaign" ? 20 : stage === "late_campaign" ? 35 : stage === "early_maps" ? 60 : 75;
  const itemSingleResMin = stage === "early_campaign" ? 15 : stage === "late_campaign" ? 20 : stage === "early_maps" ? 30 : 35;
  const itemMsMin = stage === "early_campaign" ? 15 : stage === "late_campaign" ? 20 : 25;
  const maxChaosBudget = stage === "early_campaign" ? 5 : stage === "late_campaign" ? 10 : stage === "early_maps" ? 25 : undefined;

  // --- Audit equipped gear slots & generate per-slot Trade searches ---
  const ARMOUR_JEWELRY = ["Helmet", "Body Armour", "Gloves", "Boots", "Belt", "Ring 1", "Ring 2", "Amulet"];
  const weakSlots: WeakSlot[] = [];
  for (const item of s.equippedItems) {
    if (!ARMOUR_JEWELRY.includes(item.slot)) continue;
    const issues: string[] = [];
    const slotStats: TradeStatFilter[] = [];
    if (!item.hasLife && es < 1500 && item.rarity !== "UNIQUE") {
      issues.push(L(lang, "Sin mod de Vida máxima", "No Maximum Life mod"));
      slotStats.push({ statKey: "life", min: itemLifeMin, enabled: true });
    }
    if (!item.hasRes && ["Ring 1", "Ring 2", "Belt", "Boots", "Helmet", "Gloves"].includes(item.slot)) {
      issues.push(L(lang, "Sin resistencias", "No resistances"));
      slotStats.push({ statKey: "elemRes", min: itemResMin, enabled: true });
    }
    if (item.slot === "Boots" && !item.hasMoveSpeed) {
      issues.push(L(lang, "Sin Movement Speed", "No Movement Speed"));
      slotStats.push({ statKey: "moveSpeed", min: itemMsMin, enabled: true });
    }
    if (issues.length > 0) {
      if (!slotStats.some((x) => x.statKey === "life") && es < 1500) {
        slotStats.push({ statKey: "life", min: itemLifeMin, enabled: true });
      }
      weakSlots.push({
        slot: item.slot,
        item,
        issues,
        tradeSearch: {
          id: `slot-${item.slot}`,
          label: L(lang, `Mejorar ${item.slot}`, `Upgrade ${item.slot}`),
          category: slotToCategory(item.slot),
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: slotStats,
        },
      });
    }
  }

  const noResSlots = weakSlots.filter((w) => w.issues.some((i) => i.includes("resis"))).map((w) => w.slot);
  const noLifeSlots = weakSlots.filter((w) => w.issues.some((i) => i.includes("Vida") || i.includes("Life"))).map((w) => w.slot);

  // ==================== 1. RESISTANCES ====================
  const elemTarget = stage === "early_campaign" ? 50 : 75;
  const missingFire = Math.max(0, elemTarget - fire);
  const missingCold = Math.max(0, elemTarget - cold);
  const missingLight = Math.max(0, elemTarget - light);
  const totalElemMissing = missingFire + missingCold + missingLight;

  if (totalElemMissing > 0) {
    const parts: string[] = [];
    const resStats: TradeStatFilter[] = [];
    if (missingFire > 0) {
      parts.push(`Fire: ${fire}% (-${missingFire}%)`);
      resStats.push({ statKey: "fireRes", min: Math.min(45, Math.max(itemSingleResMin, missingFire)), enabled: true });
    }
    if (missingCold > 0) {
      parts.push(`Cold: ${cold}% (-${missingCold}%)`);
      resStats.push({ statKey: "coldRes", min: Math.min(45, Math.max(itemSingleResMin, missingCold)), enabled: true });
    }
    if (missingLight > 0) {
      parts.push(`Lightning: ${light}% (-${missingLight}%)`);
      resStats.push({ statKey: "lightRes", min: Math.min(45, Math.max(itemSingleResMin, missingLight)), enabled: true });
    }
    if (es < 1500) resStats.push({ statKey: "life", min: itemLifeMin, enabled: true });

    const worstMissing = Math.max(missingFire, missingCold, missingLight);
    const extraDmgTaken =
      elemTarget === 75 ? Math.round(((100 - (75 - worstMissing)) / 25 - 1) * 100) : 0;

    // Pick best target slots to search (preferring their own weak slots!)
    const firstSlot = noResSlots[0] ?? "Ring 1";
    const secondSlot = noResSlots[1] ?? (firstSlot.includes("Ring") ? "Belt" : "Ring 1");

    advice.push({
      id: "res-elem-cap",
      category: "resistances",
      severity: worstMissing >= 15 || stage !== "early_campaign" ? "critical" : "high",
      title: L(lang, `Subir resistencias elementales al ${elemTarget}%`, `Raise elemental resistances to ${elemTarget}%`),
      reason: L(
        lang,
        `Te faltan resistencias (${parts.join(" · ")}).${
          extraDmgTaken > 0 ? ` Recibes hasta +${extraDmgTaken}% más daño elemental.` : ""
        }`,
        `Missing resistances (${parts.join(" · ")}).${
          extraDmgTaken > 0 ? ` Taking up to +${extraDmgTaken}% extra elemental damage.` : ""
        }`,
      ),
      whereToGet: [
        noResSlots.length > 0
          ? L(
              lang,
              `Slots sin resistencias ahora: ${noResSlots.join(", ")}. Puedes craftear +20–35% en la Crafting Bench o buscar un reemplazo con los mods exactos abajo.`,
              `Slots currently without resistances: ${noResSlots.join(", ")}. Bench-craft +20–35% or search a replacement with the exact mods below.`,
            )
          : L(
              lang,
              "Busca Anillos (Two-Stone), Cinturón o Botas/Guantes con las resistencias que te faltan + Vida máxima.",
              "Search Rings (Two-Stone), Belt, or Boots/Gloves with your exact missing resistances + Maximum Life.",
            ),
      ],
      searches: [
        {
          id: "search-res-1",
          label: L(lang, `Buscar ${firstSlot} con resistencias faltantes`, `Search ${firstSlot} with missing resists`),
          category: slotToCategory(firstSlot),
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: resStats,
        },
        {
          id: "search-res-2",
          label: L(lang, `Alternativa: buscar en ${secondSlot}`, `Alternative: search ${secondSlot}`),
          category: slotToCategory(secondSlot),
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "elemRes", min: Math.min(90, Math.max(itemResMin, totalElemMissing)), enabled: true },
            ...(es < 1500 ? [{ statKey: "life" as const, min: itemLifeMin, enabled: true }] : []),
          ],
        },
      ],
      nodes: [
        { name: "Cloth and Chain / Diamond Skin", kind: "notable", note: L(lang, "+12–15% All Elemental Res en el árbol", "+12–15% All Elemental Res on tree") },
        { name: "Elemental Mastery (+15% All Elemental Res)", kind: "mastery", note: L(lang, "1 punto si ya tienes una rueda elemental", "1 point if you already have an elemental wheel") },
      ],
    });
  }

  // Chaos Res ONLY from Early Maps (Lv 68+) onward
  const chaosTarget = stage === "endgame" ? 30 : stage === "early_maps" ? 0 : null;
  if (chaosTarget !== null && chaos < chaosTarget) {
    advice.push({
      id: "res-chaos",
      category: "resistances",
      severity: stage === "endgame" && chaos < 0 ? "high" : "medium",
      title: L(lang, `Subir Resistencia al Caos (actual: ${chaos}% · meta: ${chaosTarget}%+)`, `Raise Chaos Resistance (current: ${chaos}% · target: ${chaosTarget}%+)`),
      reason: L(
        lang,
        `En ${stage === "endgame" ? "mapas rojos" : "mapas"}, tener ${chaos}% Chaos Res te expone a muertes súbitas por caos/veneno.`,
        `In ${stage === "endgame" ? "red maps" : "maps"}, ${chaos}% Chaos Res exposes you to sudden chaos/poison deaths.`,
      ),
      whereToGet: [
        L(lang, "Busca Rings (Amethyst Ring), Belt o Boots con Chaos Res + Vida + Elemental Res.", "Search Rings (Amethyst), Belt or Boots with Chaos Res + Life + Elemental Res."),
      ],
      searches: [
        {
          id: "search-chaos-ring",
          label: L(lang, "Buscar Ring con Chaos Res + Vida", "Search Ring with Chaos Res + Life"),
          category: "accessory.ring",
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "chaosRes", min: 25, enabled: true },
            { statKey: "life", min: itemLifeMin, enabled: true },
            { statKey: "elemRes", min: 40, enabled: false },
          ],
        },
      ],
    });
  }

  // ==================== 2. DAMAGE & LINKS ====================
  const expectedLinks =
    stage === "early_campaign" ? 3 : stage === "late_campaign" ? 4 : stage === "early_maps" ? 5 : 6;

  if (mainLinkCount < expectedLinks || (stage === "late_campaign" && s.level >= 55 && mainLinkCount === 4)) {
    const isOptional5L = stage === "late_campaign" && mainLinkCount === 4;
    const linkMin = isOptional5L ? 5 : expectedLinks;
    const targetLinkText = `${linkMin}-Link`;

    advice.push({
      id: "dmg-links",
      category: "damage",
      severity: isOptional5L ? "tip" : stage === "endgame" && mainLinkCount < 5 ? "critical" : "high",
      title: L(
        lang,
        isOptional5L
          ? `Opcional a Lv ${s.level}: buscar Body Armour ${targetLinkText}`
          : `Subir ${s.mainSkill} de ${mainLinkCount}-Link a ${targetLinkText}`,
        isOptional5L
          ? `Optional at Lv ${s.level}: search for a ${targetLinkText} Body Armour`
          : `Upgrade ${s.mainSkill} from ${mainLinkCount}-Link to ${targetLinkText}`,
      ),
      reason: L(
        lang,
        isOptional5L
          ? "Tu 4-Link sirve bien en campaña, pero un Body Armour 5-Link barato con Vida y Resistencias te suma ~+35% More DPS."
          : `A nivel ${s.level} necesitas al menos ${targetLinkText}. Cada soporte extra suma +30–40% More DPS.`,
        isOptional5L
          ? "Your 4-Link is fine for campaign, though a cheap 5-Link Body Armour with Life & Res adds ~+35% More DPS."
          : `At level ${s.level} you want at least a ${targetLinkText}. Each extra support adds ~30–40% More DPS.`,
      ),
      whereToGet: [
        L(
          lang,
          `Busca un Body Armour con ${linkMin} sockets linkeados, requisito máximo Lv ${s.level}, Vida y Resistencias (ajusta colores R/G/B si necesitas).`,
          `Search a Body Armour with ${linkMin} linked sockets, max req Lv ${s.level}, Life & Resistances (adjust R/G/B colors if needed).`,
        ),
      ],
      searches: [
        {
          id: "search-links-chest",
          label: L(lang, `Body Armour ${linkMin}-Link + Vida + Res`, `Body Armour ${linkMin}-Link + Life + Res`),
          category: "armour.chest",
          maxReqLevel: s.level,
          minLinks: linkMin,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "life", min: itemLifeMin, enabled: true },
            { statKey: "elemRes", min: itemResMin, enabled: true },
          ],
        },
      ],
      simPatch: {
        extraMore: isOptional5L ? 35 : mainLinkCount <= 4 && stage !== "late_campaign" ? 75 : 35,
        label: L(lang, `Simular ${targetLinkText} (+${isOptional5L ? 35 : mainLinkCount <= 4 && stage !== "late_campaign" ? 75 : 35}% More)`, `Simulate ${targetLinkText}`),
      },
    });
  }

  // Mismatched curse
  const hasVuln = allGemNames.some((g) => g.includes("vulnerability"));
  if (hasVuln && arch.element !== "phys") {
    const rightCurse =
      arch.element === "cold"
        ? "Frostbite"
        : arch.element === "lightning"
          ? "Conductivity"
          : arch.element === "fire"
            ? "Flammability"
            : "Despair";
    advice.push({
      id: "dmg-wrong-curse",
      category: "damage",
      severity: "high",
      title: L(lang, `Cambiar Vulnerability por ${rightCurse} o Assassin's Mark`, `Replace Vulnerability with ${rightCurse} or Assassin's Mark`),
      reason: L(
        lang,
        `Tienes Vulnerability (daño Físico), pero tu skill hace daño ${arch.element.toUpperCase()}. Cambiarla en el vendedor de gemas (Siosa/Lilly) sube muchísimo tu DPS contra jefes.`,
        `You have Vulnerability (Physical only), but your skill deals ${arch.element.toUpperCase()} damage. Swapping it at Siosa/Lilly gives a huge boss DPS boost.`,
      ),
      whereToGet: [
        L(lang, `Compra ${rightCurse} o Assassin's Mark en el vendedor de gemas (Acto 3 / Acto 6) o en Trade.`, `Buy ${rightCurse} or Assassin's Mark from the gem vendor (Act 3 / Act 6) or Trade.`),
      ],
      searches: [
        {
          id: "search-curse-gem",
          label: L(lang, `Buscar gema ${rightCurse}`, `Search gem ${rightCurse}`),
          category: "gem",
          gemName: rightCurse,
          stats: [],
        },
      ],
      simPatch: {
        extraPen: 30,
        label: L(lang, `Simular ${rightCurse} (-30% Res)`, `Simulate ${rightCurse} (-30% Res)`),
      },
    });
  }

  // Weapon / Offhand / Amulet damage search by archetype & level
  if (arch.isSpell) {
    const plusSpellKey: TradeStatKey =
      arch.element === "cold"
        ? "plusColdSpell"
        : arch.element === "lightning"
          ? "plusLightSpell"
          : arch.element === "fire"
            ? "plusFireSpell"
            : arch.element === "phys"
              ? "plusPhysSpell"
              : "plusAllSpell";
    const addsSpellKey: TradeStatKey | null =
      arch.element === "cold"
        ? "addsColdSpell"
        : arch.element === "lightning"
          ? "addsLightSpell"
          : arch.element === "fire"
            ? "addsFireSpell"
            : null;
    const spellDmgMin = stage === "early_campaign" ? 25 : stage === "late_campaign" ? 40 : stage === "early_maps" ? 60 : 80;
    const flatSpellMin = stage === "early_campaign" ? 12 : stage === "late_campaign" ? 25 : stage === "early_maps" ? 45 : 65;

    const weaponStats: TradeStatFilter[] = [
      { statKey: plusSpellKey, min: 1, enabled: true },
      { statKey: "spellDmg", min: spellDmgMin, enabled: true },
      ...(addsSpellKey ? [{ statKey: addsSpellKey, min: flatSpellMin, enabled: stage === "early_campaign" || stage === "late_campaign" }] : []),
      ...(arch.isMine ? [{ statKey: "mineSpeed" as const, min: 10, enabled: false }] : []),
      ...(arch.isTrap ? [{ statKey: "trapSpeed" as const, min: 10, enabled: false }] : []),
      ...(!arch.isMine && !arch.isTrap ? [{ statKey: "castSpeed" as const, min: 12, enabled: false }] : []),
    ];

    const plusSkillKey: TradeStatKey =
      arch.element === "cold"
        ? "plusColdSkill"
        : arch.element === "lightning"
          ? "plusLightSkill"
          : arch.element === "fire"
            ? "plusFireSkill"
            : arch.element === "chaos"
              ? "plusChaosSkill"
              : "plusPhysSkill";

    advice.push({
      id: "dmg-spell-gear",
      category: "damage",
      severity: "medium",
      title: L(
        lang,
        `Mejorar daño de ${s.mainSkill} por tipo de ítem y mods (Lv ${s.level})`,
        `Upgrade ${s.mainSkill} damage by item type & mods (Lv ${s.level})`,
      ),
      reason: L(
        lang,
        "En builds de hechizos/minas, el mayor salto de daño viene de +1 a niveles de gema + % Spell Damage + daño plano a hechizos (y Mine/Cast Speed).",
        "For spell/mine builds, the biggest damage jump comes from +1 gem levels + % Spell Damage + flat damage to spells (and Mine/Cast Speed).",
      ),
      whereToGet: [
        L(lang, "Activa o desactiva mods abajo y ajusta los mínimos para generar tu búsqueda exacta en Trade.", "Toggle mods below and tweak minimums to generate your exact Trade search."),
      ],
      searches: [
        {
          id: "search-caster-weapon",
          label: L(lang, "Wand / Arma Caster (+1 Gemas + Spell Dmg)", "Wand / Caster Weapon (+1 Gems + Spell Dmg)"),
          category: "weapon.wand",
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: weaponStats,
        },
        ...(stage === "early_maps" || stage === "endgame"
          ? [
              {
                id: "search-caster-amulet",
                label: L(lang, "Amulet (+1 Gemas + Vida + Res)", "Amulet (+1 Gems + Life + Res)"),
                category: "accessory.amulet" as const,
                maxReqLevel: s.level,
                maxChaos: maxChaosBudget,
                stats: [
                  { statKey: plusSkillKey, min: 1, enabled: true },
                  { statKey: "life" as const, min: itemLifeMin, enabled: true },
                  { statKey: "critMulti" as const, min: 25, enabled: false },
                ],
              },
            ]
          : []),
      ],
      simPatch: {
        extraMore: 20,
        label: L(lang, "Simular +1 Gema (+20% More)", "Simulate +1 Gem (+20% More)"),
      },
    });
  } else {
    // Attack weapon search (Bow / Melee)
    const isElemAttack = arch.element !== "phys";
    const dpsTarget = stage === "early_campaign" ? 120 : stage === "late_campaign" ? 280 : stage === "early_maps" ? 550 : 850;
    advice.push({
      id: "dmg-attack-weapon",
      category: "damage",
      severity: "medium",
      title: L(lang, `Mejorar arma de ataque (${arch.isBow ? "Bow" : "Melee"} · Lv ${s.level})`, `Upgrade attack weapon (${arch.isBow ? "Bow" : "Melee"} · Lv ${s.level})`),
      reason: L(
        lang,
        `Para habilidades de ataque, el DPS base del arma (${isElemAttack ? "Elemental DPS" : "Physical DPS"}) y la Attack Speed escalan todo tu daño.`,
        `For attack skills, base weapon DPS (${isElemAttack ? "Elemental DPS" : "Physical DPS"}) and Attack Speed scale all your damage.`,
      ),
      whereToGet: [
        L(lang, "Usa la búsqueda preconfigurada por DPS mínimo y nivel máximo equipable.", "Use the pre-built search filtered by minimum weapon DPS and max equippable level."),
      ],
      searches: [
        {
          id: "search-attack-weapon",
          label: L(lang, `${arch.isBow ? "Bow" : "Arma Melee"} (${isElemAttack ? "eDPS" : "pDPS"} ≥ ${dpsTarget})`, `${arch.isBow ? "Bow" : "Melee Weapon"} (${isElemAttack ? "eDPS" : "pDPS"} ≥ ${dpsTarget})`),
          category: arch.isBow ? "weapon.bow" : "weapon.twomelee",
          maxReqLevel: s.level,
          minLinks: stage === "early_maps" || stage === "endgame" ? 5 : undefined,
          minEdps: isElemAttack ? dpsTarget : undefined,
          minPdps: !isElemAttack ? dpsTarget : undefined,
          maxChaos: maxChaosBudget,
          stats: [{ statKey: "attackSpeed", min: 10, enabled: false }],
        },
      ],
      simPatch: {
        extraMore: 25,
        label: L(lang, "Simular mejora de arma (+25% More)", "Simulate weapon upgrade (+25% More)"),
      },
    });
  }

  if (!arch.isSpell && hitChance < (stage === "early_campaign" ? 90 : 98)) {
    advice.push({
      id: "dmg-accuracy",
      category: "damage",
      severity: stage === "endgame" || stage === "early_maps" ? "high" : "medium",
      title: L(lang, `Subir Hit Chance al 100% (actual: ${hitChance.toFixed(0)}%)`, `Reach 100% Hit Chance (current: ${hitChance.toFixed(0)}%)`),
      reason: L(lang, "Los ataques por debajo de 100% fallan golpes y pierden críticos.", "Attacks below 100% miss hits and lose crits."),
      whereToGet: [L(lang, "Busca Accuracy Rating en Gloves, Helmet o Rings + aura Precision.", "Search Accuracy Rating on Gloves, Helmet or Rings + Precision aura.")],
      searches: [
        {
          id: "search-acc-gloves",
          label: L(lang, "Gloves con Accuracy + Vida + Res", "Gloves with Accuracy + Life + Res"),
          category: "armour.gloves",
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "accuracy", min: stage === "endgame" ? 400 : 250, enabled: true },
            { statKey: "life", min: itemLifeMin, enabled: true },
            { statKey: "elemRes", min: itemResMin, enabled: true },
          ],
        },
      ],
    });
  }

  // ==================== 3. DEFENCES & LIFE ====================
  const targetLife =
    stage === "early_campaign"
      ? Math.max(400, Math.round(s.level * 26))
      : stage === "late_campaign"
        ? Math.round(s.level * 28)
        : stage === "early_maps"
          ? 3200
          : 4000;
  const targetLifeInc =
    stage === "early_campaign" ? 45 : stage === "late_campaign" ? 80 : stage === "early_maps" ? 115 : 130;

  if (life < targetLife && es < 1500) {
    const lifeSlot = noLifeSlots[0] ?? "Belt";
    advice.push({
      id: "def-life",
      category: "defences",
      severity: life < targetLife * 0.78 ? "high" : "medium",
      title: L(
        lang,
        `Subir Vida Máxima (actual: ${life.toLocaleString()} · meta Lv ${s.level}: ~${targetLife.toLocaleString()})`,
        `Raise Maximum Life (current: ${life.toLocaleString()} · Lv ${s.level} target: ~${targetLife.toLocaleString()})`,
      ),
      reason: L(
        lang,
        `Tu árbol tiene +${lifeInc}% inc. Life (meta etapa: ~${targetLifeInc}%). Sumar Vida plana en equipo y % Vida en el árbol evita muertes rápidas.`,
        `Your tree has +${lifeInc}% inc. Life (stage target: ~${targetLifeInc}%). Adding flat Life on gear and % Life on tree prevents one-shots.`,
      ),
      whereToGet: [
        noLifeSlots.length > 0
          ? L(lang, `Slots raros sin Vida: ${noLifeSlots.join(", ")}. Craftea '+Maximum Life' en la bench o busca un reemplazo abajo.`, `Rare slots without Life: ${noLifeSlots.join(", ")}. Bench-craft '+Maximum Life' or search a replacement below.`)
          : L(lang, "Busca Leather Belt, Rings, Boots o Body Armour con alto roll de Vida máxima + Resistencias.", "Search Leather Belt, Rings, Boots or Body Armour with high Maximum Life + Resistances."),
      ],
      searches: [
        {
          id: "search-life-slot",
          label: L(lang, `Buscar ${lifeSlot} con Vida + Resistencias`, `Search ${lifeSlot} with Life + Resistances`),
          category: slotToCategory(lifeSlot),
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "life", min: itemLifeMin + 15, enabled: true },
            { statKey: "elemRes", min: itemResMin, enabled: true },
          ],
        },
      ],
      nodes: [
        { name: "Life Mastery (+50 to Maximum Life)", kind: "mastery", note: L(lang, "Muy eficiente por 1 punto", "High value for 1 point") },
        ...(s.className === "Shadow" || s.className === "Ranger"
          ? [
              { name: "Written in Blood", kind: "notable" as const, note: L(lang, "Vida + ES + Fuerza cerca de Shadow", "Life + ES + Strength near Shadow") },
              { name: "Blood Siphon", kind: "notable" as const, note: L(lang, "Vida + atributos cerca de Shadow", "Life + attributes near Shadow") },
            ]
          : [{ name: "Constitution / Discipline and Training", kind: "notable" as const, note: L(lang, "Nodos fuertes de % Vida máxima", "Strong % Maximum Life notables") }]),
      ],
    });
  }

  // Spell Suppression ONLY from Maps (Lv 68+) onward
  if ((stage === "early_maps" || stage === "endgame") && suppress < (stage === "endgame" ? 95 : 60) && ["Ranger", "Shadow", "Duelist"].includes(s.className)) {
    advice.push({
      id: "def-suppress",
      category: "defences",
      severity: stage === "endgame" ? "high" : "medium",
      title: L(lang, `Construir Spell Suppression (actual: ${suppress}%)`, `Build Spell Suppression (current: ${suppress}%)`),
      reason: L(lang, "Al 100%, reduce a la mitad todo el daño de hechizos enemigos en mapas.", "At 100%, halves all incoming enemy spell damage in maps."),
      whereToGet: [
        L(lang, "Busca bases de Evasion (Boots, Gloves, Helmet, Body Armour, Shield) con +12–20% Spell Suppression + Vida + Res.", "Search Evasion bases (Boots, Gloves, Helmet, Body Armour, Shield) with +12–20% Spell Suppression + Life + Res."),
      ],
      searches: [
        {
          id: "search-suppress-gloves",
          label: L(lang, "Gloves / Helmet con Spell Suppression + Vida + Res", "Gloves / Helmet with Spell Suppression + Life + Res"),
          category: "armour.gloves",
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "suppress", min: 12, enabled: true },
            { statKey: "life", min: itemLifeMin, enabled: true },
            { statKey: "elemRes", min: itemResMin, enabled: true },
          ],
        },
      ],
      nodes: [
        { name: "Inveterate", kind: "notable", note: L(lang, "+15% Spell Suppression + +3% daño prevenido", "+15% Spell Suppression + +3% prevented") },
        { name: "Entrench", kind: "notable", note: L(lang, "+12% Spell Suppression", "+12% Spell Suppression") },
        { name: "Suppression Mastery (Chance is Lucky)", kind: "mastery", note: L(lang, "Dispara la consistencia mientras llegas al 100%", "Boosts consistency on the way to 100%") },
      ],
    });
  }

  // Movement speed on Boots
  const boots = s.equippedItems.find((i) => i.slot === "Boots");
  if (msMod < 1.2 || (boots && !boots.hasMoveSpeed)) {
    advice.push({
      id: "def-ms",
      category: "defences",
      severity: "medium",
      title: L(lang, `Mejorar Movement Speed en Botas (actual: +${Math.round((msMod - 1) * 100)}%)`, `Upgrade Movement Speed on Boots (current: +${Math.round((msMod - 1) * 100)}%)`),
      reason: L(lang, "Moverte rápido te ayuda a esquivar ataques y avanzar mucho más rápido.", "Moving faster helps dodge attacks and speeds up progression."),
      whereToGet: [
        L(lang, `Busca Botas con ${itemMsMin}%+ Movement Speed + Vida + Resistencias (y usa un Quicksilver Flask).`, `Search Boots with ${itemMsMin}%+ Movement Speed + Life + Resistances (and run a Quicksilver Flask).`),
      ],
      searches: [
        {
          id: "search-boots-ms",
          label: L(lang, `Boots (${itemMsMin}%+ MS + Vida + Res)`, `Boots (${itemMsMin}%+ MS + Life + Res)`),
          category: "armour.boots",
          maxReqLevel: s.level,
          maxChaos: maxChaosBudget,
          stats: [
            { statKey: "moveSpeed", min: itemMsMin, enabled: true },
            { statKey: "life", min: itemLifeMin, enabled: true },
            { statKey: "elemRes", min: itemResMin, enabled: true },
          ],
        },
      ],
    });
  }

  // ==================== 4. PASSIVE TREE NODES + NEXT LAB ====================
  const treeNodes: RecommendedNode[] = [];
  if (arch.isMine) {
    treeNodes.push(
      { name: "Volatile Mines", kind: "notable", note: L(lang, "Velocidad de lanzamiento y detonación de minas + Crit", "Mine throwing & detonation speed + Crit") },
      { name: "Saboteur", kind: "notable", note: L(lang, "Daño de minas/trampas + área + regeneración", "Mine/Trap damage + AoE + regen") },
      { name: "Clever Construction", kind: "notable", note: L(lang, "Tus minas no pueden ser destruidas por 5s", "Your mines cannot be damaged for 5s") },
      { name: "Mine Mastery (Detonation / Aura Effect)", kind: "mastery", note: L(lang, "Más daño recibido por enemigos cerca de tus minas", "Enemies take increased damage near your mines") },
    );
  } else if (arch.isBow) {
    treeNodes.push(
      { name: "Multishot", kind: "notable", note: L(lang, "+1 proyectil adicional para arcos", "+1 additional projectile for bows") },
      { name: "Forces of Nature", kind: "notable", note: L(lang, "Penetración elemental con ataques", "Elemental penetration with attacks") },
    );
  } else if (arch.isSpell) {
    treeNodes.push(
      { name: "Heart of Ice / Crackling Speed / Heart of Flame", kind: "notable", note: L(lang, "Rueda elemental principal + penetración", "Core elemental wheel + penetration") },
      { name: "Charisma / Sovereignty", kind: "notable", note: L(lang, "Mana Reservation Efficiency para meter auras defensivas", "Mana Reservation Efficiency to fit defensive auras") },
    );
  } else {
    treeNodes.push(
      { name: "Resolute Technique / Precise Technique", kind: "keystone", note: L(lang, "40% More Attack Damage si Accuracy > Vida (o nunca fallar)", "40% More Attack Damage if Accuracy > Life (or never miss)") },
    );
  }

  const nextLab =
    s.level < 36
      ? L(lang, "Próximo hito: Normal Labyrinth (Lv 33) para tus primeros 2 puntos de Ascendencia.", "Next milestone: Normal Labyrinth (Lv 33) for your first 2 Ascendancy points.")
      : s.level < 58
        ? L(lang, "Próximo hito: Cruel Labyrinth (Lv 55) — estás justo a punto de poder hacerlo para 2 puntos más de Ascendencia.", "Next milestone: Cruel Labyrinth (Lv 55) — right around your level for 2 more Ascendancy points.")
        : s.level < 71
          ? L(lang, "Próximo hito: Merciless Labyrinth (Lv 68) antes de matar a Kitava en Acto 10.", "Next milestone: Merciless Labyrinth (Lv 68) before killing Act 10 Kitava.")
          : L(lang, "Hito endgame: Uber Labyrinth (Lv 75) para completar los 8 puntos de Ascendencia.", "Endgame milestone: Uber Labyrinth (Lv 75) to complete all 8 Ascendancy points.");

  advice.push({
    id: "nodes-core",
    category: "nodes",
    severity: "tip",
    title: L(lang, `Nodos clave para ${s.ascendClassName} (${s.mainSkill}) · Lv ${s.level}`, `Key tree nodes for ${s.ascendClassName} (${s.mainSkill}) · Lv ${s.level}`),
    reason: L(lang, `Tienes ${s.treeNodeCount} nodos asignados. ${nextLab}`, `You have ${s.treeNodeCount} allocated nodes. ${nextLab}`),
    whereToGet: [
      L(lang, "Copia el nombre de cualquier notable y pégalo con Ctrl+F en el árbol de Path of Building.", "Copy any notable name and paste it with Ctrl+F in Path of Building's tree."),
    ],
    nodes: treeNodes,
  });

  // --- Stage-relative readiness scores ---
  const resScore = Math.max(
    0,
    Math.round(
      100 -
        totalElemMissing * 1.4 -
        (chaosTarget !== null && chaos < chaosTarget ? Math.min(20, (chaosTarget - chaos) * 0.4) : 0),
    ),
  );
  const defScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        Math.min(1, life / Math.max(1, targetLife)) * 70 +
          Math.min(1, lifeInc / Math.max(1, targetLifeInc)) * 20 +
          (stage === "early_maps" || stage === "endgame"
            ? (["Ranger", "Shadow", "Duelist"].includes(s.className) ? (suppress / 100) * 10 : 10)
            : 10),
      ),
    ),
  );
  const linkScore = Math.min(100, Math.round((mainLinkCount / expectedLinks) * 100));
  const dmgScore = Math.max(
    20,
    Math.min(
      100,
      Math.round(
        linkScore * 0.55 +
          (hasVuln && arch.element !== "phys" ? 0 : 25) +
          (hitChance >= 98 ? 20 : 8),
      ),
    ),
  );
  const overall = Math.round((resScore + defScore + dmgScore + linkScore) / 4);

  const sevOrder: Record<AdviceSeverity, number> = { critical: 0, high: 1, medium: 2, tip: 3 };
  advice.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

  // Silence unused warning if crit not triggered
  void crit;
  void critMult;

  return {
    stage,
    stageLabel,
    stageGoal,
    scores: { resistances: resScore, defences: defScore, damage: dmgScore, links: linkScore, overall },
    archetype: arch,
    advice,
    weakSlots,
  };
}
