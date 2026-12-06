import "server-only";
import { cached } from "./cache";

const TREE_URL =
  "https://raw.githubusercontent.com/grindinggear/skilltree-export/master/data.json";

type RawNode = {
  skill?: number;
  name?: string;
  stats?: string[];
  group?: number;
  orbit?: number;
  orbitIndex?: number;
  isNotable?: boolean;
  isKeystone?: boolean;
  isMastery?: boolean;
  isProxy?: boolean;
  isBlighted?: boolean;
  isJewelSocket?: boolean;
  isMultipleChoiceOption?: boolean;
  ascendancyName?: string;
  classStartIndex?: number;
  expansionJewel?: unknown;
  out?: string[];
  in?: string[];
};

type RawGroup = { x: number; y: number };
type RawConstants = { orbitRadii: number[]; skillsPerOrbit: number[] };

const ANGLES_16 = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
const ANGLES_40 = [
  0, 10, 20, 30, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 135, 140, 150, 160, 170,
  180, 190, 200, 210, 220, 225, 230, 240, 250, 260, 270, 280, 290, 300, 310, 315, 320, 330, 340, 350,
];

function nodeAngleRad(orbitIndex: number, skillsInOrbit: number): number {
  if (skillsInOrbit === 16) {
    const deg = ANGLES_16[orbitIndex % 16] ?? 0;
    return (deg * Math.PI) / 180;
  }
  if (skillsInOrbit === 40) {
    const deg = ANGLES_40[orbitIndex % 40] ?? 0;
    return (deg * Math.PI) / 180;
  }
  return (2 * Math.PI * orbitIndex) / Math.max(1, skillsInOrbit);
}

export type TreeNodeInfo = {
  id: number;
  name: string;
  stats: string[];
  isNotable: boolean;
  isKeystone: boolean;
};

export type LayoutNode = {
  id: number;
  name: string;
  x: number;
  y: number;
  kind: "small" | "notable" | "keystone" | "jewel";
  stats: string[];
};

export type CompactTreeLayout = {
  nodes: LayoutNode[];
  edges: [number, number][];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
};

type TreeGraph = {
  nodes: Map<number, TreeNodeInfo>;
  adj: Map<number, number[]>;
  allNamed: Map<number, TreeNodeInfo>;
  layout: CompactTreeLayout;
};

