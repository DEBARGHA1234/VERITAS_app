import { NextResponse } from "next/server";
import pkg from "../../../../package.json";
import { getDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { gitVersion } from "@/lib/git";

export async function GET() {
  try {
    getEnv();
    getDb().prepare("SELECT 1").get();
    const git = await gitVersion();
    return NextResponse.json({ ok: true, version: pkg.version, git });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 503 });
  }
}
