import { NextRequest, NextResponse } from "next/server";
import { planPassiveTreePath, type PlanRequest } from "@/lib/treePlanner";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as PlanRequest;
    if (!Array.isArray(body.allocatedNodes) || body.allocatedNodes.length === 0) {
      return NextResponse.json({ error: "No allocated passive tree nodes provided" }, { status: 400 });
    }
    const plan = await planPassiveTreePath(body);
    return NextResponse.json({ plan });
  } catch (e) {
    return NextResponse.json(
      { error: String((e as Error).message ?? e) },
      { status: 502 },
    );
  }
}
