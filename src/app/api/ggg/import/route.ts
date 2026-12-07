import { NextRequest, NextResponse } from "next/server";
import { baseClassOf } from "@/lib/classes";
import { getCompactTreeLayout } from "@/lib/treePlanner";
import type { PobGem, PobItem, PobSkillGroup, PobSummary } from "@/app/api/pob/parse/route";

const UA =
  process.env.POE_USER_AGENT ??
  "PoEBuildAtlas/0.1 (contact: github.com/Mishuxx/poe-builds)";

type RawMod = string | { description?: string };

type RawGem = {
  typeLine?: string;
  baseType?: string;
  support?: boolean;
  socket?: number;
  properties?: { name?: string; values?: [string, number][] }[];
};

type RawItem = {
  inventoryId?: string;
  name?: string;
  typeLine?: string;
  baseType?: string;
  frameType?: number;
  x?: number;
  implicitMods?: RawMod[];
  explicitMods?: RawMod[];
  craftedMods?: RawMod[];
  fracturedMods?: RawMod[];
  enchantMods?: RawMod[];
  sockets?: { group: number; attr?: string }[];
  socketedItems?: RawGem[];
};

function modText(m: RawMod): string {
  return typeof m === "string" ? m : m?.description ?? "";
}

function mapSlot(inv: string, x?: number): string | null {
  switch (inv) {
    case "Weapon":
      return "Weapon 1";
    case "Offhand":
      return "Weapon 2";
    case "Helm":
      return "Helmet";
    case "BodyArmour":
      return "Body Armour";
    case "Gloves":
      return "Gloves";
    case "Boots":
      return "Boots";
    case "Amulet":
      return "Amulet";
    case "Ring":
      return "Ring 1";
    case "Ring2":
      return "Ring 2";
    case "Belt":
      return "Belt";
    case "Flask":
      return `Flask ${(x ?? 0) + 1}`;
    default:
      return null;
  }
}

function frameToRarity(f?: number): string {
  if (f === 3) return "UNIQUE";
  if (f === 2) return "RARE";
  if (f === 1) return "MAGIC";
  return "NORMAL";
}

function gemPropNum(gem: RawGem, propName: string, fallback: number): number {
  const p = gem.properties?.find((x) => x.name === propName);
  const v = p?.values?.[0]?.[0];
  if (!v) return fallback;
  const m = v.match(/\d+/);
  return m ? Number(m[0]) : fallback;
}

function sumMods(mods: string[]) {
  let life = 0,
    fire = 0,
    cold = 0,
    light = 0,
    chaos = 0,
    ms = 0,
    suppress = 0,
    incLife = 0;

  for (const m of mods) {
    const lm = m.match(/^\+(\d+)\s+to maximum Life/i);
    if (lm) life += Number(lm[1]);

    const ilm = m.match(/^(\d+)%\s+increased maximum Life/i);
    if (ilm) incLife += Number(ilm[1]);

    const allR = m.match(/^\+(\d+)%\s+to all Elemental Resistances/i);
    if (allR) {
      const v = Number(allR[1]);
      fire += v;
      cold += v;
      light += v;
    }

    const fR = m.match(/^\+(\d+)%\s+to Fire(?:\s+and\s+(Cold|Lightning|Chaos))?\s+Resistance/i);
    if (fR) {
      const v = Number(fR[1]);
      fire += v;
      if (fR[2]?.toLowerCase() === "cold") cold += v;
      if (fR[2]?.toLowerCase() === "lightning") light += v;
      if (fR[2]?.toLowerCase() === "chaos") chaos += v;
    }

    const cR = m.match(/^\+(\d+)%\s+to Cold(?:\s+and\s+(Lightning|Chaos))?\s+Resistance/i);
    if (cR) {
      const v = Number(cR[1]);
      cold += v;
      if (cR[2]?.toLowerCase() === "lightning") light += v;
      if (cR[2]?.toLowerCase() === "chaos") chaos += v;
    }

    const lR = m.match(/^\+(\d+)%\s+to Lightning(?:\s+and\s+Chaos)?\s+Resistance/i);
    if (lR) {
      const v = Number(lR[1]);
      light += v;
      if (/chaos/i.test(m)) chaos += v;
    }

    const chR = m.match(/^\+(\d+)%\s+to Chaos Resistance/i);
    if (chR) chaos += Number(chR[1]);

    const msM = m.match(/^(\d+)%\s+increased Movement Speed/i);
    if (msM) ms += Number(msM[1]);

    const supM = m.match(/^\+(\d+)%\s+chance to Suppress Spell Damage/i);
    if (supM) suppress += Number(supM[1]);
  }

  return { life, incLife, fire, cold, light, chaos, ms, suppress };
}

