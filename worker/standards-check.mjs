/**
 * 仓库标准检查（warn-only，不阻断）：写入 RepoStandard / StandardCheck，并生成 data/standards-report.json。
 * 规则来自 PIPELINE.md 与 WORKBENCH-V2.md 的 Definition of Done。
 * 用法：node worker/standards-check.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const prisma = new PrismaClient();

const STANDARDS = [
  { key: "remote", name: "每个代码资产有 GitHub remote", rule: "git remote origin 存在", severity: "fail" },
  { key: "branch", name: "默认分支符合约定", rule: "sites-static/movers=master；paid-tools/contract-site=main", severity: "warn" },
  { key: "ci", name: "有 CI workflow（verify-only）", rule: ".github/workflows 至少 1 个 yml，不部署", severity: "warn" },
  { key: "env", name: ".env 未被提交", rule: ".env / .env.local 不在 git index", severity: "fail" },
  { key: "paths", name: "脚本不硬编码本机绝对路径", rule: "脚本中无 D:/ai-workspace", severity: "warn" },
  { key: "commit", name: "近 30 天有提交", rule: "最近提交 <= 30 天", severity: "warn" },
  { key: "clean", name: "工作区干净（改完已提交）", rule: "git status 无未提交文件", severity: "warn" },
];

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
  const add = (key, status, detail) => checks.push({ key, status, detail });

  const remote = git(r.path, ["remote", "get-url", "origin"]);
  add("remote", remote ? "pass" : "fail", remote ?? "无 remote");

  const branch = git(r.path, ["rev-parse", "--abbrev-ref", "HEAD"]);
  add("branch", branch === r.branch ? "pass" : "warn", `当前 ${branch ?? "unknown"}`);

  const ci = git(r.path, ["ls-files", ".github/workflows"]);
  add("ci", ci ? "pass" : "warn", ci ? `${(ci.match(/\.ya?ml$/gm) || []).length} 个` : "缺 CI");

  const envTracked = git(r.path, ["ls-files", ".env", ".env.local"]);
  add("env", envTracked ? "fail" : "pass", envTracked || "未跟踪");

  const hardcoded = git(r.path, ["grep", "-n", "-I", "D:/ai-workspace", "--", "*.mjs", "*.js", "*.yml", "*.yaml"]);
  add("paths", hardcoded ? "warn" : "pass", hardcoded ? `${hardcoded.split("\n").length} 处` : "无");

  const last = git(r.path, ["log", "-1", "--format=%cs"]);
  const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : null;
  add("commit", days != null && days <= 30 ? "pass" : "warn", last ? `${last}（${days} 天前）` : "无提交");

  const dirty = git(r.path, ["status", "--short"]);
  add("clean", dirty ? "warn" : "pass", dirty ? `${dirty.split("\n").length} 个未提交` : "clean");

  results.push({ repo: r.key, path: r.path, checks });
}

// 规则定义入库（幂等）
for (const s of STANDARDS) {
  await prisma.repoStandard.upsert({
    where: { key: s.key },
    update: { name: s.name, rule: s.rule, severity: s.severity, enabled: true },
    create: { key: s.key, name: s.name, rule: s.rule, severity: s.severity },
  });
}

// 检查结果入库
const rows = [];
for (const r of results) {
  for (const c of r.checks) {
    rows.push({ repo: r.repo, standardKey: c.key, status: c.status, detail: c.detail, mode: "warn-only" });
  }
}
await prisma.standardCheck.createMany({ data: rows });
// 保留 90 天
await prisma.standardCheck.deleteMany({ where: { checkedAt: { lt: new Date(Date.now() - 90 * 86400000) } } });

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
fs.writeFileSync(path.join(ROOT, "data", "standards-report.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ rows: rows.length, totals: summary.totals }, null, 1));

await prisma.$disconnect();
