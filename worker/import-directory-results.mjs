import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const p = new PrismaClient();
const files = fs.readdirSync(path.join(ROOT, "data")).filter((f) => /^dir-results-[A-Z]\.json$/.test(f));
const seen = new Set();
let imported = 0;
for (const f of files) {
  let arr = [];
  try { arr = JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8")); } catch { continue; }
  if (!Array.isArray(arr)) continue;
  for (const r of arr) {
    if (!r || !r.directory || !r.site) continue;
    if (!/live|submitted|pending|queued/i.test(String(r.status))) continue;
    const key = `${r.directory}|${r.site}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let site = await p.site.findUnique({ where: { slug: String(r.site).toLowerCase() } });
    if (!site) site = await p.site.findFirst({ where: { name: String(r.site) } });
    if (!site) site = await p.site.findFirst({ where: { primaryDomain: { startsWith: String(r.site).toLowerCase().replace(/hk$|contracts$/, "") } } });
    if (!site) continue;
    const domain = String(r.directory).replace(/^www\./, "");
    let target = await p.backlinkTarget.findFirst({ where: { domain } });
    if (!target) target = await p.backlinkTarget.create({ data: { url: `https://${domain}/`, domain, name: domain, type: "外链目录", notes: "directory batch" } });
    const existing = await p.backlinkPlacement.findFirst({ where: { targetId: target.id, siteId: site.id } });
    const status = String(r.status) === "LIVE" ? "LIVE" : "SUBMITTED";
    const data = { status, liveUrl: r.listingUrl || null, submittedAt: new Date(), verifiedAt: status === "LIVE" ? new Date() : null, executedBy: "agent:directory" };
    if (existing) await p.backlinkPlacement.update({ where: { id: existing.id }, data });
    else await p.backlinkPlacement.create({ data: { targetId: target.id, siteId: site.id, destinationUrl: `https://${site.primaryDomain}/`, ...data } });
    imported++;
  }
}
const sites = await p.site.findMany();
for (const s of sites) {
  const rows = await p.backlinkPlacement.findMany({ where: { siteId: s.id, status: { in: ["LIVE", "SUBMITTED"] } }, include: { target: true } });
  const dirs = new Set(rows.map((r) => r.target.domain));
  console.log(s.slug, dirs.size, [...dirs].join(","));
}
console.log(JSON.stringify({ files, imported }));
await p.$disconnect();