const SPELL_HINTS = [
  "arc", "ball lightning", "fireball", "ice nova", "spark", "detonate dead",
  "righteous fire", "mine", "trap", "totem", "brand", "nova", "orb", "wave",
  "blast", "pulse", "lance", "hexblast", "bane", "soulrend", "vortex", "reap",
];

export async function GET(req: NextRequest) {
  const account = (req.nextUrl.searchParams.get("account") ?? "").trim();
  const character = (req.nextUrl.searchParams.get("character") ?? "").trim();
  const realm = (req.nextUrl.searchParams.get("realm") ?? "pc").trim();
  if (!account || !character) {
    return NextResponse.json({ error: "account and character required" }, { status: 400 });
  }

  try {
    const q = `accountName=${encodeURIComponent(account)}&character=${encodeURIComponent(character)}&realm=${encodeURIComponent(realm)}`;
    const [itemsRes, treeRes] = await Promise.all([
      fetch(`https://www.pathofexile.com/character-window/get-items?${q}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      }),
      fetch(`https://www.pathofexile.com/character-window/get-passive-skills?${q}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      }),
    ]);

    if (itemsRes.status === 403 || treeRes.status === 403) {
      return NextResponse.json(
        { error: "Profile is private on pathofexile.com (Privacy Settings)." },
        { status: 403 },
      );
    }
    if (!itemsRes.ok) {
      return NextResponse.json({ error: `GGG get-items returned HTTP ${itemsRes.status}` }, { status: 502 });
    }

    const itemsData = (await itemsRes.json()) as {
      character?: { name: string; class: string; level: number; league: string };
      items?: RawItem[];
    };
    const treeData = treeRes.ok
      ? ((await treeRes.json()) as { hashes?: number[] })
      : { hashes: [] };

    const ch = itemsData.character;
    const ascendClassName = ch?.class ?? "Unknown";
    const className = baseClassOf(ascendClassName);
    const level = ch?.level ?? 1;
    const allocatedNodes = Array.isArray(treeData.hashes) ? treeData.hashes : [];

    // Parse equipped items & socketed skill groups
    const equippedItems: PobItem[] = [];
    const skillGroups: PobSkillGroup[] = [];
    const allGearMods: string[] = [];

    for (const raw of itemsData.items ?? []) {
      const slot = mapSlot(raw.inventoryId ?? "", raw.x);
      if (!slot) continue;

      const mods = [
        ...(raw.implicitMods ?? []),
        ...(raw.explicitMods ?? []),
        ...(raw.craftedMods ?? []),
        ...(raw.fracturedMods ?? []),
      ]
        .map(modText)
        .filter(Boolean);

      if (!slot.startsWith("Flask")) {
        allGearMods.push(...mods);
      }

      const modLower = mods.join(" ").toLowerCase();
      const name = (raw.name || raw.typeLine || slot).replace(/^<<set:[^>]+>>/g, "").trim();
      const baseType = (raw.baseType || raw.typeLine || name).replace(/^<<set:[^>]+>>/g, "").trim();

      equippedItems.push({
        slot,
        name,
        baseType,
        rarity: frameToRarity(raw.frameType),
        mods: mods.slice(0, 12),
        hasLife: /\+\d+\s+to maximum life|increased maximum life/.test(modLower),
        hasRes: /resistance|all elemental resistances/.test(modLower),
        hasMoveSpeed: /increased movement speed/.test(modLower),
      });

      // Group socketed gems by link group
      if (raw.socketedItems && raw.socketedItems.length > 0 && raw.sockets) {
        const byGroup = new Map<number, PobGem[]>();
        for (const g of raw.socketedItems) {
          const gName = (g.typeLine || g.baseType || "").trim();
          if (!gName) continue;
          const sockIdx = g.socket ?? 0;
          const grpId = raw.sockets[sockIdx]?.group ?? 0;
          const list = byGroup.get(grpId) ?? [];
          list.push({
            name: gName,
            level: gemPropNum(g, "Level", 1),
            quality: gemPropNum(g, "Quality", 0),
            enabled: true,
            isSupport: !!g.support || gName.toLowerCase().includes("support"),
          });
          byGroup.set(grpId, list);
        }
        for (const gems of byGroup.values()) {
          if (gems.length === 0) continue;
          skillGroups.push({
            index: skillGroups.length + 1,
            slot,
            label: "",
            enabled: true,
            isMain: false,
            mainActiveIndex: 1,
            gems,
          });
        }
      }
    }

    // Pick main skill group (largest link group that has an active non-aura/non-movement skill)
    const utilitySkip = /^(dash|flame dash|frostblink|shield charge|leap slam|whirling blades|hatred|grace|determination|purity|wrath|anger|haste|clarity|precision|vitality|herald|blood rage|petrified blood|steelskin|molten shell|immortal call|cast when|frostbite|flammability|conductivity|despair|vulnerability|assassin's mark|sniper's mark|detonate mines)/i;
    const scoredGroups = [...skillGroups]
      .filter((g) => g.gems.some((gm) => !gm.isSupport))
      .sort((a, b) => {
        const aHasDmg = a.gems.some((gm) => !gm.isSupport && !utilitySkip.test(gm.name)) ? 1 : 0;
        const bHasDmg = b.gems.some((gm) => !gm.isSupport && !utilitySkip.test(gm.name)) ? 1 : 0;
        if (bHasDmg !== aHasDmg) return bHasDmg - aHasDmg;
        return b.gems.length - a.gems.length;
      });

    const mainGroup = scoredGroups[0] ?? skillGroups[0];
    if (mainGroup) mainGroup.isMain = true;
    const mainGems = mainGroup?.gems ?? [];
    const mainActive =
      mainGems.find((g) => !g.isSupport && !utilitySkip.test(g.name)) ??
      mainGems.find((g) => !g.isSupport) ??
      mainGems[0];
    const mainSkill = mainActive?.name ?? "Main Skill";

    // Sum tree passive stats (Life %, Resists, Suppression) from official tree layout
    let treeMods: string[] = [];
    try {
      const layout = await getCompactTreeLayout();
      const allocSet = new Set(allocatedNodes);
      for (const n of layout.nodes) {
        if (allocSet.has(n.id)) treeMods.push(...n.stats);
      }
    } catch {}

    const gearSum = sumMods(allGearMods);
    const treeSum = sumMods(treeMods);

    // Campaign resistance penalty approximation by level
    const resPenalty = level >= 68 ? -60 : level >= 46 ? -30 : 0;
    const fireRes = Math.min(75, resPenalty + gearSum.fire + treeSum.fire);
    const coldRes = Math.min(75, resPenalty + gearSum.cold + treeSum.cold);
    const lightRes = Math.min(75, resPenalty + gearSum.light + treeSum.light);
    const chaosRes = Math.min(75, resPenalty + gearSum.chaos + treeSum.chaos);

    // Approximate life: base (38 + 12*level) + flat gear/tree life * (1 + incLife%)
    const baseLife = 38 + 12 * level + gearSum.life + treeSum.life;
    const estLife = Math.round(baseLife * (1 + (gearSum.incLife + treeSum.incLife) / 100));

    const w1 = equippedItems.find((i) => i.slot === "Weapon 1");
    const weaponName = w1 ? (w1.baseType !== w1.name ? `${w1.name} (${w1.baseType})` : w1.name) : null;

    const mainSkillType: "attack" | "spell" = SPELL_HINTS.some((h) =>
      mainSkill.toLowerCase().includes(h),
    )
      ? "spell"
      : "attack";

    const summary: PobSummary = {
      className,
      ascendClassName,
      level,
      mainSkill,
      mainSkillType,
      weaponName,
      enemyBoss: level >= 85 ? "pinnacle" : level >= 68 ? "boss" : "normal",
      treeNodeCount: allocatedNodes.length,
      allocatedNodes,
      gems: mainGems,
      skillGroups,
      equippedItems,
      stats: {
        Life: estLife,
        "Spec:LifeInc": treeSum.incLife,
        FireResist: fireRes,
        ColdResist: coldRes,
        LightningResist: lightRes,
        ChaosResist: chaosRes,
        EffectiveSpellSuppressionChance: Math.min(100, gearSum.suppress + treeSum.suppress),
        EffectiveMovementSpeedMod: 1 + (gearSum.ms + treeSum.ms) / 100,
        HitChance: 100,
      },
    };

    return NextResponse.json({
      summary,
      league: ch?.league ?? null,
      syncedAt: Date.now(),
    });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
