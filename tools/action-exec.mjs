#!/usr/bin/env node
/**
 * 动作执行 Gate：claim → submit(证据) → accept/reject
 * 用法：
 *   node tools/action-exec.mjs claim --id=<id>
 *   node tools/action-exec.mjs submit --id=<id> --commit=... --evidence=... --regression=pass
 *   node tools/action-exec.mjs accept --id=<id>
 *   node tools/action-exec.mjs reject --id=<id> --reason=...
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const prisma = new PrismaClient();
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=(.*)$/s);
  return m ? [m[1], m[2]] : [a.replace(/^--/, ""), true];
}));
const cmd = process.argv[2];
const id = args.id;
if (!id) { console.error("缺少 --id"); process.exit(1); }
const a = await prisma.reviewAction.findUnique({ where: { id }, include: { site: true } });
if (!a) { console.error("找不到动作"); process.exit(1); }
const prev = a.resultJson ? JSON.parse(a.resultJson) : {};

if (cmd === "claim") {
  if (!["QUEUED", "APPROVED"].includes(a.status)) { console.error(`状态 ${a.status} 不能 claim`); process.exit(1); }
  await prisma.reviewAction.update({ where: { id }, data: { status: "RUNNING", resultJson: JSON.stringify({ ...prev, claimedAt: new Date().toISOString() }) } });
  console.log(`claimed ${id} ${a.site?.slug} ${a.title}`);
} else if (cmd === "submit") {
  if (a.status !== "RUNNING") { console.error(`状态 ${a.status} 不能 submit`); process.exit(1); }
  await prisma.reviewAction.update({ where: { id }, data: { status: "REVIEW", resultJson: JSON.stringify({ ...prev, commit: args.commit ?? null, evidence: args.evidence ?? null, regression: args.regression ?? null, submittedAt: new Date().toISOString() }) } });
  console.log(`submitted ${id} -> REVIEW`);
} else if (cmd === "accept") {
  if (a.status !== "REVIEW") { console.error(`状态 ${a.status} 不能 accept`); process.exit(1); }
  const okEvidence = prev.evidence || args.evidence;
  const okRegression = (prev.regression ?? args.regression) === "pass";
  if (!okEvidence || !okRegression) { console.error("验收失败：需要 evidence 且 regression=pass（--evidence/--regression=pass）"); process.exit(1); }
  await prisma.reviewAction.update({ where: { id }, data: { status: "EXECUTED", deployedAt: new Date(), resultJson: JSON.stringify({ ...prev, acceptedAt: new Date().toISOString() }) } });
  console.log(`accepted ${id} -> EXECUTED`);
} else if (cmd === "reject") {
  if (!["REVIEW", "RUNNING"].includes(a.status)) { console.error(`状态 ${a.status} 不能 reject`); process.exit(1); }
  await prisma.reviewAction.update({ where: { id }, data: { status: "QUEUED", resultJson: JSON.stringify({ ...prev, rejectedAt: new Date().toISOString(), rejectReason: args.reason ?? null }) } });
  console.log(`rejected ${id} -> QUEUED`);
} else {
  console.error("用法: claim|submit|accept|reject");
  process.exit(1);
}
await prisma.$disconnect();
