/**
 * 同步「普通工具站」会话的每日外链台账：contract-site/docs/backlink-posted-log.csv
 * → BacklinkTarget / BacklinkPlacement（幂等，可每日跑）
 * 用法：node worker/sync-backlinks.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const ROOT = path.resolve(import.meta.dirname, "..");

function parseCSV(text) {
  const rows = [];
  let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i += 1; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

const DOMAIN_TO_SLUG = {
  "base64kit.com": "encodekit",
  "prettyxml.com": "xmlformatter",
  "headshotsnap.com": "headshotsnap",
  "stemextractor.com": "stemextractor",
  "tidycontracts.com": "tidytcontracts",
  "tidycontracts": "tidytcontracts",
  "fitout.hk": "fitout",
  "yuezi.hk": "yuezi",
  "moverscope.com": "movescope",
  "gethuemirror.com": "huemirror",
  "getyardcanvas.com": "yardcanvas",
  "encodekit": "encodekit",
  "xmlformatter": "xmlformatter",
  "headshotsnap": "headshotsnap",
  "stemextractor": "stemextractor",
  "tidytcontracts": "tidytcontracts",
  "fitouthk": "fitout",
  "yuezihk": "yuezi",
  "movescope": "movescope",
  "huemirror": "huemirror",
  "yardcanvas": "yardcanvas",
};

const file = path.resolve(ROOT, "..", "contract-site", "docs", "backlink-posted-log.csv");
const rows = parseCSV(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const head = rows[0];
const ix = Object.fromEntries(head.map((h, i) => [h, i]));
const sites = await prisma.site.findMany();
const bySlug = Object.fromEntries(sites.map((s) => [s.slug, s]));

let targets = 0, placements = 0, aggregates = 0;
for (const r of rows.slice(1)) {
  if (!r[ix.date]) continue;
  const rawUrl = (r[ix.url] || "").trim();
  if (!rawUrl) continue;
  const domain = rawUrl.replace(/^https?:\/\//, "").split("/")[0];
  const target = await prisma.backlinkTarget.upsert({
    where: { url: rawUrl },
    update: { domain, name: r[ix.site_domain] || domain, type: r[ix.type] || null, notes: (r[ix.note] || "").slice(0, 500) },
    create: { url: rawUrl, domain, name: r[ix.site_domain] || domain, type: r[ix.type] || null, notes: (r[ix.note] || "").slice(0, 500) },
  });
  targets += 1;

  const tokens = String(r[ix.target_sites] || "").split("+").map((s) => s.trim()).filter(Boolean);
  const siteSlugs = [];
  for (const t of tokens) {
    const slug = DOMAIN_TO_SLUG[t.toLowerCase()];
    if (slug) siteSlugs.push(slug);
  }
  if (!siteSlugs.length && /all-|sites-incl/i.test(tokens.join("+"))) {
    aggregates += 1;
    continue;
  }
  const rawStatus = (r[ix.status] || "").trim().toLowerCase();
  const status =
    rawStatus === "posted" || rawStatus === "paid" ? "SUBMITTED" :
    rawStatus === "pending" ? "QUEUED" :
    rawStatus === "pending-review" ? "PENDING_REVIEW" :
    rawStatus === "blocked" ? "BLOCKED" : "FAILED";
  const submittedAt = r[ix.date] ? new Date(`${r[ix.date]}T12:00:00+08:00`) : null;

  for (const slug of [...new Set(siteSlugs)]) {
    const site = bySlug[slug];
    if (!site) continue;
    const destinationUrl = `https://${site.primaryDomain ?? slug}/`;
    await prisma.backlinkPlacement.upsert({
      where: { targetId_siteId_destinationUrl: { targetId: target.id, siteId: site.id, destinationUrl } },
      update: { status, submittedAt, failureReason: status === "FAILED" || status === "BLOCKED" ? (r[ix.note] || rawStatus).slice(0, 300) : null, executedBy: "session:普通工具站" },
      create: { targetId: target.id, siteId: site.id, destinationUrl, status, submittedAt, failureReason: status === "FAILED" || status === "BLOCKED" ? (r[ix.note] || rawStatus).slice(0, 300) : null, executedBy: "session:普通工具站" },
    });
    placements += 1;
  }
}

const counts = await prisma.backlinkPlacement.groupBy({ by: ["status"], _count: { _all: true } });
console.log(JSON.stringify({ rows: rows.length - 1, targets, placements, aggregates, statuses: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) }));
await prisma.$disconnect();
