// Parser for Path of Exile 1 Ctrl+C clipboard item text.
// 100% ToS-compliant: operates solely on standard clipboard text copied by the player.

export type ParsedPoeItem = {
  itemClass: string;
  rarity: "Unique" | "Rare" | "Magic" | "Normal" | "Gem" | "Currency" | "Divination Card" | "Unknown";
  name: string;
  baseType: string;
  itemLevel: number | null;
  links: number;
  sockets: string | null;
  gemLevel: number | null;
  gemQuality: number | null;
  corrupted: boolean;
  priceKind: "weapon" | "armour" | "accessory" | "jewel" | "flask" | "gem" | null;
  summary: {
    life: number;
    fireRes: number;
    coldRes: number;
    lightRes: number;
    chaosRes: number;
    totalElemRes: number;
    moveSpeed: number;
    suppress: number;
    plusGems: number;
  };
  mods: string[];
};

function detectPriceKind(itemClass: string, rarity: ParsedPoeItem["rarity"]): ParsedPoeItem["priceKind"] {
  const c = itemClass.toLowerCase();
  if (rarity === "Gem" || c.includes("gem")) return "gem";
  if (c.includes("flask")) return "flask";
  if (c.includes("jewel")) return "jewel";
  if (c.includes("ring") || c.includes("amulet") || c.includes("belt")) return "accessory";
  if (
    c.includes("body") ||
    c.includes("helmet") ||
    c.includes("glove") ||
    c.includes("boot") ||
    c.includes("shield") ||
    c.includes("quiver")
  ) {
    return "armour";
  }
  if (
    c.includes("bow") ||
    c.includes("wand") ||
    c.includes("sceptre") ||
    c.includes("staff") ||
    c.includes("staves") ||
    c.includes("sword") ||
    c.includes("axe") ||
    c.includes("mace") ||
    c.includes("dagger") ||
    c.includes("claw")
  ) {
    return "weapon";
  }
  return null;
}

function parseMaxLinks(socketsStr: string): number {
  let best = 0;
  for (const grp of socketsStr.trim().split(/\s+/)) {
    const count = grp.split("-").filter(Boolean).length;
    if (count > best) best = count;
  }
  return best;
}

