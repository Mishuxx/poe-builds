// PoE 1 base classes and their ascendancies.
export const BASE_CLASSES = [
  "Marauder",
  "Duelist",
  "Ranger",
  "Shadow",
  "Witch",
  "Templar",
  "Scion",
] as const;

export type BaseClass = (typeof BASE_CLASSES)[number] | "Other";

const ASCENDANCY_TO_BASE: Record<string, BaseClass> = {
  Juggernaut: "Marauder",
  Berserker: "Marauder",
  Chieftain: "Marauder",
  Slayer: "Duelist",
  Gladiator: "Duelist",
  Champion: "Duelist",
  Deadeye: "Ranger",
  Raider: "Ranger",
  Warden: "Ranger",
  Pathfinder: "Ranger",
  Assassin: "Shadow",
  Saboteur: "Shadow",
  Trickster: "Shadow",
  Necromancer: "Witch",
  Elementalist: "Witch",
  Occultist: "Witch",
  Inquisitor: "Templar",
  Hierophant: "Templar",
  Guardian: "Templar",
  Ascendant: "Scion",
  Reliquarian: "Scion",
};

export function baseClassOf(cls: string): BaseClass {
  if ((BASE_CLASSES as readonly string[]).includes(cls)) return cls as BaseClass;
  return ASCENDANCY_TO_BASE[cls] ?? "Other";
}

export function isAscended(cls: string) {
  return !(BASE_CLASSES as readonly string[]).includes(cls);
}

export const BASE_COLORS: Record<BaseClass, string> = {
  Marauder: "#c0392b",
  Duelist: "#d68910",
  Ranger: "#27ae60",
  Shadow: "#16a085",
  Witch: "#2e86c1",
  Templar: "#8e44ad",
  Scion: "#d4ac0d",
  Other: "#7f8c8d",
};
