/**
 * 复盘动作调度：把「已批准」动作排进执行队列并通知 AI 任务群。
 * 只排队，不改站；AI 接手后用 review-action.mjs execute 执行并写 ChangeLog。
 * 用法：node worker/review-dispatch.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { sendFeishuTo } from "./notify.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const prisma = new PrismaClient();

const approved = await prisma.reviewAction.findMany({
  where: { status: "APPROVED" },
  include: { site: true, cycle: true },
  orderBy: { verifyOn: "asc" },
});

if (approved.length) {
  for (const a of approved) {
    const prev = a.resultJson ? JSON.parse(a.resultJson) : {};
    await prisma.reviewAction.update({
      where: { id: a.id },
      data: {
        status: "QUEUED",
        resultJson: JSON.stringify({ ...prev, queuedAt: new Date().toISOString() }),
      },
    });
  }
  const queued = await prisma.reviewAction.findMany({
    where: { status: "QUEUED" },
    include: { site: true },
    orderBy: { id: "asc" },
  });
  const queue = queued.map((a) => ({
    id: a.id,
    site: a.site?.slug,
    title: a.title,
    kind: a.kind,
    hypothesis: a.hypothesis,
    expectedMetric: a.expectedMetric,
    verifyOn: a.verifyOn,
  }));
  fs.writeFileSync(path.join(ROOT, "data", "review-queue.json"), JSON.stringify({ at: new Date().toISOString(), items: queue }, null, 2) + "\n");

  const lines = queue.slice(0, 8).map((a) => `• ${a.site} · ${a.title}（验证指标 ${a.expectedMetric ?? "—"}）`).join("\n");
  const ok = await sendFeishuTo(
    "FEISHU_WEBHOOK_TASK",
    `Harbor 复盘队列：${queue.length} 个动作待 AI 执行\n${lines}\n\n执行：node tools/review-action.mjs execute --id=<id> --change-title="..."\n队列文件：harbor/data/review-queue.json`
  );
  console.log(JSON.stringify({ approved: approved.length, queued: queue.length, notified: ok }));
} else {
  const queued = await prisma.reviewAction.count({ where: { status: "QUEUED" } });
  console.log(JSON.stringify({ approved: 0, queuedWaiting: queued }));
}

await prisma.$disconnect();
