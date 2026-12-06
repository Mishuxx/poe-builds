import { NextRequest, NextResponse } from "next/server";
import { inflateSync } from "node:zlib";

export type PobGem = {
  name: string;
  level: number;
  quality: number;
  enabled: boolean;
  isSupport: boolean;
};

export type PobSkillGroup = {
  index: number;
  slot: string;
  label: string;
  enabled: boolean;
  isMain: boolean;
  mainActiveIndex: number;
  gems: PobGem[];
};

export type PobItem = {
  slot: string;
  name: string;
  baseType: string;
  rarity: string;
  mods: string[];
  hasLife: boolean;
  hasRes: boolean;
  hasMoveSpeed: boolean;
};

export type PobSummary = {
  className: string;
  ascendClassName: string;
  level: number;
  mainSkill: string;
  mainSkillType: "attack" | "spell";
  weaponName: string | null;
  enemyBoss: "normal" | "boss" | "pinnacle";
  treeNodeCount: number;
  allocatedNodes: number[];
  gems: PobGem[];
  skillGroups: PobSkillGroup[];
  equippedItems: PobItem[];
  stats: Record<string, number>;
};

const UA = "PoEBuildAtlas/0.1 (contact: local-dev)";

function decodeXml(s: string): string {
  return s
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? decodeXml(m[1]) : null;
}

