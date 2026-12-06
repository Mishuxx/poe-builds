import { NextResponse } from "next/server";
import { getCompactTreeLayout } from "@/lib/treePlanner";

export async function GET() {
  try {
    const layout = await getCompactTreeLayout();
    return NextResponse.json(layout, {
      headers: { "Cache-Control": "public, max-age=86400" },
    });
  } catch (e) {
    return NextResponse.json(
      { error: String((e as Error).message ?? e) },
      { status: 502 },
    );
  }
}
