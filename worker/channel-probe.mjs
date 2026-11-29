/**
 * 渠道可用性探测（低噪音）：对已配置 webhook 发 GET，不发送任何消息，只看 URL 是否可达。
 * 失败建 Alert；不通过飞书发（避免告警渠道本身依赖告警）。
 * 用法：node worker/channel-probe.mjs
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const prisma = new PrismaClient();
const channels = await prisma.monitorChannel.findMany({ where: { enabled: true } });
let ok = 0, bad = 0;
for (const c of channels) {
  const url = c.webhookRef ? (process.env[c.webhookRef] || "").trim() : null;
  if (!url) continue;
  let status = 0;
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(10000), redirect: "manual" });
    status = res.status;
  } catch {}
  const reachable = status > 0 && status < 500;
  if (status === 0) { console.log('[probe] ' + c.key + ' network unclear, skip alert'); continue; }
  if (reachable) ok += 1;
  else {
    bad += 1;
    const title = `监控渠道不可达：${c.name}`;
    const dup = await prisma.alert.findFirst({ where: { title, createdAt: { gte: new Date(Date.now() - 6 * 3600000) } } });
    if (!dup) await prisma.alert.create({ data: { severity: "WARNING", source: "task_run", title, body: `${c.webhookRef} 探测 status=${status}` } });
  }
}
console.log(JSON.stringify({ channels: channels.length, ok, bad }));
await prisma.$disconnect();
