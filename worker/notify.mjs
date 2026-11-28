/**
 * 飞书自定义机器人通知（V0）。
 * webhook 查找顺序：FEISHU_WEBHOOK → sites/_ops/patrol/.feishu-webhook
 * 用法：node worker/notify.mjs "测试消息"
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";

dns.setDefaultResultOrder("ipv4first");

const ROOT = path.resolve(import.meta.dirname, "..");

export function loadWebhook() {
  if (process.env.FEISHU_WEBHOOK) return process.env.FEISHU_WEBHOOK.trim();
  const candidates = [
    path.join(ROOT, "..", "sites", "_ops", "patrol", ".feishu-webhook"),
    path.join(ROOT, ".feishu-webhook"),
  ];
  for (const file of candidates) {
    try {
      const text = fs.readFileSync(file, "utf8").trim();
      if (text) return text;
    } catch {
      /* 继续找下一个 */
    }
  }
  return null;
}

export async function sendFeishu(text) {
  const url = loadWebhook();
  if (!url) {
    console.log("[feishu] skipped: no webhook");
    return false;
  }
  const body = JSON.stringify({ msg_type: "text", content: { text } });
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body,
        signal: AbortSignal.timeout(15000),
      });
      const json = await res.json().catch(() => ({}));
      const ok = res.ok && (json.code === 0 || json.StatusCode === 0 || json.code === undefined);
      console.log(`[feishu] attempt ${attempt}: http=${res.status} code=${json.code ?? json.StatusCode ?? "?"} ${ok ? "sent" : "failed"}`);
      if (ok) return true;
    } catch (e) {
      console.log(`[feishu] attempt ${attempt} error: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, attempt * 1200));
  }
  return false;
}

if (process.argv[1] && process.argv[1].endsWith("notify.mjs")) {
  const text = process.argv.slice(2).join(" ") || "Harbor 通知测试";
  sendFeishu(text).then((ok) => process.exit(ok ? 0 : 1));
}
