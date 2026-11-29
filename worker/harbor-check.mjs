/**
 * Harbor 自身功能自检：页面 / API / DB / daemon / 备份。
 * 用法：node worker/harbor-check.mjs · 结果写 data/selftest-report.json
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* optional */
}

const BASE = process.env.HARBOR_SELF_URL || "http://127.0.0.1:4400";
const prisma = new PrismaClient();
const checks = [];
const add = (name, ok, detail) => checks.push({ name, ok, detail });

async function get(pathname, expect = 200) {
  try {
    const res = await fetch(BASE + pathname, { signal: AbortSignal.timeout(15000), redirect: "manual" });
    add(`GET ${pathname}`, res.status === expect, `HTTP ${res.status}`);
    return res;
  } catch (e) {
    add(`GET ${pathname}`, false, String(e).slice(0, 120));
    return null;
  }
}

for (const p of ["/", "/sites", "/sites/yuezi", "/changes", "/backlinks", "/keywords", "/reviews", "/monitoring", "/governance", "/assets", "/tasks"]) {
  await get(p);
}
await get("/api/changes");
await get("/api/health");
await get("/api/alerts");
await get("/api/ci/regression", 200);
try {
  const res = await fetch(BASE + "/api/ci/regression", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(10000),
  });
  add("POST /api/ci/regression 无 token 拒绝", res.status === 401, `HTTP ${res.status}`);
} catch (e) {
  add("POST /api/ci/regression 无 token 拒绝", false, String(e).slice(0, 120));
}

try {
  const res = await fetch(BASE + "/api/reviews/actions", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "op=approve",
    signal: AbortSignal.timeout(10000),
  });
  add("POST /api/reviews/actions 参数校验", res.status === 400, `HTTP ${res.status}`);
} catch (e) {
  add("POST /api/reviews/actions 参数校验", false, String(e).slice(0, 120));
}

const sites = await prisma.site.count();
add("站点数 = 10", sites === 10, `${sites}`);
const profiles = await prisma.siteProfile.count();
add("站点档案完整", profiles === 10, `${profiles}/10`);
const channels = await prisma.monitorChannel.count();
add("监控渠道 = 6", channels === 6, `${channels}`);
const rules = await prisma.monitorRule.count();
add("监控规则 = 8", rules === 8, `${rules}`);
const changes = await prisma.changeLog.count();
add("变更台账可读", changes > 20, `${changes} 条`);

const runner = await prisma.runner.findFirst({ orderBy: { lastHeartbeatAt: "desc" } });
const hbAge = runner?.lastHeartbeatAt ? Date.now() - runner.lastHeartbeatAt.getTime() : Infinity;
add("daemon 心跳 < 3 分钟", hbAge < 180000, runner ? `${Math.round(hbAge / 1000)}s ago` : "no heartbeat");

const backupDir = path.resolve(ROOT, "..", "_backups", "harbor-db");
let backupOk = false;
let backupDetail = "无备份目录";
try {
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith(".db")).sort();
  if (files.length) {
    const latest = path.join(backupDir, files[files.length - 1]);
    const age = Date.now() - fs.statSync(latest).mtimeMs;
    backupOk = age < 26 * 3600000;
    backupDetail = `${files[files.length - 1]}（${Math.round(age / 3600000)}h 前）`;
  }
} catch (e) {
  backupDetail = String(e).slice(0, 100);
}
add("数据库备份 < 26 小时", backupOk, backupDetail);

const failed = checks.filter((c) => !c.ok);
const report = { at: new Date().toISOString(), base: BASE, passed: checks.length - failed.length, failed: failed.length, checks };
fs.writeFileSync(path.join(ROOT, "data", "selftest-report.json"), JSON.stringify(report, null, 2) + "\n");
for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}  ${c.detail}`);
console.log(JSON.stringify({ passed: report.passed, failed: report.failed }));
await prisma.$disconnect();
process.exit(failed.length ? 1 : 0);
