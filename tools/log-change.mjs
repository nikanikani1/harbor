#!/usr/bin/env node
/**
 * 变更登记 CLI：每次改站后由 AI/人执行，写进 Harbor ChangeLog。
 * 用法：
 *   node tools/log-change.mjs --site=yuezi --type=content \
 *     --title="首页加 FAQ" --why="香港月子中心排名 23.4" \
 *     --before="GSC 曝光 126" --after="待观察" --impact="排名/曝光"
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* optional */
}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=(.*)$/s);
    return m ? [m[1], m[2]] : [a.replace(/^--/, ""), true];
  })
);

if (!args.title || !args.type) {
  console.error("usage: node tools/log-change.mjs --type=deploy --title='...' [--site=yuezi] [--why=...] [--before=...] [--after=...] [--impact=...] [--evidence=...] [--operator=ai:dsh]");
  process.exit(1);
}

const base = process.env.HARBOR_URL || "http://127.0.0.1:4400";
const token = process.env.HARBOR_CHANGE_TOKEN;
if (!token) {
  console.error("HARBOR_CHANGE_TOKEN 未配置（.env）");
  process.exit(1);
}

const body = {
  site: args.site || null,
  type: args.type,
  title: args.title,
  why: args.why || null,
  before: args.before || null,
  after: args.after || null,
  impact: args.impact || null,
  evidenceUrl: args.evidence || null,
  operator: args.operator || "ai:dsh",
  severity: args.severity || "normal",
  tags: args.tags || null,
};

const res = await fetch(`${base}/api/changes`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-harbor-token": token },
  body: JSON.stringify(body),
});
const json = await res.json().catch(() => ({}));
if (!res.ok || !json.ok) {
  console.error("登记失败:", res.status, json);
  process.exit(1);
}
console.log("已登记:", json.change.id, json.change.type, json.change.title);
