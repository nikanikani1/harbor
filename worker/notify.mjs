/**
 * 飞书通知（唯一来源：环境变量；不再多级 fallback 到旧群）。
 *
 * 2026-11-29 修正：历史上有多级 fallback（env → patrol/.feishu-webhook → 本地文件），
 * 而 patrol 里的 webhook 指向客资群（…901c25），env 丢失时会静默发错群。
 * 现在只认显式环境变量；缺失即报错，宁可失败也不发错群。
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";

dns.setDefaultResultOrder("ipv4first");

const ROOT = path.resolve(import.meta.dirname, "..");

export function loadWebhook() {
  const env = process.env.FEISHU_WEBHOOK?.trim();
  if (env) return { url: env, source: "env:FEISHU_WEBHOOK" };
  if (process.env.FEISHU_ALLOW_FILE_FALLBACK === "1") {
    const file = path.join(ROOT, "..", "sites", "_ops", "patrol", ".feishu-webhook");
    try {
      const text = fs.readFileSync(file, "utf8").trim();
      if (text) return { url: text, source: `file:${file}` };
    } catch {
      /* ignore */
    }
  }
  return null;
}

async function postWebhook(url, text, source) {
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
      console.log(`[feishu] attempt ${attempt}: http=${res.status} code=${json.code ?? json.StatusCode ?? "?"} ${ok ? "sent" : "failed"} source=${source}`);
      if (ok) return true;
    } catch (e) {
      console.log(`[feishu] attempt ${attempt} error: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, attempt * 1200));
  }
  return false;
}

/** 发到系统群（FEISHU_WEBHOOK）。 */
export async function sendFeishu(text) {
  const found = loadWebhook();
  if (!found) {
    console.error("[feishu] 失败：未设置 FEISHU_WEBHOOK（且未允许文件 fallback）——拒绝发送，避免发错群");
    return false;
  }
  return postWebhook(found.url, text, found.source);
}

/** 发到指定环境变量对应的群（供 MonitorChannel.webhookRef 使用）。 */
export async function sendFeishuTo(envName, text) {
  const url = envName ? process.env[envName]?.trim() : null;
  if (!url) {
    console.error(`[feishu] 失败：环境变量 ${envName ?? "(empty)"} 未配置`);
    return false;
  }
  return postWebhook(url, text, `env:${envName}`);
}

if (process.argv[1] && process.argv[1].endsWith("notify.mjs")) {
  const text = process.argv.slice(2).join(" ") || "Harbor 通知测试";
  sendFeishu(text).then((ok) => process.exit(ok ? 0 : 1));
}
