/**
 * 导入 okknit 会员库最新爬取结果：按域名去重，补元数据；并给每站排 20 条 QUEUED（当天/次日）。
 * 用法：node worker/import-okknit-latest.mjs [--queue=20]
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const p = new PrismaClient();
const files = fs.readdirSync(path.join(ROOT, "data")).filter((f) => /^okknit-latest-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
if (!files.length) { console.error("no okknit-latest json"); process.exit(1); }
const latest = JSON.parse(fs.readFileSync(path.join(ROOT, "data", files[files.length - 1]), "utf8"));
const queueArg = process.argv.find((a) => a.startsWith("--queue="));
const queueN = Number(queueArg?.split("=")[1] ?? 20);

const dofollow = (tech) => /dofollow/i.test(tech) ? true : /nofollow/i.test(tech) ? false : null;
const statusMap = (s) => /已失效/.test(s) ? "DEAD" : /可用/.test(s) ? "ACTIVE" : "CANDIDATE";

let created = 0, updated = 0;
for (const item of latest.items) {
  const domain = String(item.domain || "").toLowerCase().trim();
  if (!domain) continue;
  const url = /^https?:\/\//.test(item.example || "") ? item.example : `https://${domain}/`;
  const existing = await p.backlinkTarget.findFirst({ where: { domain } });
  const data = {
    url,
    domain,
    name: domain,
    type: item.type || null,
    dr: Number.isFinite(Number.parseInt(item.weight, 10)) ? Number.parseInt(item.weight, 10) : null,
    dofollow: dofollow(item.tech || ""),
    score: Number.isFinite(Number.parseInt(item.weight, 10)) ? Number.parseInt(item.weight, 10) : null,
    status: statusMap(item.status || ""),
    notes: `okknit ${item.tech || ""}；${item.status || ""}${item.note ? `；${item.note}` : ""}`.slice(0, 900),
    lastCheckedAt: new Date(),
  };
  if (existing) {
    try {
      await p.backlinkTarget.update({ where: { id: existing.id }, data });
      updated++;
    } catch (e) {
      if (e.code !== "P2002") throw e;
      const { url, ...rest } = data;
      await p.backlinkTarget.update({ where: { id: existing.id }, data: rest });
      updated++;
    }
  } else {
    try {
      await p.backlinkTarget.create({ data });
      created++;
    } catch (e) {
      if (e.code !== "P2002") throw e;
    }
  }
}

// 每站排 queueN 条（今天/次日共用）
const sites = await p.site.findMany();
const candidates = await p.backlinkTarget.findMany({
  where: { status: { in: ["ACTIVE", "CANDIDATE"] } },
  orderBy: [{ dr: "desc" }],
  take: 3000,
});
let queued = 0;
for (const site of sites) {
  const used = new Set((await p.backlinkPlacement.findMany({ where: { siteId: site.id }, select: { targetId: true } })).map((x) => x.targetId));
  let n = 0;
  for (const t of candidates) {
    if (n >= queueN) break;
    if (used.has(t.id)) continue;
    await p.backlinkPlacement.create({
      data: { targetId: t.id, siteId: site.id, destinationUrl: `https://${site.primaryDomain ?? site.slug}/`, status: "QUEUED", executedBy: "okknit-member:2026-12-01" },
    });
    used.add(t.id); n++; queued++;
  }
  console.log(site.slug, "queued", n);
}
console.log(JSON.stringify({ file: files[files.length - 1], total: latest.items.length, created, updated, queued }));
await p.$disconnect();
