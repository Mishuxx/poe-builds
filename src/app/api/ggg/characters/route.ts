import { NextRequest, NextResponse } from "next/server";

const UA =
  process.env.POE_USER_AGENT ??
  "PoEBuildAtlas/0.1 (contact: github.com/Mishuxx/poe-builds)";

type GggChar = {
  name: string;
  realm?: string;
  class: string;
  league: string;
  level: number;
  lastLoginTime?: number;
};

export async function GET(req: NextRequest) {
  const account = (req.nextUrl.searchParams.get("account") ?? "").trim();
  const realm = (req.nextUrl.searchParams.get("realm") ?? "pc").trim();
  if (!account) {
    return NextResponse.json({ error: "account required" }, { status: 400 });
  }

  try {
    const url = `https://www.pathofexile.com/character-window/get-characters?accountName=${encodeURIComponent(account)}&realm=${encodeURIComponent(realm)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });

    if (res.status === 403 || res.status === 401) {
      return NextResponse.json(
        {
          error:
            "Profile is private. On pathofexile.com → Privacy Settings, uncheck 'Set profile as private' and 'Hide Characters tab'.",
        },
        { status: 403 },
      );
    }
    if (!res.ok) {
      return NextResponse.json(
        { error: `GGG returned HTTP ${res.status} (check account name format, e.g. Name#1234)` },
        { status: res.status === 404 ? 404 : 502 },
      );
    }

    const raw = (await res.json()) as GggChar[] | { error?: { message?: string } };
    if (!Array.isArray(raw)) {
      return NextResponse.json(
        { error: raw?.error?.message ?? "Unexpected response from GGG" },
        { status: 400 },
      );
    }

    const characters = [...raw].sort(
      (a, b) => (b.lastLoginTime ?? 0) - (a.lastLoginTime ?? 0) || b.level - a.level,
    );
    return NextResponse.json({ characters });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
