/**
 * 把 ego-browser 拉下来的 GSC JSON 入库（SiteMetricDaily + GscQueryDaily）。
 * 用法：node worker/gsc-ingest.mjs [data/gsc-pull-YYYY-MM-DD.json]
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const prisma = new PrismaClient();

function latestFile() {
  const dir = path.join(ROOT, "data");
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^gsc-pull-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();
  if (!files.length) throw new Error("没有 gsc-pull-*.json，先跑 tools/gsc-pull-harbor.mjs");
  return path.join(dir, files[files.length - 1]);
}

const file = process.argv[2] ? path.resolve(process.argv[2]) : latestFile();
const payload = JSON.parse(fs.readFileSync(file, "utf8"));
// 用拉取时刻对应的「上海日期」作为快照日，避免 UTC 与 CST 差一天
const cstDate = new Date(payload.at).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const day = new Date(`${cstDate}T00:00:00+08:00`);

const sites = await prisma.site.findMany();
const bySlug = Object.fromEntries(sites.map((s) => [s.slug, s]));

let metricRows = 0;
let queryRows = 0;
const skipped = [];

for (const [slug, entry] of Object.entries(payload.sites ?? {})) {
  const site = bySlug[slug];
  if (!site) {
    skipped.push(`${slug}: unknown site`);
    continue;
  }
  if (!entry.totals) {
    skipped.push(`${slug}: ${entry.error ?? "no totals"}`);
    continue;
  }
  const t = entry.totals;
  await prisma.siteMetricDaily.upsert({
    where: { siteId_date: { siteId: site.id, date: day } },
    update: {
      impressions: t.impressions ?? null,
      clicks: t.clicks ?? null,
      ctr: t.ctr ?? null,
      avgPosition: t.avgPosition ?? null,
      source: "gsc",
    },
    create: {
      siteId: site.id,
      date: day,
      impressions: t.impressions ?? null,
      clicks: t.clicks ?? null,
      ctr: t.ctr ?? null,
      avgPosition: t.avgPosition ?? null,
      source: "gsc",
    },
  });
  metricRows += 1;

  await prisma.gscQueryDaily.deleteMany({ where: { siteId: site.id, date: day } });
  const qs = (entry.queries ?? []).filter((q) => q.query);
  if (qs.length) {
    await prisma.gscQueryDaily.createMany({
      data: qs.map((q) => ({
        siteId: site.id,
        date: day,
        query: q.query.slice(0, 200),
        page: "",
        impressions: q.impressions ?? 0,
        clicks: q.clicks ?? 0,
        position: 0,
      })),
    });
    queryRows += qs.length;
  }
}

console.log(
  JSON.stringify(
    { file, date: day.toISOString().slice(0, 10), metricRows, queryRows, skipped },
    null,
    1
  )
);
await prisma.$disconnect();
