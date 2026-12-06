import "server-only";
import { cached } from "./cache";

const UA =
  process.env.POE_USER_AGENT ??
  "poe-builds-atlas/0.1 (personal build explorer; contact: set POE_USER_AGENT)";

const MIN = 60_000;

async function getJson<T>(url: string, timeoutMs = 30_000): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} <- ${url}`);
  return (await res.json()) as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* Leagues (official GGG API)                                          */
/* ------------------------------------------------------------------ */

export type League = {
  id: string;
  hardcore: boolean;
  ssf: boolean;
  ruthless: boolean;
  permanent: boolean;
  tradeable: boolean;
};

type GggLeague = { id: string; endAt: string | null; rules?: { id: string }[]; startAt: string };

export async function getLeagues() {
  return cached("leagues", 60 * MIN, async () => {
    const raw = await getJson<GggLeague[]>(
      "https://www.pathofexile.com/api/leagues?type=main&realm=pc",
    );
    const leagues: League[] = raw.map((l) => {
      const rules = new Set((l.rules ?? []).map((r) => r.id));
      const ssf = rules.has("NoParties");
      return {
        id: l.id,
        hardcore: rules.has("Hardcore"),
        ssf,
        ruthless: rules.has("HardMode"),
        permanent: l.endAt === null && new Date(l.startAt).getFullYear() < 2015,
        tradeable: !ssf,
      };
    });
    // Challenge leagues first, then permanent ones.
    leagues.sort((a, b) => Number(a.permanent) - Number(b.permanent));
    return leagues;
  });
}

/* ------------------------------------------------------------------ */
/* Ladder (official GGG public ladder)                                 */
/* ------------------------------------------------------------------ */

export type LadderEntry = {
  rank: number;
  name: string;
  level: number;
  cls: string;
  xp: number;
  dead: boolean;
  public: boolean;
  account: string;
  twitch?: string;
};

type GggLadder = {
  total: number;
  entries: {
    rank: number;
    dead?: boolean;
    public?: boolean;
    character: { name: string; level: number; class: string; experience: number };
    account: { name: string; twitch?: { name: string } };
  }[];
};

export const LADDER_DEPTHS = [200, 500, 1000, 2000] as const;

export async function getLadder(league: string, depth: number) {
  const d = LADDER_DEPTHS.includes(depth as (typeof LADDER_DEPTHS)[number]) ? depth : 1000;
  return cached(`ladder:${league}:${d}`, 15 * MIN, async () => {
    const entries: LadderEntry[] = [];
    let total = 0;
    for (let offset = 0; offset < d; offset += 200) {
      const url = `https://www.pathofexile.com/api/ladders?offset=${offset}&limit=200&id=${encodeURIComponent(league)}`;
      const page = await getJson<GggLadder>(url);
      total = page.total;
      for (const e of page.entries) {
        entries.push({
          rank: e.rank,
          name: e.character.name,
          level: e.character.level,
          cls: e.character.class,
          xp: e.character.experience,
          dead: !!e.dead,
          public: !!e.public,
          account: e.account.name,
          twitch: e.account.twitch?.name,
        });
      }
      if (page.entries.length < 200) break;
      await sleep(400); // be gentle with GGG
    }
    return { total, entries };
  });
}

/* ------------------------------------------------------------------ */
/* Prices: poe.ninja (public economy API) + poe.watch                  */
/* ------------------------------------------------------------------ */

export type PriceKind = "weapon" | "armour" | "accessory" | "jewel" | "flask" | "gem";

const NINJA_TYPE: Record<PriceKind, string> = {
  weapon: "UniqueWeapon",
  armour: "UniqueArmour",
  accessory: "UniqueAccessory",
  jewel: "UniqueJewel",
  flask: "UniqueFlask",
  gem: "SkillGem",
};

const WATCH_CATEGORY: Record<PriceKind, string> = {
  weapon: "weapon",
  armour: "armour",
  accessory: "accessory",
  jewel: "jewel",
  flask: "flask",
  gem: "gem",
};

export type SourcePrice = {
  chaos: number;
  divine: number;
  listings: number;
  change: number | null;
  lowConfidence?: boolean;
};

export type PriceRow = {
  key: string;
  name: string;
  baseType?: string;
  variant?: string;
  icon?: string;
  links?: number;
  gemLevel?: number;
  gemQuality?: number;
  corrupted?: boolean;
  ninja?: SourcePrice;
  watch?: SourcePrice;
};

type NinjaLine = {
  name: string;
  baseType?: string;
  variant?: string;
  icon?: string;
  links?: number;
  gemLevel?: number;
  gemQuality?: number;
  corrupted?: boolean;
  chaosValue: number;
  divineValue: number;
  listingCount?: number;
  count?: number;
  sparkLine?: { totalChange?: number; data?: (number | null)[] };
  lowConfidenceSparkLine?: { totalChange?: number };
};

type WatchItem = {
  name: string;
  frame: number;
  icon?: string;
  mean: number;
  divine: number;
  daily: number;
  change: number;
  lowConfidence: boolean;
  linkCount?: number;
  gemLevel?: number;
  gemQuality?: number;
  gemIsCorrupted?: boolean;
};

