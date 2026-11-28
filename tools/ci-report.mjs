#!/usr/bin/env node
/**
 * CI 回归结果入库：在 GitHub Actions / 部署流水线里跑完 regression 后调用。
 * 用法：
 *   node tools/ci-report.mjs --site=yuezi --status=pass --passed=12 --failed=0 --degraded=1 \
 *     --summary="部署后回归" --commit=abc123 --change-title="部署 yuezi 首页 FAQ"
 */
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

const base = process.env.HARBOR_URL || "http://127.0.0.1:4400";
const token = process.env.HARBOR_CI_TOKEN || process.env.HARBOR_CHANGE_TOKEN;
if (!token) {
  console.error("HARBOR_CI_TOKEN / HARBOR_CHANGE_TOKEN 未配置");
  process.exit(1);
}

const body = {
  site: args.site || null,
  status: args.status || "pass",
  passed: Number(args.passed ?? 0),
  failed: Number(args.failed ?? 0),
  degraded: Number(args.degraded ?? 0),
  summary: args.summary || null,
  reportUrl: args.report || null,
  commit: args.commit || null,
  environment: args.environment || "production",
  changeTitle: args["change-title"] || null,
  changeWhy: args["change-why"] || null,
  operator: args.operator || "ci",
};

const res = await fetch(`${base}/api/ci/regression`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-harbor-token": token },
  body: JSON.stringify(body),
});
const json = await res.json().catch(() => ({}));
if (!res.ok || !json.ok) {
  console.error("入库失败:", res.status, json);
  process.exit(1);
}
console.log("已入库:", json.runId, "change:", json.changeId);
