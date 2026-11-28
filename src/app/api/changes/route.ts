import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const TYPES = ["deploy", "content", "tech_stack", "secret", "task", "config", "review", "incident", "launch", "decision"];

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const site = searchParams.get("site");
  const type = searchParams.get("type");
  const limit = Math.min(Number(searchParams.get("limit") ?? 50), 200);
  const rows = await prisma.changeLog.findMany({
    where: {
      ...(site ? { site: { slug: site } } : {}),
      ...(type ? { type } : {}),
    },
    include: { site: true },
    orderBy: { occurredAt: "desc" },
    take: limit,
  });
  return NextResponse.json({ ok: true, count: rows.length, changes: rows });
}

export async function POST(req: NextRequest) {
  const expected = process.env.HARBOR_CHANGE_TOKEN;
  const token = req.headers.get("x-harbor-token");
  if (!expected || token !== expected) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || !body.title || !body.type) {
    return NextResponse.json({ ok: false, error: "title/type required" }, { status: 400 });
  }
  if (!TYPES.includes(body.type)) {
    return NextResponse.json({ ok: false, error: `type must be one of ${TYPES.join(", ")}` }, { status: 400 });
  }
  const site = body.site ? await prisma.site.findUnique({ where: { slug: body.site } }) : null;
  if (body.site && !site) {
    return NextResponse.json({ ok: false, error: `unknown site: ${body.site}` }, { status: 400 });
  }
  const change = await prisma.changeLog.create({
    data: {
      siteId: site?.id ?? null,
      type: body.type,
      title: body.title,
      why: body.why ?? null,
      before: body.before ?? null,
      after: body.after ?? null,
      impact: body.impact ?? null,
      evidenceUrl: body.evidenceUrl ?? null,
      operator: body.operator ?? "ai:dsh",
      severity: body.severity ?? "normal",
      tags: body.tags ?? null,
      occurredAt: body.occurredAt ? new Date(body.occurredAt) : new Date(),
    },
  });
  await prisma.timelineEvent.create({
    data: {
      siteId: site?.id ?? null,
      kind: `change:${body.type}`,
      title: body.title,
      summary: body.why ?? body.impact ?? null,
      refType: "ChangeLog",
      refId: change.id,
    },
  });
  return NextResponse.json({ ok: true, change }, { status: 201 });
}
