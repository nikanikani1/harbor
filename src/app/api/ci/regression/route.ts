import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function authorized(req: NextRequest) {
  const token = req.headers.get("x-harbor-token");
  const expected = process.env.HARBOR_CI_TOKEN || process.env.HARBOR_CHANGE_TOKEN;
  return Boolean(expected) && token === expected;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const site = searchParams.get("site");
  const limit = Math.min(Number(searchParams.get("limit") ?? 50), 200);
  const rows = await prisma.regressionRun.findMany({
    where: site ? { site: { slug: site } } : {},
    include: { site: true },
    orderBy: { startedAt: "desc" },
    take: limit,
  });
  return NextResponse.json({ ok: true, count: rows.length, runs: rows });
}

/**
 * CI / 部署流水线在跑完回归后调用：
 * POST /api/ci/regression
 * headers: x-harbor-token
 * body: { site, status, passed, failed, degraded, summary?, reportUrl?, commit?, environment?,
 *         changeTitle?, changeWhy?, changeBefore?, changeAfter? }
 */
export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || !body.status) return NextResponse.json({ ok: false, error: "status required" }, { status: 400 });

  const site = body.site ? await prisma.site.findUnique({ where: { slug: body.site } }) : null;
  if (body.site && !site) return NextResponse.json({ ok: false, error: `unknown site: ${body.site}` }, { status: 400 });

  const now = new Date();
  const run = await prisma.regressionRun.create({
    data: {
      siteId: site?.id ?? null,
      status: body.status,
      passed: Number(body.passed ?? 0),
      failed: Number(body.failed ?? 0),
      degraded: Number(body.degraded ?? 0),
      summary: body.summary ?? null,
      reportPath: body.reportUrl ?? null,
      startedAt: body.startedAt ? new Date(body.startedAt) : now,
      finishedAt: now,
    },
  });

  let change = null;
  if (body.changeTitle) {
    change = await prisma.changeLog.create({
      data: {
        siteId: site?.id ?? null,
        type: "deploy",
        title: body.changeTitle,
        why: body.changeWhy ?? "CI 部署流水线",
        before: body.changeBefore ?? null,
        after: body.changeAfter ?? `回归 ${body.passed ?? 0} 通过 / ${body.failed ?? 0} 失败`,
        impact: body.summary ?? null,
        evidenceUrl: body.reportUrl ?? null,
        operator: body.operator ?? "ci",
        tags: body.commit ? `commit:${body.commit}` : null,
      },
    });
    await prisma.timelineEvent.create({
      data: {
        siteId: site?.id ?? null,
        kind: "deploy",
        title: body.changeTitle,
        summary: body.summary ?? null,
        refType: "ChangeLog",
        refId: change.id,
      },
    });
  }

  if (Number(body.failed ?? 0) > 0) {
    await prisma.alert.create({
      data: {
        siteId: site?.id ?? null,
        severity: "CRITICAL",
        source: "regression",
        title: `回归失败：${site?.name ?? "全站"}（${body.failed} 项）`,
        body: body.summary ?? body.reportUrl ?? null,
      },
    });
  }

  return NextResponse.json({ ok: true, runId: run.id, changeId: change?.id ?? null }, { status: 201 });
}
