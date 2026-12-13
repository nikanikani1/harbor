/**
 * 定时任务包装：GSC 拉取（ego-browser）→ 校验 → 入库（gsc-ingest）。
 * 供 daemon 以 kind=gsc_pull 调用；也可手动 node worker/gsc-task.mjs。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const pullScript = fs.readFileSync(path.join(ROOT, "tools", "gsc-pull-harbor.mjs"), "utf8");
const egoCmd = "C:\\Users\\ht\\bin\\ego-browser.cmd";

const pull = spawnSync("C:\\Windows\\System32\\cmd.exe", ["/d", "/s", "/c", `${egoCmd} nodejs`], {
  cwd: ROOT,
  input: pullScript,
  encoding: "utf8",
  timeout: 600000,
  maxBuffer: 8 * 1024 * 1024,
});
if (pull.stdout) console.log(pull.stdout.trim());
if (pull.stderr) console.error(pull.stderr.trim());
if (pull.status !== 0) {
  console.error(`[gsc-task] pull failed exit=${pull.status}`);
  process.exit(1);
}

// 校验拉取结果：空数据/全失败不能被当成成功
let success = 0;
let failed = 0;
let total = 0;
let summary = null;
const successSlugs = [];
try {
  const dir = path.join(ROOT, "data");
  const files = fs.readdirSync(dir).filter((f) => /^gsc-pull-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const file = files[files.length - 1];
  const payload = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  const entries = Object.entries(payload.sites ?? {});
  total = entries.length;
  for (const [slug, e] of entries) {
    if (e.totals) {
      success += 1;
      successSlugs.push(slug);
    } else {
      failed += 1;
    }
  }  summary = { file, success, failed, total };
  console.log(`[gsc-task] pull summary ${JSON.stringify(summary)}`);
} catch (e) {
  console.error(`[gsc-task] cannot validate pull output: ${String(e).slice(0, 200)}`);
  process.exit(1);
}

const ingest = spawnSync(process.execPath, [path.join(ROOT, "worker", "gsc-ingest.mjs")], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: 180000,
});
if (ingest.stdout) console.log(ingest.stdout.trim());
if (ingest.stderr) console.error(ingest.stderr.trim());

// 数据健康检查：解析异常或真实暴跌都留痕；同时清掉已恢复的新鲜度告警
const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();
let suspicious = 0;
try {
  for (const slug of successSlugs) {
    const site = await prisma.site.findUnique({ where: { slug } });
    if (!site) continue;
    const rows = await prisma.siteMetricDaily.findMany({
      where: { siteId: site.id },
      orderBy: { date: "desc" },
      take: 2,
    });
    if (rows.length === 2 && (rows[1].impressions ?? 0) >= 1000 && (rows[0].impressions ?? 0) < (rows[1].impressions ?? 0) * 0.1) {
      suspicious += 1;
      const title = `GSC 曝光异常下降：${site.name} ${rows[1].impressions} → ${rows[0].impressions}`;
      const dup = await prisma.alert.findFirst({ where: { title, createdAt: { gte: new Date(Date.now() - 12 * 3600000) } } });
      if (!dup) {
        await prisma.alert.create({
          data: {
            siteId: site.id,
            severity: "WARNING",
            source: "seo_weekly",
            title,
            body: "可能是 GSC 解析问题（K/万 单位）或真实流量下降，先核对 GSC 后台再决定是否回填。",
          },
        });
      }
      console.error(`[gsc-task] suspicious drop ${slug}: ${rows[1].impressions} -> ${rows[0].impressions}`);
    }
    await prisma.alert.updateMany({
      where: { siteId: site.id, status: "OPEN", title: { startsWith: "GSC 数据过期" } },
      data: { status: "RESOLVED", resolvedAt: new Date() },
    });
  }
} finally {
  await prisma.$disconnect();
}

if (success === 0) {
  console.error("[gsc-task] all sites failed; marking task failed");
  process.exit(1);
}
if (success < Math.ceil(total / 2)) {
  console.error(`[gsc-task] only ${success}/${total} sites succeeded; marking task failed`);
  process.exit(1);
}
if (suspicious > 0) {
  console.error(`[gsc-task] ${suspicious} suspicious drops; marking task failed for review`);
  process.exit(1);
}
process.exit(ingest.status ?? 1);
