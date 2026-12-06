import { NextRequest, NextResponse } from "next/server";
import { getLadder } from "@/lib/sources";

export async function GET(req: NextRequest) {
  const league = req.nextUrl.searchParams.get("league");
  const depth = Number(req.nextUrl.searchParams.get("depth") ?? 1000);
  if (!league) return NextResponse.json({ error: "league required" }, { status: 400 });
  try {
    const { value, fetchedAt } = await getLadder(league, depth);
    return NextResponse.json({ ...value, fetchedAt });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message) }, { status: 502 });
  }
}