function rowKey(
  kind: PriceKind,
  name: string,
  o: { links?: number; gemLevel?: number; gemQuality?: number; corrupted?: boolean },
) {
  if (kind === "gem") return `${name}|${o.gemLevel ?? 0}|${o.gemQuality ?? 0}|${o.corrupted ? 1 : 0}`;
  return `${name}|${o.links ?? 0}`;
}

async function ninjaLines(league: string, kind: PriceKind) {
  const url = `https://poe.ninja/poe1/api/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${NINJA_TYPE[kind]}`;
  const data = await getJson<{ lines: NinjaLine[] }>(url, 45_000);
  return data.lines ?? [];
}

async function watchItems(league: string, kind: PriceKind) {
  const url = `https://api.poe.watch/get?category=${WATCH_CATEGORY[kind]}&league=${encodeURIComponent(league)}`;
  const data = await getJson<WatchItem[]>(url, 60_000);
  return Array.isArray(data) ? data : [];
}

export type PriceSet = {
  rows: PriceRow[];
  status: { ninja: string | null; watch: string | null }; // null = ok, string = error
};

export async function getPrices(league: string, kind: PriceKind) {
  return cached(`prices:${league}:${kind}`, 20 * MIN, async (): Promise<PriceSet> => {
    const [n, w] = await Promise.allSettled([ninjaLines(league, kind), watchItems(league, kind)]);
    const map = new Map<string, PriceRow & { _nl?: number; _wl?: number }>();

    if (n.status === "fulfilled") {
      for (const l of n.value) {
        const key = rowKey(kind, l.name, l);
        const listings = l.listingCount ?? l.count ?? 0;
        const prev = map.get(key);
        // Several variants can collapse into one key: keep the most-listed one.
        if (prev?._nl !== undefined && prev._nl >= listings) continue;
        map.set(key, {
          ...(prev ?? {}),
          key,
          name: l.name,
          baseType: l.baseType,
          variant: l.variant,
          icon: l.icon,
          links: l.links,
          gemLevel: l.gemLevel,
          gemQuality: l.gemQuality,
          corrupted: l.corrupted,
          ninja: {
            chaos: l.chaosValue,
            divine: l.divineValue,
            listings,
            change: l.sparkLine?.totalChange ?? null,
          },
          _nl: listings,
        });
      }
    }

    if (w.status === "fulfilled") {
      for (const it of w.value) {
        if (kind !== "gem" && it.frame !== 3) continue; // uniques only
        const links = it.linkCount && it.linkCount >= 5 ? it.linkCount : undefined;
        const corrupted = it.gemIsCorrupted;
        const key = rowKey(kind, it.name, { links, gemLevel: it.gemLevel, gemQuality: it.gemQuality, corrupted });
        const prev = map.get(key);
        if (prev?._wl !== undefined && prev._wl >= it.daily) continue;
        map.set(key, {
          key,
          name: it.name,
          icon: it.icon,
          links,
          gemLevel: it.gemLevel,
          gemQuality: it.gemQuality,
          corrupted,
          ...(prev ?? {}),
          watch: {
            chaos: it.mean,
            divine: it.divine,
            listings: it.daily,
            change: Number.isFinite(it.change) ? it.change : null,
            lowConfidence: it.lowConfidence,
          },
          _wl: it.daily,
        });
      }
    }

    const rows: PriceRow[] = [...map.values()].map(({ _nl, _wl, ...r }) => {
      void _nl;
      void _wl;
      return r;
    });
    const err = (r: PromiseSettledResult<unknown>) =>
      r.status === "rejected" ? String((r.reason as Error)?.message ?? r.reason) : null;
    if (n.status === "rejected" && w.status === "rejected") {
      throw new Error(`Both sources failed: ${err(n)} | ${err(w)}`);
    }
    return { rows, status: { ninja: err(n), watch: err(w) } };
  });
}

/* ------------------------------------------------------------------ */
/* Currency: Divine Orb value in chaos from both sources               */
/* ------------------------------------------------------------------ */

export async function getDivinePrice(league: string) {
  return cached(`divine:${league}`, 20 * MIN, async () => {
    const [n, w] = await Promise.allSettled([
      getJson<{ lines: { id: string; primaryValue: number; sparkline?: { totalChange?: number } }[] }>(
        `https://poe.ninja/poe1/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`,
      ),
      getJson<WatchItem[]>(
        `https://api.poe.watch/get?category=currency&league=${encodeURIComponent(league)}`,
      ),
    ]);
    const ninjaLine = n.status === "fulfilled" ? n.value.lines.find((l) => l.id === "divine") : undefined;
    const watchLine = w.status === "fulfilled" ? w.value.find((i) => i.name === "Divine Orb") : undefined;
    return {
      ninja: ninjaLine ? { chaos: ninjaLine.primaryValue, change: ninjaLine.sparkline?.totalChange ?? null } : null,
      watch: watchLine ? { chaos: watchLine.mean, change: watchLine.change } : null,
    };
  });
}
