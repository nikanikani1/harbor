/**
 * 外链 LIVE 抽检：对 SUBMITTED 的 placement 打开目标页，检查是否出现本站域名。
 * 有 liveUrl 优先；没有则用 target.url（提交页）。每次最多 40 条，避免打爆。
 * 用法：node worker/verify-backlinks.mjs [--limit=40]
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const prisma = new PrismaClient();
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const limit = Math.min(100, Number(limitArg?.split("=")[1] ?? 40));

const rows = await prisma.backlinkPlacement.findMany({
  where: { status: "SUBMITTED" },
  include: { site: true, target: true },
  orderBy: { submittedAt: "desc" },
  take: limit,
});

let live = 0, checked = 0, failed = 0;
for (const p of rows) {
  const url = p.liveUrl ?? p.target.url;
  const domain = p.site.primaryDomain ?? "";
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(12000), headers: { "user-agent": "Mozilla/5.0 HarborLinkCheck" } });
    checked += 1;
    const html = res.status === 200 ? await res.text() : "";
    const hit = domain && html.toLowerCase().includes(domain.toLowerCase());
    if (hit) {
      await prisma.backlinkPlacement.update({ where: { id: p.id }, data: { status: "LIVE", liveUrl: url, verifiedAt: new Date() } });
      live += 1;
    }
  } catch {
    failed += 1;
  }
  await new Promise((r) => setTimeout(r, 250));
}
console.log(JSON.stringify({ checked, live, failed, limit }));
await prisma.$disconnect();
