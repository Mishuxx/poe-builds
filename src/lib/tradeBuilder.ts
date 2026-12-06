// Official PoE 1 Trade search query builder (pathofexile.com/trade/search/<league>?q=...)
// All stat IDs verified against https://www.pathofexile.com/api/trade/data/stats

export type ItemCategory =
  | "armour.helmet"
  | "armour.chest"
  | "armour.gloves"
  | "armour.boots"
  | "armour.shield"
  | "accessory.ring"
  | "accessory.amulet"
  | "accessory.belt"
  | "weapon.wand"
  | "weapon.sceptre"
  | "weapon.bow"
  | "weapon.onemelee"
  | "weapon.twomelee"
  | "weapon.caster"
  | "gem";

export const ITEM_CATEGORIES: { id: ItemCategory; es: string; en: string }[] = [
  { id: "armour.chest", es: "Body Armour (Pechera)", en: "Body Armour" },
  { id: "armour.helmet", es: "Helmet (Casco)", en: "Helmet" },
  { id: "armour.gloves", es: "Gloves (Guantes)", en: "Gloves" },
  { id: "armour.boots", es: "Boots (Botas)", en: "Boots" },
  { id: "armour.shield", es: "Shield (Escudo)", en: "Shield" },
  { id: "accessory.ring", es: "Ring (Anillo)", en: "Ring" },
  { id: "accessory.amulet", es: "Amulet (Amuleto)", en: "Amulet" },
  { id: "accessory.belt", es: "Belt (Cinturón)", en: "Belt" },
  { id: "weapon.wand", es: "Wand (Varita)", en: "Wand" },
  { id: "weapon.sceptre", es: "Sceptre (Cetro)", en: "Sceptre" },
  { id: "weapon.caster", es: "Arma de Caster", en: "Caster Weapon" },
  { id: "weapon.bow", es: "Bow (Arco)", en: "Bow" },
  { id: "weapon.onemelee", es: "Arma 1H Melee", en: "1H Melee Weapon" },
  { id: "weapon.twomelee", es: "Arma 2H Melee", en: "2H Melee Weapon" },
];

export const TRADE_STATS = {
  life: { id: "pseudo.pseudo_total_life", es: "Vida máxima total", en: "Total Maximum Life" },
  elemRes: { id: "pseudo.pseudo_total_elemental_resistance", es: "Res. Elemental total %", en: "Total Elemental Res %" },
  fireRes: { id: "pseudo.pseudo_total_fire_resistance", es: "Res. Fuego total %", en: "Total Fire Res %" },
  coldRes: { id: "pseudo.pseudo_total_cold_resistance", es: "Res. Frío total %", en: "Total Cold Res %" },
  lightRes: { id: "pseudo.pseudo_total_lightning_resistance", es: "Res. Rayo total %", en: "Total Lightning Res %" },
  chaosRes: { id: "pseudo.pseudo_total_chaos_resistance", es: "Res. Caos total %", en: "Total Chaos Res %" },
  moveSpeed: { id: "pseudo.pseudo_increased_movement_speed", es: "Movement Speed %", en: "Movement Speed %" },
  suppress: { id: "explicit.stat_3680664274", es: "Spell Suppression %", en: "Spell Suppression %" },
  spellDmg: { id: "pseudo.pseudo_increased_spell_damage", es: "% Spell Damage", en: "% Spell Damage" },
  addsColdSpell: { id: "pseudo.pseudo_adds_cold_damage_to_spells", es: "Daño Frío plano a Spells", en: "Flat Cold to Spells" },
  addsLightSpell: { id: "pseudo.pseudo_adds_lightning_damage_to_spells", es: "Daño Rayo plano a Spells", en: "Flat Lightning to Spells" },
  addsFireSpell: { id: "pseudo.pseudo_adds_fire_damage_to_spells", es: "Daño Fuego plano a Spells", en: "Flat Fire to Spells" },
  plusAllSpell: { id: "explicit.stat_124131830", es: "+Nivel Gemas Spell", en: "+Level All Spell Gems" },
  plusColdSpell: { id: "explicit.stat_2254480358", es: "+Nivel Gemas Cold Spell", en: "+Level Cold Spell Gems" },
  plusLightSpell: { id: "explicit.stat_1545858329", es: "+Nivel Gemas Lightning Spell", en: "+Level Lightning Spell Gems" },
  plusFireSpell: { id: "explicit.stat_591105508", es: "+Nivel Gemas Fire Spell", en: "+Level Fire Spell Gems" },
  plusPhysSpell: { id: "explicit.stat_1600707273", es: "+Nivel Gemas Phys Spell", en: "+Level Phys Spell Gems" },
  plusColdSkill: { id: "explicit.stat_1078455967", es: "+Nivel Gemas Cold", en: "+Level Cold Skill Gems" },
  plusLightSkill: { id: "explicit.stat_1147690586", es: "+Nivel Gemas Lightning", en: "+Level Lightning Skill Gems" },
  plusFireSkill: { id: "explicit.stat_599749213", es: "+Nivel Gemas Fire", en: "+Level Fire Skill Gems" },
  plusChaosSkill: { id: "explicit.stat_67169579", es: "+Nivel Gemas Chaos", en: "+Level Chaos Skill Gems" },
  plusPhysSkill: { id: "explicit.stat_619213329", es: "+Nivel Gemas Phys", en: "+Level Phys Skill Gems" },
  mineSpeed: { id: "explicit.stat_1896971621", es: "% Mine Throwing Speed", en: "% Mine Throwing Speed" },
  trapSpeed: { id: "explicit.stat_118398748", es: "% Trap Throwing Speed", en: "% Trap Throwing Speed" },
  critMulti: { id: "explicit.stat_3556824919", es: "+% Global Crit Multiplier", en: "+% Global Crit Multiplier" },
  accuracy: { id: "explicit.stat_803737631", es: "+Accuracy Rating", en: "+Accuracy Rating" },
  attackSpeed: { id: "pseudo.pseudo_total_attack_speed", es: "% Attack Speed", en: "% Attack Speed" },
  castSpeed: { id: "pseudo.pseudo_total_cast_speed", es: "% Cast Speed", en: "% Cast Speed" },
} as const;

