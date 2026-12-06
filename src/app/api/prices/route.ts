import { NextRequest, NextResponse } from "next/server";
import { getPrices, type PriceKind, type PriceRow } from "@/lib/sources";

const KINDS: PriceKind[] = ["weapon", "armour", "accessory", "jewel", "flask", "gem"];

function primary(r: PriceRow) {
  return r.ninja?.chaos ?? r.watch?.chaos ?? 0;
}
function diffPct(r: PriceRow) {
  if (!r.ninja || !r.watch || !r.ninja.chaos) return null;
  return ((r.watch.chaos - r.ninja.chaos) / r.ninja.chaos) * 100;
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const league = p.get("league");
  const kind = (p.get("kind") ?? "weapon") as PriceKind;
  if (!league) return NextResponse.json({ error: "league required" }, { status: 400 });
  if (!KINDS.includes(kind)) return NextResponse.json({ error: "bad kind" }, { status: 400 });

  const q = (p.get("q") ?? "").trim().toLowerCase();
  const sort = p.get("sort") ?? "price"; // price | ninja | watch | diff | name | listings
  const dir = p.get("dir") === "asc" ? 1 : -1;
  const page = Math.max(0, Number(p.get("page") ?? 0));
  const pageSize = Math.min(200, Math.max(10, Number(p.get("pageSize") ?? 50)));
  const minListings = Number(p.get("minListings") ?? 0);
  const both = p.get("both") === "1";
  const minLevel = p.get("gemLevel") ? Number(p.get("gemLevel")) : null;
  const corrupted = p.get("corrupted"); // any | yes | no
  const links = p.get("links"); // any | 0 | 5 | 6

  try {
    const { value, fetchedAt } = await getPrices(league, kind);
    let rows = value.rows;
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.baseType?.toLowerCase().includes(q));
    if (both) rows = rows.filter((r) => r.ninja && r.watch);
    if (minListings > 0)
      rows = rows.filter((r) => Math.max(r.ninja?.listings ?? 0, r.watch?.listings ?? 0) >= minListings);
    if (kind === "gem") {
      if (minLevel !== null) rows = rows.filter((r) => (r.gemLevel ?? 0) >= minLevel);
      if (corrupted === "yes") rows = rows.filter((r) => r.corrupted);
      if (corrupted === "no") rows = rows.filter((r) => !r.corrupted);
    } else if (links && links !== "any") {
      const n = Number(links);
      rows = rows.filter((r) => (r.links ?? 0) === n);
    }

    const keyFn: Record<string, (r: PriceRow) => number | string> = {
      price: primary,
      ninja: (r) => r.ninja?.chaos ?? -1,
      watch: (r) => r.watch?.chaos ?? -1,
      diff: (r) => Math.abs(diffPct(r) ?? -1),
      listings: (r) => Math.max(r.ninja?.listings ?? 0, r.watch?.listings ?? 0),
      name: (r) => r.name,
    };
    const kf = keyFn[sort] ?? primary;
    rows = [...rows].sort((a, b) => {
      const A = kf(a);
      const B = kf(b);
      if (typeof A === "string" || typeof B === "string") return String(A).localeCompare(String(B)) * dir;
      return (A - B) * dir;
    });

    const total = rows.length;
    const slice = rows.slice(page * pageSize, page * pageSize + pageSize);
    return NextResponse.json({ rows: slice, total, page, pageSize, status: value.status, fetchedAt });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message) }, { status: 502 });
  }
}
