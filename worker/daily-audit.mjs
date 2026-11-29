/**
 * 每日对账：GSC 新鲜度 + ChangeLog 对账（git commit 有但未登记）。
 * 只生成 Alert，不自动改站。用法：node worker/daily-audit.mjs
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const now = Date.now();
const alerts = [];
const addAlert = async (title, body, siteId = null, severity = "WARNING", source = "change_reconcile") => {
  const dup = await prisma.alert.findFirst({ where: { title, createdAt: { gte: new Date(now - 12 * 3600000) } } });
  if (!dup) {
    await prisma.alert.create({ data: { siteId, severity, source, title, body } });
    alerts.push(title);
  }
};

// GSC 新鲜度
const sites = await prisma.site.findMany({ where: { primaryDomain: { not: null } } });
for (const s of sites) {
  const latest = await prisma.siteMetricDaily.findFirst({ where: { siteId: s.id }, orderBy: { date: "desc" } });
  const ageDays = latest ? (now - latest.date.getTime()) / 86400000 : 999;
  if (ageDays > 2) {
    await addAlert(`GSC 数据过期：${s.name} 已 ${Math.round(ageDays)} 天未更新`, "检查 gsc_sync / 登录态 / 配额", s.id, "WARNING", "seo_weekly");
  }
}

// ChangeLog 对账：最近 48h 有 git commit 的仓库，对应站点是否有 ChangeLog
const repos = [
  { path: "D:/ai-workspace/sites", sites: ["encodekit", "xmlformatter", "yuezi", "fitout"] },
  { path: "D:/ai-workspace/movers", sites: ["movescope"] },
  { path: "D:/ai-workspace/paid-tools", sites: ["stemextractor", "headshotsnap", "huemirror", "yardcanvas"] },
  { path: "D:/ai-workspace/contract-site", sites: ["tidytcontracts"] },
];
for (const r of repos) {
  try {
    const last = execFileSync("git", ["-C", r.path, "log", "-1", "--format=%ct"], { encoding: "utf8" }).trim();
    const ageH = (now / 1000 - Number(last)) / 3600;
    if (ageH > 48) continue;
    const siteRows = await prisma.site.findMany({ where: { slug: { in: r.sites } } });
    const recent = await prisma.changeLog.count({
      where: { siteId: { in: siteRows.map((s) => s.id) }, occurredAt: { gte: new Date(now - 72 * 3600000) } },
    });
    if (recent === 0) await addAlert(`可疑变更：${path.basename(r.path)} 近 ${Math.round(ageH)}h 有提交但无 ChangeLog`, "要么补登记，要么确认是否只是文档改动", null, "WARNING", "change_reconcile");
  } catch {}
}

console.log(JSON.stringify({ alerts: alerts.length, items: alerts }));
await prisma.$disconnect();
