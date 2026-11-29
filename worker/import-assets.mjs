/**
 * 导入外部资产：外链渠道 CSV → BacklinkTarget/Placement；Semrush 词库 JSON → KeywordIdea；
 * 并登记两个 Semrush 账号（到期日待补）。
 * 用法：node worker/import-assets.mjs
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

const sites = await prisma.site.findMany();
const bySlug = Object.fromEntries(sites.map((s) => [s.slug, s]));

// ---------- 外链库 ----------
const csvPath = path.resolve(ROOT, "..", "sites", "_ops", "backlinks", "channels-2026-11-12.csv");
const rows = parseCSV(fs.readFileSync(csvPath, "utf8").replace(/^\uFEFF/, ""));
const head = rows[0];
const ix = Object.fromEntries(head.map((h, i) => [h, i]));
let targets = 0, placements = 0, skipped = 0;

for (const r of rows.slice(1)) {
  if (!r[ix.id]) continue;
  const url = (r[ix.url] || "").trim();
  const domain = url.replace(/^https?:\/\//, "").split("/")[0];
  if (!domain) { skipped += 1; continue; }
  const rawStatus = (r[ix.status] || "").trim();
  const status =
    rawStatus === "未做" ? "CANDIDATE" :
    rawStatus === "不適用" ? "SKIPPED" :
    rawStatus.startsWith("需") || rawStatus.includes("連不上") || rawStatus.includes("连不上") || rawStatus.includes("失效") || rawStatus.includes("未驗") || rawStatus.includes("未验") ? "BLOCKED" : "CANDIDATE";
  const dofollow = String(r[ix.dofollow] || "").toLowerCase() === "yes" ? true : String(r[ix.dofollow] || "").toLowerCase() === "no" ? false : null;
  const drNum = Number.parseInt(r[ix.dr], 10);
  const target = await prisma.backlinkTarget.upsert({
    where: { url },
    update: {
      domain,
      name: r[ix.channel],
      type: r[ix.type] || null,
      dr: Number.isFinite(drNum) ? drNum : null,
      dofollow,
      requiresAccount: /账号|帳號|注册|登錄|登录/.test(rawStatus),
      requiresReview: /审核|審核/.test(rawStatus) || String(r[ix.need_review]).toLowerCase() === "yes",
      status,
      notes: [r[ix.requirement], r[ix.account_notes]].filter(Boolean).join("\n").slice(0, 1500),
    },
    create: {
      url,
      domain,
      name: r[ix.channel],
      type: r[ix.type] || null,
      dr: Number.isFinite(drNum) ? drNum : null,
      dofollow,
      requiresAccount: /账号|帳號|注册|登錄|登录/.test(rawStatus),
      requiresReview: /审核|審核/.test(rawStatus) || String(r[ix.need_review]).toLowerCase() === "yes",
      status,
      notes: [r[ix.requirement], r[ix.account_notes]].filter(Boolean).join("\n").slice(0, 1500),
    },
  });
  targets += 1;

  const applicable = r[ix.applicable_site] === "both" ? ["yuezi", "fitout"] : [r[ix.applicable_site]];
  for (const slug of applicable) {
    const site = bySlug[slug];
    if (!site) continue;
    const destinationUrl = `https://${site.primaryDomain ?? site.slug}/`;
    const submittedAt = r[ix.submit_date] ? new Date(`${r[ix.submit_date]}T12:00:00+08:00`) : null;
    const blocked = status === "BLOCKED" || rawStatus === "不適用";
    const pStatus = blocked ? (submittedAt ? "FAILED" : "BLOCKED") : "QUEUED";
    await prisma.backlinkPlacement.upsert({
      where: { targetId_siteId_destinationUrl: { targetId: target.id, siteId: site.id, destinationUrl } },
      update: {
        status: pStatus,
        submittedAt,
        failureReason: blocked ? rawStatus.slice(0, 200) : null,
        executedBy: "import:2026-11-12",
      },
      create: {
        targetId: target.id,
        siteId: site.id,
        destinationUrl,
        status: pStatus,
        submittedAt,
        failureReason: blocked ? rawStatus.slice(0, 200) : null,
        executedBy: "import:2026-11-12",
      },
    });
    placements += 1;
  }
}

// ---------- Semrush 词库 ----------
const kwPath = path.resolve(ROOT, "..", "contract-site", "docs", "vertical-keywords-2026-11-24.json");
const kw = JSON.parse(fs.readFileSync(kwPath, "utf8"));
let keywords = 0;
for (const [phrase, v] of Object.entries(kw)) {
  const volume = Number.parseInt(String(v.volume ?? "").replace(/[^\d]/g, ""), 10);
  const kd = Number.parseInt(String(v.kd ?? "").replace(/[^\d]/g, ""), 10);
  const p = phrase.toLowerCase();
  const type = /calculator|converter|generator|formatter|compressor|editor|checker|tool|maker|template/.test(p) ? "tool"
    : /near me|plumber|electrician|tutor|storage|rent|cleaning|movers|lawyer|dentist|contractor|handyman/.test(p) ? "local"
    : /how |what |guide|vs |best |list|ideas|examples/.test(p) ? "blog"
    : "other";
  const intent = /near me|rent|price|cost|service|hire|quote/.test(p) ? "local"
    : /buy|download|template|tool|generator|calculator/.test(p) ? "transactional"
    : /how |what |guide|vs |best /.test(p) ? "informational" : "commercial";
  await prisma.keywordIdea.upsert({
    where: { phrase },
    update: { volume: Number.isFinite(volume) ? volume : null, kd: Number.isFinite(kd) ? kd : null, type, intent, source: "semrush-csv", account: "nikawang" },
    create: { phrase, volume: Number.isFinite(volume) ? volume : null, kd: Number.isFinite(kd) ? kd : null, type, intent, source: "semrush-csv", account: "nikawang", status: "IDEA" },
  });
  keywords += 1;
}

// ---------- Semrush 账号资产 ----------
for (const [label, account] of [["Semrush 主账号", "nikawang"], ["Semrush 副账号", "nikawang2"]]) {
  await prisma.credential.upsert({
    where: { service_label: { service: "Semrush", label } },
    update: { account, status: "active", notes: "账号资产；到期日待核对（Semrush 后台 → 订阅）" },
    create: { service: "Semrush", label, account, credentialRef: "browser-session", status: "active", quotaUnit: "keywords/month", notes: "账号资产；到期日待核对（Semrush 后台 → 订阅）" },
  });
}

console.log(JSON.stringify({ targets, placements, keywords, skipped }));
await prisma.$disconnect();