function resolveRemoteUrl(input: string): string | null {
  let s = input.trim();
  // Allow pasting without protocol (e.g. "pobb.in/abc123")
  if (/^(?:www\.)?(?:pobb\.in|pastebin\.com|poe\.ninja\/pob)\//i.test(s)) {
    s = `https://${s}`;
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const path = u.pathname.replace(/\/+$/, "");

  if (host === "pobb.in") {
    // Supports /<id>, /<id>/raw, /u/<user>/<id>, /u/<user>/<id>/raw
    const clean = path.replace(/\/raw$/i, "");
    if (/^\/u\/[^/]+\/[A-Za-z0-9_-]+$/i.test(clean) || /^\/[A-Za-z0-9_-]+$/i.test(clean)) {
      return `https://pobb.in${clean}/raw`;
    }
  }
  if (host === "pastebin.com") {
    const m = path.match(/^\/(?:raw\/)?([A-Za-z0-9]+)$/i);
    if (m) return `https://pastebin.com/raw/${m[1]}`;
  }
  if (host === "poe.ninja") {
    const m = path.match(/^\/pob\/(?:raw\/)?([A-Za-z0-9_-]+)$/i);
    if (m) return `https://poe.ninja/pob/raw/${m[1]}`;
  }
  return null;
}

const SPELL_HINTS = [
  "arc", "ball lightning", "fireball", "ice nova", "spark", "detonate dead",
  "righteous fire", "fire trap", "explosive trap", "seismic trap", "hexblast",
  "blade vortex", "ethereal knives", "freezing pulse", "eye of winter",
  "forbidden rite", "essence drain", "bane", "soulrend", "cremation",
  "incinerate", "blazing salvo", "purifying flame", "storm brand", "penance brand",
  "armageddon brand", "winter orb", "vortex", "cold snap", "crackling lance",
  "shock nova", "discharge", "glacial cascade", "reap", "exsanguinate", "dd",
  "mine", "trap", "totem", "brand", "nova", "orb", "wave", "blast", "pulse", "lance",
];

function detectSkillType(mainSkill: string, gems: PobGem[], stats: Record<string, number>): "attack" | "spell" {
  const names = [mainSkill, ...gems.map((g) => g.name)].join(" ").toLowerCase();
  if (
    names.includes("spell echo") ||
    names.includes("archmage") ||
    names.includes("controlled destruction") ||
    names.includes("unleash") ||
    names.includes("cast when") ||
    SPELL_HINTS.some((h) => mainSkill.toLowerCase().includes(h))
  ) {
    return "spell";
  }
  if (
    names.includes("elemental damage with attacks") ||
    names.includes("multistrike") ||
    names.includes("melee physical") ||
    names.includes("mirage archer") ||
    names.includes("brutality") ||
    names.includes("arrow") ||
    names.includes("shot") ||
    names.includes("strike") ||
    names.includes("slam") ||
    names.includes("cyclone") ||
    names.includes("boneshatter") ||
    names.includes("flicker") ||
    (stats.HitChance !== undefined && stats.HitChance < 100)
  ) {
    return "attack";
  }
  return "attack";
}

const SUPPORT_NAME_HINTS = [
  "support",
  "added cold damage",
  "added fire damage",
  "added lightning damage",
  "added chaos damage",
  "elemental damage with attacks",
  "elemental focus",
  "increased critical",
  "inspiration",
  "trinity",
  "brutality",
  "multistrike",
  "spell echo",
  "faster attacks",
  "faster casting",
  "faster projectiles",
  "slower projectiles",
  "concentrated effect",
  "increased area of effect",
  "controlled destruction",
  "hypothermia",
  "immolate",
  "combustion",
  "cruelty",
  "empower",
  "enlighten",
  "enhance",
  "lifetap",
  "arrogance",
  "generosity",
  "cast when damage taken",
  "cast on critical",
  "mark on hit",
  "hextouch",
  "minion damage",
  "meat shield",
  "feeding frenzy",
  "void manipulation",
  "unbound ailments",
  "deadly ailments",
  "swift affliction",
  "vicious projectiles",
  "returning projectiles",
  "mirage archer",
  "nightblade",
  "volatility",
  "close combat",
  "melee physical damage",
  "ruthless",
  "fist of war",
  "energy leech",
  "power charge on critical",
  "bonechill",
  "culling strike",
  "withering touch",
  "penetration",
  "awakened ",
  "greater multiple projectiles",
  "lesser multiple projectiles",
  "volley",
  "fork",
  "pierce",
  "chain",
  "unleash",
  "archmage",
  "efficacy",
  "swiftbrand",
  "ballista totem",
  "spell totem",
  "trap and mine damage",
  "charged traps",
  "charged mines",
  "high-impact mine",
  "blastchain mine",
  "minefield",
  "cluster traps",
];

function isSupportGem(name: string, gemId: string, skillId: string): boolean {
  if (/support/i.test(gemId) || /support/i.test(skillId)) return true;
  const low = name.toLowerCase();
  if (SUPPORT_NAME_HINTS.some((h) => low.includes(h))) return true;
  return false;
}

function parseXml(xml: string): PobSummary {
  const buildTag = xml.match(/<Build\b[^>]*>/)?.[0] ?? "";
  const className = attr(buildTag, "className") ?? "Unknown";
  const ascendClassName = attr(buildTag, "ascendClassName") ?? className;
  const level = Number(attr(buildTag, "level") ?? 90) || 90;
  const mainGroupIdx = Math.max(1, Number(attr(buildTag, "mainSocketGroup") ?? 1) || 1);

  // Player stats
  const stats: Record<string, number> = {};
  const statRe = /<PlayerStat\b[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = statRe.exec(xml)) !== null) {
    const k = attr(m[0], "stat");
    const v = Number(attr(m[0], "value"));
    if (k && Number.isFinite(v)) stats[k] = v;
  }

  // Extract ONLY the active SkillSet if SkillSets are present
  const skillsTag = xml.match(/<Skills\b[^>]*>/)?.[0] ?? "";
  const activeSetId = attr(skillsTag, "activeSkillSet") ?? "1";
  let skillScope = xml.match(/<Skills\b[^>]*>[\s\S]*?<\/Skills>/)?.[0] ?? xml;
  const activeSetMatch = skillScope.match(
    new RegExp(`<SkillSet\\b[^>]*\\bid="${activeSetId}"[^>]*>[\\s\\S]*?<\\/SkillSet>`),
  );
  if (activeSetMatch) {
    skillScope = activeSetMatch[0];
  } else {
    const firstSet = skillScope.match(/<SkillSet\b[^>]*>[\s\S]*?<\/SkillSet>/);
    if (firstSet) skillScope = firstSet[0];
  }

  // Match BOTH self-closing <Skill .../> and <Skill ...>...</Skill> so 1-based mainSocketGroup index stays exact!
  const skillBlocks = [
    ...skillScope.matchAll(/<Skill\b[^>]*\/>|<Skill\b[^>]*>[\s\S]*?<\/Skill>/g),
  ].map((x) => x[0]);

  const skillGroups: PobSkillGroup[] = skillBlocks.map((block, idx) => {
    const openTag = block.match(/<Skill\b[^>]*>/)?.[0] ?? "";
    const slot = attr(openTag, "slot") ?? "";
    const label = attr(openTag, "label") ?? "";
    const enabled = attr(openTag, "enabled") !== "false";
    const mainActiveIndex = Math.max(1, Number(attr(openTag, "mainActiveSkill") ?? 1) || 1);

    const gems: PobGem[] = [];
    const gemRe = /<Gem\b[^>]*>/g;
    let gm: RegExpExecArray | null;
    while ((gm = gemRe.exec(block)) !== null) {
      const name = attr(gm[0], "nameSpec") || attr(gm[0], "skillId") || "";
      if (!name) continue;
      const gemId = attr(gm[0], "gemId") ?? "";
      const skillId = attr(gm[0], "skillId") ?? "";
      gems.push({
        name,
        level: Number(attr(gm[0], "level") ?? 20) || 20,
        quality: Number(attr(gm[0], "quality") ?? 0) || 0,
        enabled: attr(gm[0], "enabled") !== "false",
        isSupport: isSupportGem(name, gemId, skillId),
      });
    }

    return {
      index: idx + 1,
      slot,
      label,
      enabled,
      isMain: idx + 1 === mainGroupIdx,
      mainActiveIndex,
      gems,
    };
  });

  // Prefer mainSocketGroup if it has an active gem; otherwise pick the largest enabled group with an active gem.
  const exactMain = skillGroups.find((g) => g.isMain && g.gems.some((gm) => gm.enabled && !gm.isSupport));
  const bestFallback = [...skillGroups]
    .filter((g) => g.enabled && g.gems.some((gm) => gm.enabled && !gm.isSupport))
    .sort((a, b) => b.gems.filter((x) => x.enabled).length - a.gems.filter((x) => x.enabled).length)[0];
  const mainGroup = exactMain ?? bestFallback ?? skillGroups.find((g) => g.gems.length > 0);

  if (mainGroup) {
    for (const g of skillGroups) g.isMain = g.index === mainGroup.index;
  }

  const gems = mainGroup?.gems ?? [];
  const activeGems = gems.filter((g) => g.enabled && !g.isSupport);
  const mainSkill =
    activeGems[(mainGroup?.mainActiveIndex ?? 1) - 1]?.name ||
    activeGems[0]?.name ||
    mainGroup?.label ||
    gems[0]?.name ||
    "Main Skill";

  // Parse equipped items from active ItemSet (or top-level Slots)
  const itemsBlock = xml.match(/<Items\b[^>]*>[\s\S]*?<\/Items>/)?.[0] ?? "";
  const itemsTag = itemsBlock.match(/<Items\b[^>]*>/)?.[0] ?? "";
  const activeItemSetId = attr(itemsTag, "activeItemSet") ?? "1";
  let slotScope = itemsBlock;
  const activeItemSet = itemsBlock.match(
    new RegExp(`<ItemSet\\b[^>]*\\bid="${activeItemSetId}"[^>]*>[\\s\\S]*?<\\/ItemSet>`),
  );
  if (activeItemSet) slotScope = activeItemSet[0];

  const itemMap = new Map<string, string>();
  const itemRe = /<Item\b[^>]*\bid="(\d+)"[^>]*>([\s\S]*?)<\/Item>/g;
  let im: RegExpExecArray | null;
  while ((im = itemRe.exec(itemsBlock)) !== null) {
    itemMap.set(im[1], im[2]);
  }

  const TARGET_SLOTS = [
    "Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots",
    "Amulet", "Ring 1", "Ring 2", "Belt",
    "Flask 1", "Flask 2", "Flask 3", "Flask 4", "Flask 5",
  ];
  const equippedItems: PobItem[] = [];
  for (const slotName of TARGET_SLOTS) {
    const sm = slotScope.match(new RegExp(`<Slot\\b[^>]*\\bname="${slotName}"[^>]*>`))?.[0];
    const id = sm ? attr(sm, "itemId") : null;
    if (!id || id === "0") continue;
    const rawItem = itemMap.get(id);
    if (!rawItem) continue;
    const rawLines = decodeXml(rawItem)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("<"));
    const rarityLine = rawLines.find((l) => l.startsWith("Rarity:")) ?? "";
    const rarity = rarityLine.replace("Rarity:", "").trim() || "RARE";
    const metaSkip = /^(Rarity:|Unique ID:|Item Level:|Quality:|Sockets:|LevelReq:|Implicits:|Armour:|Evasion:|Energy Shield:|Ward:|Physical Damage:|Elemental Damage:|Critical Strike Chance:|Attacks per Second:|Weapon Range:|Chance to Block:|Radius:|Limited to:|Variant:|Selected Variant:|Prefix:|Suffix:|Crafted:|League:|Catalyst:|CatalystQuality:|Corrupted|Mirrored|Split|Synthesised|Fractured)/i;
    const nonMeta = rawLines.filter((l) => !metaSkip.test(l));
    const name = nonMeta[0] ?? slotName;
    const baseType = rarity === "MAGIC" || rarity === "NORMAL" ? name : nonMeta[1] ?? name;
    const modStart = rarity === "MAGIC" || rarity === "NORMAL" ? 1 : 2;
    const mods = nonMeta
      .slice(modStart)
      .map((l) => l.replace(/^\{[^}]+\}/g, "").trim())
      .filter(Boolean);
    const modText = mods.join(" ").toLowerCase();
    equippedItems.push({
      slot: slotName,
      name,
      baseType,
      rarity,
      mods: mods.slice(0, 12),
      hasLife: /\+\d+\s+to maximum life|increased maximum life/.test(modText),
      hasRes: /resistance|all elemental resistances/.test(modText),
      hasMoveSpeed: /increased movement speed/.test(modText),
    });
  }

  const w1 = equippedItems.find((i) => i.slot === "Weapon 1");
  const weaponName = w1 ? (w1.baseType !== w1.name ? `${w1.name} (${w1.baseType})` : w1.name) : null;

  // Extract allocated passive tree node IDs from active Spec
  const treeBlock = xml.match(/<Tree\b[^>]*>[\s\S]*?<\/Tree>/)?.[0] ?? xml;
  const treeTag = treeBlock.match(/<Tree\b[^>]*>/)?.[0] ?? "";
  const activeSpecIdx = Math.max(1, Number(attr(treeTag, "activeSpec") ?? 1) || 1);
  const specTags = [...treeBlock.matchAll(/<Spec\b[^>]*>/g)].map((x) => x[0]);
  const treeSpec = specTags[activeSpecIdx - 1] ?? specTags[0] ?? "";
  const nodesAttr = attr(treeSpec, "nodes") ?? "";
  const allocatedNodes = nodesAttr
    ? nodesAttr
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [];
  const treeNodeCount = allocatedNodes.length;

  // Detect enemy boss config
  let enemyBoss: PobSummary["enemyBoss"] = "normal";
  const cfgBlock = xml.match(/<Config\b[^>]*>[\s\S]*?<\/Config>/)?.[0] ?? "";
  const bossInput = cfgBlock.match(/<Input\b[^>]*name="enemyIsBoss"[^>]*>/)?.[0];
  if (bossInput) {
    const val = (attr(bossInput, "string") ?? "").toLowerCase();
    if (val.includes("pinnacle") || val.includes("shaper") || val.includes("sirus") || val.includes("uber")) {
      enemyBoss = "pinnacle";
    } else if (val.includes("boss") || val === "true") {
      enemyBoss = "boss";
    }
  }

  const mainSkillType = detectSkillType(mainSkill, gems, stats);

  return {
    className,
    ascendClassName,
    level,
    mainSkill,
    mainSkillType,
    weaponName,
    enemyBoss,
    treeNodeCount,
    allocatedNodes,
    gems,
    skillGroups: skillGroups.filter((g) => g.gems.length > 0),
    equippedItems,
    stats,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { code?: string };
    let raw = (body.code ?? "").trim();
    if (!raw) return NextResponse.json({ error: "Empty PoB code or link" }, { status: 400 });

    const remoteUrl = resolveRemoteUrl(raw);
    if (remoteUrl) {
      let res: Response | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          res = await fetch(remoteUrl, {
            headers: { "User-Agent": UA, Accept: "text/plain, */*" },
            cache: "no-store",
            signal: AbortSignal.timeout(30_000),
          });
          if (res.ok || res.status < 500) break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!res) {
        return NextResponse.json(
          { error: `Could not reach ${remoteUrl}: ${String((lastErr as Error)?.message ?? lastErr)}` },
          { status: 502 },
        );
      }
      if (!res.ok) {
        return NextResponse.json(
          { error: `Could not fetch ${remoteUrl} (HTTP ${res.status})` },
          { status: 502 },
        );
      }
      raw = (await res.text()).trim();
    } else if (/^https?:\/\//i.test(raw)) {
      return NextResponse.json(
        { error: "Unsupported URL. Use pobb.in, pastebin.com, poe.ninja/pob, or paste the raw PoB code." },
        { status: 400 },
      );
    }

    // URL-safe base64 -> standard base64
    const b64 = raw.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (b64.length > 800_000) {
      return NextResponse.json({ error: "PoB code too large" }, { status: 400 });
    }

    const buf = Buffer.from(b64, "base64");
    const xml = inflateSync(buf, { maxOutputLength: 15 * 1024 * 1024 }).toString("utf8");
    if (!xml.includes("<PathOfBuilding")) {
      return NextResponse.json({ error: "Not a valid Path of Building XML" }, { status: 400 });
    }

    const summary = parseXml(xml);
    return NextResponse.json({ summary });
  } catch (e) {
    return NextResponse.json(
      { error: `Invalid PoB code or link: ${String((e as Error).message ?? e)}` },
      { status: 400 },
    );
  }
}
