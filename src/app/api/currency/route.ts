import { NextRequest, NextResponse } from "next/server";
import { getDivinePrice } from "@/lib/sources";

export async function GET(req: NextRequest) {
  const league = req.nextUrl.searchParams.get("league");
  if (!league) return NextResponse.json({ error: "league required" }, { status: 400 });
  try {
    const { value, fetchedAt } = await getDivinePrice(league);
    return NextResponse.json({ ...value, fetchedAt });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message) }, { status: 502 });
  }
}
