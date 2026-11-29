/**
 * 告警路由：按 MonitorRule.category → MonitorChannel → webhook env 投递，并记录投递渠道。
 * 只处理 status=OPEN 且 notifiedAt 为 null 的 Alert；发不出去不标记（留待下次重试）。
 * 用法：node worker/alert-router.mjs [--dry]
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { sendFeishuTo } from "./notify.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* 可选 */
}

const prisma = new PrismaClient();
const dry = process.argv.includes("--dry");

const CATEGORY_BY_SOURCE = {
  health_check: "uptime",
  task_run: "task",
  regression: "function",
  lead_sla: "lead",
  domain_expiry: "uptime",
  kill_rule: "security",
  seo_weekly: "seo",
  report_daily: "report",
};

const SEVERITY_ICON = { CRITICAL: "🔴", WARNING: "🟠", INFO: "🔵" };

async function resolveChannel(source, siteId) {
  const category = CATEGORY_BY_SOURCE[source] ?? "system";
  const rank = { critical: 0, warning: 1, info: 2 };
  const rules = await prisma.monitorRule.findMany({ where: { category, enabled: true } });
  rules.sort((a, b) => {
    const siteA = a.siteId === siteId ? 0 : a.siteId ? 2 : 1;
    const siteB = b.siteId === siteId ? 0 : b.siteId ? 2 : 1;
    if (siteA !== siteB) return siteA - siteB;
    return (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3);
  });
  const rule = rules[0] ?? null;
  if (!rule) return { category, channel: null, envName: null };
  const channel = await prisma.monitorChannel.findUnique({ where: { id: rule.channelId } });
  return { category, channel, envName: channel?.webhookRef ?? null };
}

const alerts = await prisma.alert.findMany({
  where: { status: "OPEN", notifiedAt: null },
  include: { site: true },
  orderBy: { createdAt: "asc" },
  take: 20,
});

console.log(`[alert-router] pending=${alerts.length} dry=${dry}`);
let sent = 0;
for (const a of alerts) {
  const { category, channel, envName } = await resolveChannel(a.source, a.siteId);
  const target = channel?.webhookRef && process.env[channel.webhookRef] ? channel : null;
  const fallback = process.env.FEISHU_WEBHOOK ? { key: "system", name: "系统异常巡检通知群", webhookRef: "FEISHU_WEBHOOK" } : null;
  const effective = target ?? fallback;
  const label = `${SEVERITY_ICON[a.severity] ?? ""} [${a.severity}] ${a.title}${a.site ? ` · ${a.site.slug}` : ""}\n来源：${a.source} / 类别：${category}\n${a.body ?? ""}`.slice(0, 1800);
  if (dry) {
    console.log(`- ${a.id} ${a.title} -> category=${category} channel=${channel?.key ?? "none"} env=${envName ?? "none"} effective=${effective?.key ?? "NONE"}`);
    continue;
  }
  if (!effective) {
    console.log(`- SKIP ${a.id}（无可用 webhook）`);
    continue;
  }
  const ok = await sendFeishuTo(effective.webhookRef, label);
  if (ok) {
    await prisma.alert.update({ where: { id: a.id }, data: { channel: effective.key, notifiedAt: new Date() } });
    sent += 1;
    console.log(`- SENT ${a.id} -> ${effective.key}`);
  } else {
    console.log(`- FAIL ${a.id} -> ${effective.key}`);
  }
}

console.log(JSON.stringify({ pending: alerts.length, sent }));
await prisma.$disconnect();

// 自动关闭：站点最新巡检全绿时，关闭该站仍 OPEN 的 health_check 告警
try {
  const open = await prisma.alert.findMany({ where: { status: "OPEN", source: "health_check", siteId: { not: null } } });
  for (const a of open) {
    const latest = await prisma.healthCheck.findFirst({ where: { siteId: a.siteId }, orderBy: { checkedAt: "desc" } });
    if (!latest) continue;
    const rows = await prisma.healthCheck.findMany({ where: { siteId: a.siteId, taskRunId: latest.taskRunId } });
    if (rows.length && rows.every((r) => r.ok)) {
      await prisma.alert.update({ where: { id: a.id }, data: { status: "RESOLVED", resolvedAt: new Date() } });
      console.log(`auto-resolved ${a.id} (${a.title})`);
    }
  }
} catch (e) {
  console.log("[auto-resolve] skipped", String(e).slice(0, 80));
}