export type TradeStatKey = keyof typeof TRADE_STATS;

export type TradeStatFilter = {
  statKey: TradeStatKey;
  min: number;
  enabled: boolean;
};

export type TradeStatusOption = "securable" | "available" | "online";

export type TradeSearchSpec = {
  id: string;
  label: string;
  category: ItemCategory;
  status?: TradeStatusOption;
  maxReqLevel?: number;
  minLinks?: number;
  minSockets?: number;
  colors?: { r?: number; g?: number; b?: number };
  minEdps?: number;
  minPdps?: number;
  maxChaos?: number;
  gemName?: string; // for direct gem searches
  stats: TradeStatFilter[];
};

export function slotToCategory(slot: string): ItemCategory {
  const s = slot.toLowerCase();
  if (s.includes("helmet")) return "armour.helmet";
  if (s.includes("body")) return "armour.chest";
  if (s.includes("gloves")) return "armour.gloves";
  if (s.includes("boots")) return "armour.boots";
  if (s.includes("shield") || s.includes("weapon 2")) return "armour.shield";
  if (s.includes("ring")) return "accessory.ring";
  if (s.includes("amulet")) return "accessory.amulet";
  if (s.includes("belt")) return "accessory.belt";
  return "weapon.wand";
}

export function buildTradeSearchUrl(league: string, spec: TradeSearchSpec): string {
  const filters: Record<string, unknown> = {};
  const statusOption: TradeStatusOption = spec.status ?? "securable";

  if (spec.gemName) {
    const query = {
      query: {
        status: { option: statusOption },
        type: spec.gemName,
        filters: spec.maxChaos
          ? { trade_filters: { filters: { price: { max: spec.maxChaos, option: "chaos" } } } }
          : undefined,
      },
      sort: { price: "asc" },
    };
    return `https://www.pathofexile.com/trade/search/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`;
  }

  filters.type_filters = {
    filters: {
      category: { option: spec.category },
    },
  };

  if (spec.maxReqLevel && spec.maxReqLevel > 0 && spec.maxReqLevel < 100) {
    filters.req_filters = {
      filters: {
        lvl: { max: spec.maxReqLevel },
      },
    };
  }

  const socketFilters: Record<string, unknown> = {};
  if (spec.minLinks && spec.minLinks >= 2) {
    socketFilters.links = {
      min: spec.minLinks,
      ...(spec.colors?.r ? { r: spec.colors.r } : {}),
      ...(spec.colors?.g ? { g: spec.colors.g } : {}),
      ...(spec.colors?.b ? { b: spec.colors.b } : {}),
    };
  } else if (spec.minSockets && spec.minSockets >= 2) {
    socketFilters.sockets = { min: spec.minSockets };
  }
  if (Object.keys(socketFilters).length > 0) {
    filters.socket_filters = { filters: socketFilters };
  }

  const weaponFilters: Record<string, unknown> = {};
  if (spec.minEdps && spec.minEdps > 0) weaponFilters.edps = { min: spec.minEdps };
  if (spec.minPdps && spec.minPdps > 0) weaponFilters.pdps = { min: spec.minPdps };
  if (Object.keys(weaponFilters).length > 0) {
    filters.weapon_filters = { filters: weaponFilters };
  }

  if (spec.maxChaos && spec.maxChaos > 0) {
    filters.trade_filters = {
      filters: {
        price: { max: spec.maxChaos, option: "chaos" },
      },
    };
  }

  const statFilters = spec.stats
    .filter((s) => s.enabled)
    .map((s) => ({
      id: TRADE_STATS[s.statKey].id,
      value: s.min > 0 ? { min: s.min } : {},
      disabled: false,
    }));

  const query = {
    query: {
      status: { option: statusOption },
      stats: [{ type: "and", filters: statFilters }],
      filters,
    },
    sort: { price: "asc" },
  };

  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`;
}
