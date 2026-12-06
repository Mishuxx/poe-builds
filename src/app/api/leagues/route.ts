import { NextResponse } from "next/server";
import { getLeagues } from "@/lib/sources";

export async function GET() {
  try {
    const { value, fetchedAt } = await getLeagues();
    return NextResponse.json({ leagues: value, fetchedAt });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message) }, { status: 502 });
  }
}
