#!/usr/bin/env node
/**
 * 周复盘动作闭环 CLI：
 *   node tools/review-action.mjs list [--week=2026-11-23] [--site=yuezi]
 *   node tools/review-action.mjs approve --id=<id>
 *   node tools/review-action.mjs execute --id=<id> --change-title="..." --change-why="..." [--dry]
 *   node tools/review-action.mjs verify  --id=<id> [--dry]
 *   node tools/review-action.mjs drop    --id=<id>
 *
 * 状态机：PROPOSED → APPROVED → EXECUTED → VERIFIED（或 DROPPED）
 * execute 会写 ChangeLog；verify 会用最新 SiteMetricDaily 对比周期基线，写 ReviewEffect。
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* optional */
}
const prisma = new PrismaClient();

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=(.*)$/s);
    return m ? [m[1], m[2]] : [a.replace(/^--/, ""), true];
  })
);
const cmd = args._ ?? process.argv[2];
const dry = Boolean(args.dry);

function need(cond, msg) {
  if (!cond) {
    console.error(msg);
    process.exit(1);
  }
}

async function list() {
  const rows = await prisma.reviewAction.findMany({
    where: {
      ...(args.site ? { site: { slug: args.site } } : {}),
      ...(args.week ? { cycle: { weekStart: new Date(`${args.week}T00:00:00+08:00`) } } : {}),
    },
    include: { site: true, cycle: true },
    orderBy: [{ cycle: { weekStart: "desc" } }, { site: { slug: "asc" } }],
    take: 100,
  });
  for (const a of rows) {
    console.log(
      `${a.id.slice(0, 10)} ${a.status.padEnd(9)} ${a.site.slug.padEnd(14)} ${a.kind.padEnd(8)} ${a.title}${a.verifyOn ? ` (verify ${a.verifyOn.toISOString().slice(0, 10)})` : ""}`
    );
  }
  console.log(`total=${rows.length}`);
}

async function get(id) {
  const a = await prisma.reviewAction.findUnique({ where: { id }, include: { site: true, cycle: true } });
  need(a, `找不到动作 ${id}`);
  return a;
}

async function approve() {
  need(args.id, "缺少 --id");
  const a = await get(args.id);
  if (dry) return console.log(`[dry] approve ${a.id} ${a.title}`);
  await prisma.reviewAction.update({ where: { id: a.id }, data: { status: "APPROVED" } });
  console.log(`approved: ${a.id} ${a.title}`);
}

async function execute() {
  need(args.id, "缺少 --id");
  const a = await get(args.id);
  need(["APPROVED", "QUEUED", "PROPOSED"].includes(a.status), `状态 ${a.status} 不能 execute`);
  const title = args["change-title"] ?? `执行复盘动作：${a.title}`;
  const why = args["change-why"] ?? a.hypothesis ?? "周复盘动作";
  const latest = await prisma.siteMetricDaily.findFirst({ where: { siteId: a.siteId }, orderBy: { date: "desc" } });
  const metric = a.expectedMetric === "avgPosition" ? "avgPosition" : (a.expectedMetric ?? "impressions");
  const baseline = latest
    ? { metric, value: latest[metric] ?? null, date: latest.date.toISOString().slice(0, 10) }
    : null;
  if (dry) return console.log(`[dry] execute ${a.id} -> ChangeLog "${title}" baseline=${JSON.stringify(baseline)}`);
  const change = await prisma.changeLog.create({
    data: {
      siteId: a.siteId,
      type: "review",
      title,
      why,
      before: a.cycle.summaryJson ?? null,
      after: a.hypothesis ?? null,
      impact: `ReviewAction ${a.id} / ${a.kind}`,
      operator: args.operator ?? "ai:dsh",
      severity: "normal",
      tags: `review-action:${a.kind}`,
    },
  });
  await prisma.reviewAction.update({
    where: { id: a.id },
    data: {
      status: "EXECUTED",
      deployedAt: new Date(),
      changeLogId: change.id,
      resultJson: JSON.stringify({ baseline, deployedAt: new Date().toISOString(), observationDays: 14 }),
    },
  });
  console.log(`executed: ${a.id} -> ChangeLog ${change.id}；基线 ${JSON.stringify(baseline)}；观察期 14 天`);
}

async function verify() {
  need(args.id, "缺少 --id");
  const a = await get(args.id);
  need(a.status === "EXECUTED", `状态 ${a.status} 不能 verify（先 execute）`);
  const saved = JSON.parse(a.resultJson ?? "null") ?? {};
  const deployedAt = saved.deployedAt ?? a.deployedAt ?? null;
  const days = deployedAt ? Math.floor((Date.now() - new Date(deployedAt).getTime()) / 86400000) : 0;
  if (!args.force && days < 14) {
    console.error(`观察期未满：${days}/14 天。等数据稳定后再验证；确需提前验证加 --force。`);
    process.exit(1);
  }
  const baseline = saved.baseline ?? JSON.parse(a.cycle.summaryJson ?? "null") ?? {};
  const latest = await prisma.siteMetricDaily.findFirst({
    where: { siteId: a.siteId },
    orderBy: { date: "desc" },
  });
  need(latest, "没有新的 SiteMetricDaily，先跑 GSC 同步");
  const metricMap = {
    impressions: ["impressions", baseline.impressions, latest.impressions],
    clicks: ["clicks", baseline.clicks, latest.clicks],
    ctr: ["ctr", baseline.ctr, latest.ctr],
    avgPosition: ["position", baseline.avgPosition, latest.avgPosition],
  };
  const [metric, base, after] = baseline.metric && baseline.value != null
    ? [baseline.metric, baseline.value, latest[baseline.metric] ?? null]
    : metricMap[a.expectedMetric] ?? metricMap.impressions;
  const deltaPct = base && after != null ? Math.round(((after - base) / base) * 1000) / 10 : null;
  const verdict = deltaPct == null ? "pending" : metric === "position" ? (deltaPct < 0 ? "positive" : "neutral") : deltaPct > 0 ? "positive" : deltaPct < 0 ? "negative" : "neutral";
  if (dry) return console.log(`[dry] verify ${a.id} ${metric}: ${base} -> ${after} (${deltaPct}%) ${verdict}`);
  const effect = await prisma.reviewEffect.create({
    data: {
      siteId: a.siteId,
      changeLogId: a.changeLogId ?? null,
      metric,
      baseline: base ?? null,
      after: after ?? null,
      deltaPct,
      observedAt: new Date(),
      verdict,
      note: `ReviewAction 验证：${a.title}`,
    },
  });
  await prisma.reviewAction.update({
    where: { id: a.id },
    data: { status: "VERIFIED", verifiedAt: new Date(), resultJson: JSON.stringify({ metric, base, after, deltaPct, verdict, effectId: effect.id }) },
  });
  console.log(`verified: ${a.id} ${metric} ${base}->${after} (${deltaPct}%) ${verdict}; ReviewEffect ${effect.id}`);
}

async function drop() {
  need(args.id, "缺少 --id");
  const a = await get(args.id);
  await prisma.reviewAction.update({ where: { id: a.id }, data: { status: "DROPPED" } });
  console.log(`dropped: ${a.id} ${a.title}`);
}

const commands = { list, approve, execute, verify, drop };
need(commands[cmd], "用法: list|approve|execute|verify|drop");
await commands[cmd]();
await prisma.$disconnect();
