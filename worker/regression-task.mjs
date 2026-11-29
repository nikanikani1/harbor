/**
 * 回归任务包装：保留上一次结果，只对「新增失败」建 Alert，避免历史失败重复告警。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const data = path.join(ROOT, "data");
const latest = path.join(data, "regression-latest.json");
const prev = path.join(data, "regression-prev.json");
if (fs.existsSync(latest)) fs.copyFileSync(latest, prev);

const run = spawnSync(process.execPath, [path.join(ROOT, "worker/regression.mjs"), "--json", `--out=${latest}`], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: 600000,
  maxBuffer: 16 * 1024 * 1024,
});
if (run.stdout) process.stdout.write(run.stdout);
if (run.stderr) process.stderr.write(run.stderr);

try {
  const cur = JSON.parse(fs.readFileSync(latest, "utf8"));
  const old = fs.existsSync(prev) ? JSON.parse(fs.readFileSync(prev, "utf8")) : null;
  const fails = (j) => new Set((j.sites || []).flatMap((s) => (s.checks || []).filter((c) => c.grade === "fail").map((c) => `${s.slug}:${c.id}`)));
  const curF = fails(cur), oldF = old ? fails(old) : new Set();
  const added = [...curF].filter((x) => !oldF.has(x));
  if (added.length) {
    const prisma = new PrismaClient();
    await prisma.alert.create({ data: { severity: "CRITICAL", source: "regression", title: `新增回归失败 ${added.length} 项`, body: added.slice(0, 20).join("\n") } });
    await prisma.$disconnect();
    console.log(`[regression-diff] new failures: ${added.join(", ")}`);
  } else {
    console.log("[regression-diff] no new failures");
  }
} catch (e) {
  console.log("[regression-diff] skipped:", String(e).slice(0, 100));
}
process.exit(run.status ?? 1);
