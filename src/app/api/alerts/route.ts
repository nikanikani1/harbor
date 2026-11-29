import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return new NextResponse("bad form", { status: 400 });
  const id = String(form.get("id") ?? "");
  const op = String(form.get("op") ?? "");
  if (!id || !["ack", "resolve"].includes(op)) return new NextResponse("id/op required", { status: 400 });
  await prisma.alert.update({
    where: { id },
    data:
      op === "ack"
        ? { status: "ACKED", ackedAt: new Date() }
        : { status: "RESOLVED", resolvedAt: new Date() },
  });
  return new NextResponse(null, { status: 303, headers: { Location: "/monitoring" } });
}

export async function GET() {
  const rows = await prisma.alert.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json({ ok: true, count: rows.length, alerts: rows });
}