export function parsePoeClipboardItem(raw: string): ParsedPoeItem | null {
  const text = raw.replace(/\r\n/g, "\n").trim();
  if (!text.includes("Rarity:") && !text.includes("Item Class:")) return null;

  const sections = text
    .split(/\n-{5,}\n/)
    .map((s) => s.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((s) => s.length > 0);

  if (sections.length === 0) return null;

  const header = sections[0];
  const classLine = header.find((l) => l.startsWith("Item Class:")) ?? "";
  const rarityLine = header.find((l) => l.startsWith("Rarity:")) ?? "";
  const itemClass = classLine.replace("Item Class:", "").trim();
  const rarityRaw = rarityLine.replace("Rarity:", "").trim();

  const validRarities = ["Unique", "Rare", "Magic", "Normal", "Gem", "Currency", "Divination Card"] as const;
  const rarity =
    (validRarities.find((r) => r.toLowerCase() === rarityRaw.toLowerCase()) as ParsedPoeItem["rarity"]) ??
    "Unknown";

  const titleLines = header.filter((l) => !l.startsWith("Item Class:") && !l.startsWith("Rarity:"));
  const name = titleLines[0] ?? "Unknown Item";
  const baseType = titleLines[1] ?? name;

  const allLines = sections.flat();
  const ilvlMatch = allLines.join("\n").match(/^Item Level:\s*(\d+)/m);
  const itemLevel = ilvlMatch ? Number(ilvlMatch[1]) : null;

  const sockMatch = allLines.join("\n").match(/^Sockets:\s*(.+)$/m);
  const sockets = sockMatch ? sockMatch[1].trim() : null;
  const links = sockets ? parseMaxLinks(sockets) : 0;

  const gemLvMatch = rarity === "Gem" ? allLines.join("\n").match(/^Level:\s*(\d+)/m) : null;
  const gemLevel = gemLvMatch ? Number(gemLvMatch[1]) : null;
  const qualMatch = allLines.join("\n").match(/^Quality:\s*\+?(\d+)%/m);
  const gemQuality = qualMatch ? Number(qualMatch[1]) : null;
  const corrupted = allLines.some((l) => l === "Corrupted");

  // Collect explicit/implicit mod lines (skip metadata sections)
  const mods: string[] = [];
  for (let i = 1; i < sections.length; i++) {
    const sec = sections[i];
    if (
      sec.some((l) =>
        /^(Item Level:|Requirements:|Sockets:|Note:|Unidentified|Corrupted|Mirrored|Place into an allocated)/i.test(l),
      )
    ) {
      continue;
    }
    for (const l of sec) {
      if (!/^(Armour:|Evasion|Energy Shield:|Quality:|Physical Damage:|Elemental Damage:|Critical Strike|Attacks per Second:|Weapon Range:|Chance to Block:|Level:|Cost:|Cast Time:|Experience:|Radius:)/i.test(l)) {
        mods.push(l);
      }
    }
  }

  let life = 0,
    fireRes = 0,
    coldRes = 0,
    lightRes = 0,
    chaosRes = 0,
    moveSpeed = 0,
    suppress = 0,
    plusGems = 0;

  for (const m of mods) {
    const lifeM = m.match(/^\+(\d+)\s+to maximum Life/i);
    if (lifeM) life += Number(lifeM[1]);

    const allResM = m.match(/^\+(\d+)%\s+to all Elemental Resistances/i);
    if (allResM) {
      const v = Number(allResM[1]);
      fireRes += v;
      coldRes += v;
      lightRes += v;
    }

    const fireM = m.match(/^\+(\d+)%\s+to Fire(?:\s+and\s+(Cold|Lightning|Chaos))?\s+Resistance/i);
    if (fireM) {
      const v = Number(fireM[1]);
      fireRes += v;
      if (fireM[2]?.toLowerCase() === "cold") coldRes += v;
      if (fireM[2]?.toLowerCase() === "lightning") lightRes += v;
      if (fireM[2]?.toLowerCase() === "chaos") chaosRes += v;
    }

    const coldM = m.match(/^\+(\d+)%\s+to Cold(?:\s+and\s+(Lightning|Chaos))?\s+Resistance/i);
    if (coldM) {
      const v = Number(coldM[1]);
      coldRes += v;
      if (coldM[2]?.toLowerCase() === "lightning") lightRes += v;
      if (coldM[2]?.toLowerCase() === "chaos") chaosRes += v;
    }

    const lightM = m.match(/^\+(\d+)%\s+to Lightning(?:\s+and\s+Chaos)?\s+Resistance/i);
    if (lightM) {
      const v = Number(lightM[1]);
      lightRes += v;
      if (/chaos/i.test(m)) chaosRes += v;
    }

    const chaosM = m.match(/^\+(\d+)%\s+to Chaos Resistance/i);
    if (chaosM) chaosRes += Number(chaosM[1]);

    const msM = m.match(/^(\d+)%\s+increased Movement Speed/i);
    if (msM) moveSpeed += Number(msM[1]);

    const supM = m.match(/^\+(\d+)%\s+chance to Suppress Spell Damage/i);
    if (supM) suppress += Number(supM[1]);

    const gemM = m.match(/^\+(\d+)\s+to Level of all/i);
    if (gemM) plusGems += Number(gemM[1]);
  }

  return {
    itemClass,
    rarity,
    name,
    baseType,
    itemLevel,
    links,
    sockets,
    gemLevel,
    gemQuality,
    corrupted,
    priceKind: detectPriceKind(itemClass, rarity),
    summary: {
      life,
      fireRes,
      coldRes,
      lightRes,
      chaosRes,
      totalElemRes: fireRes + coldRes + lightRes,
      moveSpeed,
      suppress,
      plusGems,
    },
    mods: mods.slice(0, 10),
  };
}
