/**
 * 仓库标准检查（warn-only，不阻断）：对比 RepoStandard 规则，输出 data/standards-report.json。
 * 规则来自 harbor/docs/PIPELINE.md 与 workbench-design/WORKBENCH-V2.md 的 Definition of Done。
 * 用法：node worker/standards-check.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const REPOS = [
  { key: "sites-static", path: "D:/ai-workspace/sites", branch: "master" },
  { key: "paid-tools", path: "D:/ai-workspace/paid-tools", branch: "main" },
  { key: "contract-site", path: "D:/ai-workspace/contract-site", branch: "main" },
  { key: "movers", path: "D:/ai-workspace/movers", branch: "master" },
];

function git(repo, args) {
  try {
    return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", timeout: 20000 }).trim();
  } catch {
    return null;
  }
}

const results = [];
for (const r of REPOS) {
  const checks = [];
  const add = (rule, status, detail) => checks.push({ rule, status, detail });

  const remote = git(r.path, ["remote", "get-url", "origin"]);
  add("每个代码资产有 GitHub remote", remote ? "pass" : "fail", remote ?? "无 remote");

  const branch = git(r.path, ["rev-parse", "--abbrev-ref", "HEAD"]);
  add(`默认分支为 ${r.branch}`, branch === r.branch ? "pass" : "warn", `当前 ${branch ?? "unknown"}`);

  const ci = git(r.path, ["ls-files", ".github/workflows"]);
  add("有 CI workflow（verify-only）", ci ? "pass" : "warn", ci ? `${(ci.match(/\.ya?ml$/gm) || []).length} 个` : "缺 CI");

  const envTracked = git(r.path, ["ls-files", ".env", ".env.local"]);
  add(".env / .env.local 未被提交", envTracked ? "fail" : "pass", envTracked || "未跟踪");

  const hardcoded = git(r.path, ["grep", "-n", "-I", "D:/ai-workspace", "--", "*.mjs", "*.js", "*.yml", "*.yaml"]);
  add("脚本不硬编码本机绝对路径", hardcoded ? "warn" : "pass", hardcoded ? `${hardcoded.split("\n").length} 处` : "无");

  const last = git(r.path, ["log", "-1", "--format=%cs"]);
  const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : null;
  add("近 30 天有提交", days != null && days <= 30 ? "pass" : "warn", last ? `${last}（${days} 天前）` : "无提交");

  const dirty = git(r.path, ["status", "--short"]);
  add("工作区干净（改完已提交）", dirty ? "warn" : "pass", dirty ? `${dirty.split("\n").length} 个未提交` : "clean");

  results.push({ repo: r.key, path: r.path, checks });
}

const summary = {
  at: new Date().toISOString(),
  mode: "warn-only",
  repos: results,
  totals: results.reduce(
    (a, r) => {
      for (const c of r.checks) a[c.status] = (a[c.status] ?? 0) + 1;
      return a;
    },
    { pass: 0, warn: 0, fail: 0 }
  ),
};

const out = path.join(ROOT, "data", "standards-report.json");
fs.writeFileSync(out, JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ out, totals: summary.totals }, null, 1));
if (summary.totals.fail > 0) {
  console.log("fail 项（warn-only，不阻断）：");
  for (const r of results) for (const c of r.checks) if (c.status === "fail") console.log(`- ${r.repo}: ${c.rule} (${c.detail})`);
}