async function getTreeGraph(): Promise<TreeGraph> {
  const { value } = await cached("ggg-skilltree-graph-v2", 24 * 60 * 60_000, async () => {
    const res = await fetch(TREE_URL, {
      headers: { "User-Agent": "PoEBuildAtlas/0.1 (contact: local-dev)" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Skilltree fetch failed: ${res.status}`);
    const data = (await res.json()) as {
      nodes: Record<string, RawNode>;
      groups: Record<string, RawGroup>;
      constants: RawConstants;
    };

    const radii = data.constants?.orbitRadii ?? [0, 82, 162, 335, 493, 662, 846];
    const perOrbit = data.constants?.skillsPerOrbit ?? [1, 6, 16, 16, 40, 72, 72];

    const nodes = new Map<number, TreeNodeInfo>();
    const allNamed = new Map<number, TreeNodeInfo>();
    const adj = new Map<number, number[]>();
    const layoutNodes: LayoutNode[] = [];
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;

    for (const [key, raw] of Object.entries(data.nodes)) {
      const id = Number(raw.skill ?? key);
      if (!Number.isFinite(id) || !raw.name) continue;

      const info: TreeNodeInfo = {
        id,
        name: raw.name,
        stats: raw.stats ?? [],
        isNotable: !!raw.isNotable,
        isKeystone: !!raw.isKeystone,
      };
      allNamed.set(id, info);

      // Only include main passive tree traversable nodes
      if (
        raw.isMastery ||
        raw.isProxy ||
        raw.isBlighted ||
        raw.isMultipleChoiceOption ||
        raw.ascendancyName ||
        raw.classStartIndex !== undefined ||
        raw.expansionJewel
      ) {
        continue;
      }
      nodes.set(id, info);
      adj.set(id, []);

      // Compute exact (x, y) position
      const grp = raw.group !== undefined ? data.groups?.[String(raw.group)] : undefined;
      if (grp) {
        const orbit = raw.orbit ?? 0;
        const orbitIdx = raw.orbitIndex ?? 0;
        const r = radii[orbit] ?? 0;
        const ang = nodeAngleRad(orbitIdx, perOrbit[orbit] ?? 1);
        const x = Math.round(grp.x + r * Math.sin(ang));
        const y = Math.round(grp.y - r * Math.cos(ang));
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const kind: LayoutNode["kind"] = raw.isKeystone
          ? "keystone"
          : raw.isNotable
            ? "notable"
            : raw.isJewelSocket
              ? "jewel"
              : "small";
        layoutNodes.push({ id, name: raw.name, x, y, kind, stats: raw.stats ?? [] });
      }
    }

    // Build undirected adjacency list + unique edge list
    const edgeSet = new Set<string>();
    const edges: [number, number][] = [];
    const layoutIds = new Set(layoutNodes.map((n) => n.id));

    for (const [key, raw] of Object.entries(data.nodes)) {
      const id = Number(raw.skill ?? key);
      if (!nodes.has(id)) continue;
      const list = adj.get(id)!;
      for (const nbStr of [...(raw.out ?? []), ...(raw.in ?? [])]) {
        const nb = Number(nbStr);
        if (nodes.has(nb) && nb !== id && !list.includes(nb)) {
          list.push(nb);
          if (layoutIds.has(id) && layoutIds.has(nb)) {
            const a = Math.min(id, nb);
            const b = Math.max(id, nb);
            const ek = `${a}:${b}`;
            if (!edgeSet.has(ek)) {
              edgeSet.add(ek);
              edges.push([a, b]);
            }
          }
        }
      }
    }

    return {
      nodes,
      adj,
      allNamed,
      layout: {
        nodes: layoutNodes,
        edges,
        bounds: {
          minX: Number.isFinite(minX) ? minX : -12000,
          maxX: Number.isFinite(maxX) ? maxX : 12000,
          minY: Number.isFinite(minY) ? minY : -10000,
          maxY: Number.isFinite(maxY) ? maxY : 10000,
        },
      },
    };
  });
  return value;
}

export async function getCompactTreeLayout(): Promise<CompactTreeLayout> {
  const g = await getTreeGraph();
  return g.layout;
}

export type PlanFocus = "balanced" | "damage" | "defence" | "resistances";

export type PlanRequest = {
  allocatedNodes: number[];
  level: number;
  className: string;
  mainSkill: string;
  mainSkillType: "attack" | "spell";
  element: "cold" | "lightning" | "fire" | "chaos" | "phys";
  isMine: boolean;
  isTrap: boolean;
  isBow: boolean;
  isMelee: boolean;
  lifeInc: number;
  es: number;
  missingElemRes: number;
  suppress: number;
  crit: number;
  hitChance: number;
  focus?: PlanFocus;
};

export type PathReasonTag =
  | "life"
  | "damage"
  | "resistances"
  | "suppression"
  | "crit"
  | "reservation";

export type TreePathStep = {
  step: number;
  fromLevel: number;
  toLevel: number;
  pointsCost: number;
  reasonTag: PathReasonTag;
  target: TreeNodeInfo;
  path: TreeNodeInfo[];
};

export type TreePlanResult = {
  allocatedNotables: TreeNodeInfo[];
  steps: TreePathStep[];
  totalPlannedPoints: number;
};

function scoreNotable(
  node: TreeNodeInfo,
  req: PlanRequest,
): { score: number; tag: PathReasonTag } {
  const txt = `${node.name} ${node.stats.join(" ")}`.toLowerCase();
  const focus = req.focus ?? "balanced";
  const isES = req.es >= 1500;
  const isRightSide = ["Ranger", "Shadow", "Duelist"].includes(req.className);

  // Hard filter out irrelevant archetypes
  if (
    txt.includes("minion") ||
    txt.includes("totem") ||
    txt.includes("brand") ||
    txt.includes("warcry") ||
    txt.includes("channeling") ||
    txt.includes("flask")
  ) {
    return { score: 0, tag: "damage" };
  }
  if (req.mainSkillType === "spell" || req.isMine || req.isTrap) {
    if (
      /\b(sword|axe|mace|claw|dagger|bow|staff|melee|wand attack|attack damage|attack speed|bleeding|impale)\b/.test(
        txt,
      ) &&
      !txt.includes("spell") &&
      !txt.includes("mine") &&
      !txt.includes("trap")
    ) {
      return { score: 0, tag: "damage" };
    }
  }
  if (!req.isMine && txt.includes("mine")) return { score: 0, tag: "damage" };
  if (!req.isTrap && txt.includes("trap") && !txt.includes("mine")) return { score: 0, tag: "damage" };
  if (req.isMine && txt.includes("leech")) return { score: 0, tag: "damage" };

  // Element mismatch filter
  const elemWords: Record<PlanRequest["element"], string[]> = {
    cold: ["fire", "lightning", "chaos", "poison", "bleed", "ignite", "physical"],
    lightning: ["fire", "cold", "chaos", "poison", "bleed", "ignite", "physical"],
    fire: ["cold", "lightning", "chaos", "poison", "bleed", "physical"],
    chaos: ["fire", "cold", "lightning", "ignite", "physical"],
    phys: ["fire", "cold", "lightning", "chaos", "ignite"],
  };
  const hasOwnElem =
    (req.element === "cold" && txt.includes("cold")) ||
    (req.element === "lightning" && txt.includes("lightning")) ||
    (req.element === "fire" && txt.includes("fire")) ||
    (req.element === "chaos" && (txt.includes("chaos") || txt.includes("poison"))) ||
    (req.element === "phys" && txt.includes("physical"));

  if (
    !hasOwnElem &&
    !txt.includes("elemental") &&
    !txt.includes("maximum life") &&
    !txt.includes("suppress") &&
    !txt.includes("reservation") &&
    elemWords[req.element].some((w) => txt.includes(`${w} damage`))
  ) {
    return { score: 0, tag: "damage" };
  }

  let lifeScore = 0;
  let resScore = 0;
  let dmgScore = 0;
  let supScore = 0;
  let critScore = 0;
  let reservScore = 0;

  // 1. Life / ES
  if (!isES && txt.includes("increased maximum life")) {
    const targetInc = req.level < 68 ? 95 : 130;
    const deficit = Math.max(0, targetInc - req.lifeInc);
    lifeScore += 42 + deficit * 0.45;
  } else if (isES && txt.includes("increased maximum energy shield")) {
    lifeScore += 55;
  }

  // 2. Resistances
  if (req.missingElemRes > 0) {
    if (txt.includes("all elemental resistances")) resScore += 38 + Math.min(35, req.missingElemRes);
    else if (txt.includes("resistance") && !txt.includes("chaos")) resScore += 22;
  }

  // 3. Archetype Damage
  if (req.isMine && (txt.includes("mine") || txt.includes("mine throwing speed"))) {
    dmgScore += txt.includes("throwing speed") || txt.includes("detonation") ? 65 : 52;
  }
  if (req.isTrap && (txt.includes("trap") || txt.includes("trap throwing speed"))) {
    dmgScore += 55;
  }
  if (hasOwnElem && (txt.includes("damage") || txt.includes("penetrates"))) {
    dmgScore += txt.includes("penetrates") ? 58 : 42;
  }
  if (req.element !== "phys" && req.element !== "chaos" && txt.includes("elemental damage")) {
    dmgScore += 32;
  }
  if (req.mainSkillType === "spell" && (txt.includes("spell damage") || txt.includes("cast speed"))) {
    dmgScore += 34;
  }
  if (req.isBow && (txt.includes("bow") || txt.includes("projectile"))) {
    dmgScore += 48;
  }
  if (req.isMelee && (txt.includes("melee") || txt.includes("attack speed"))) {
    dmgScore += 42;
  }
  if (req.mainSkillType === "attack" && req.hitChance < 98 && txt.includes("accuracy")) {
    dmgScore += 45;
  }

  // 4. Crit (weighted higher from Lv 50+)
  if (txt.includes("critical strike multiplier") || txt.includes("critical strike chance")) {
    const critWeight = req.level >= 55 ? 1 : 0.65;
    if (txt.includes("critical strike multiplier")) critScore += 42 * critWeight;
    if (txt.includes("critical strike chance")) critScore += 24 * critWeight;
  }

  // 5. Spell Suppression (right-side classes, especially Lv 60+)
  if (isRightSide && req.suppress < 95 && txt.includes("suppress spell damage")) {
    supScore += req.level >= 65 ? 60 : req.level >= 52 ? 32 : 12;
  }

  // 6. Mana Reservation Efficiency
  if (txt.includes("mana reservation efficiency")) {
    reservScore += req.level >= 50 ? 48 : 25;
  }

  // Apply user focus multipliers
  if (focus === "damage") {
    dmgScore *= 1.6;
    critScore *= 1.4;
    lifeScore *= 0.6;
    supScore *= 0.5;
  } else if (focus === "defence") {
    lifeScore *= 1.7;
    supScore *= 1.6;
    resScore *= 1.3;
    dmgScore *= 0.5;
    critScore *= 0.4;
  } else if (focus === "resistances") {
    resScore *= 2.4;
    lifeScore *= 1.1;
  }

  const buckets: { tag: PathReasonTag; val: number }[] = [
    { tag: "life", val: lifeScore },
    { tag: "resistances", val: resScore },
    { tag: "damage", val: dmgScore },
    { tag: "suppression", val: supScore },
    { tag: "crit", val: critScore },
    { tag: "reservation", val: reservScore },
  ];
  buckets.sort((a, b) => b.val - a.val);
  const total = lifeScore + resScore + dmgScore + supScore + critScore + reservScore;
  return { score: total, tag: buckets[0].tag };
}

function multiSourceBfs(
  startSet: Set<number>,
  adj: Map<number, number[]>,
  maxDepth: number,
): { dist: Map<number, number>; parent: Map<number, number> } {
  const dist = new Map<number, number>();
  const parent = new Map<number, number>();
  const queue: number[] = [];

  for (const id of startSet) {
    if (!adj.has(id)) continue;
    dist.set(id, 0);
    queue.push(id);
  }

  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    const du = dist.get(u)!;
    if (du >= maxDepth) continue;
    for (const v of adj.get(u) ?? []) {
      if (!dist.has(v)) {
        dist.set(v, du + 1);
        parent.set(v, u);
        queue.push(v);
      }
    }
  }
  return { dist, parent };
}

export async function planPassiveTreePath(req: PlanRequest): Promise<TreePlanResult> {
  const graph = await getTreeGraph();
  const virtualAlloc = new Set<number>(req.allocatedNodes);

  const allocatedNotables: TreeNodeInfo[] = [];
  for (const id of req.allocatedNodes) {
    const n = graph.allNamed.get(id);
    if (n && (n.isNotable || n.isKeystone)) {
      allocatedNotables.push(n);
    }
  }

  const steps: TreePathStep[] = [];
  let curLevel = req.level;
  let totalPlannedPoints = 0;
  const MAX_STEPS = 7;
  const MAX_POINTS = 24;

  // Dynamic copy of request so after taking a Life or Res notable, priorities rebalance naturally
  const dynReq: PlanRequest = { ...req };

  for (let stepIdx = 1; stepIdx <= MAX_STEPS && totalPlannedPoints < MAX_POINTS; stepIdx++) {
    const { dist, parent } = multiSourceBfs(virtualAlloc, graph.adj, 10);

    let bestNode: TreeNodeInfo | null = null;
    let bestEfficiency = 0;
    let bestTag: PathReasonTag = "damage";
    let bestCost = 0;

    for (const [id, d] of dist.entries()) {
      if (d <= 0) continue;
      const node = graph.nodes.get(id);
      if (!node || !node.isNotable) continue;
      const { score, tag } = scoreNotable(node, dynReq);
      if (score <= 0) continue;
      const eff = score / Math.pow(d, 1.15);
      if (eff > bestEfficiency) {
        bestEfficiency = eff;
        bestNode = node;
        bestTag = tag;
        bestCost = d;
      }
    }

    if (!bestNode) break;

    // Reconstruct path from current tree to bestNode
    const revPath: TreeNodeInfo[] = [];
    let curr: number | undefined = bestNode.id;
    while (curr !== undefined && !virtualAlloc.has(curr)) {
      const info = graph.nodes.get(curr);
      if (info) revPath.push(info);
      curr = parent.get(curr);
    }
    const path = revPath.reverse();
    if (path.length === 0) break;

    for (const p of path) virtualAlloc.add(p.id);

    const fromLevel = curLevel + 1;
    const toLevel = Math.min(100, curLevel + path.length);
    curLevel = toLevel;
    totalPlannedPoints += path.length;

    // Rebalance dynamic deficits so we don't pick 7 life nodes in a row
    if (bestTag === "life") dynReq.lifeInc += 18;
    if (bestTag === "resistances") dynReq.missingElemRes = Math.max(0, dynReq.missingElemRes - 25);
    if (bestTag === "suppression") dynReq.suppress += 18;

    steps.push({
      step: stepIdx,
      fromLevel,
      toLevel,
      pointsCost: bestCost,
      reasonTag: bestTag,
      target: bestNode,
      path,
    });
  }

  return { allocatedNotables, steps, totalPlannedPoints };
}
