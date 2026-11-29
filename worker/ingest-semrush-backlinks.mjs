import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const prisma = new PrismaClient();
const dir = path.join(ROOT, "data");
const files = fs.readdirSync(dir).filter((f) => /^semrush-backlinks-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
const file = path.join(dir, files[files.length - 1]);
const j = JSON.parse(fs.readFileSync(file, "utf8"));
const cst = new Date(j.at).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const date = new Date(`${cst}T00:00:00+08:00`);
const sites = await prisma.site.findMany();
const bySlug = Object.fromEntries(sites.map((s) => [s.slug, s]));
let n = 0;
for (const [slug, v] of Object.entries(j.sites)) {
  const site = bySlug[slug];
  if (!site || v.error) continue;
  await prisma.backlinkSnapshot.upsert({
    where: { siteId_date: { siteId: site.id, date } },
    update: { referringDomains: v.referringDomains, backlinks: v.backlinks, authorityScore: v.authorityScore, source: "semrush" },
    create: { siteId: site.id, date, referringDomains: v.referringDomains, backlinks: v.backlinks, authorityScore: v.authorityScore, source: "semrush" },
  });
  n += 1;
}
console.log(JSON.stringify({ file, date: date.toISOString().slice(0, 10), rows: n }));
await prisma.$disconnect();
