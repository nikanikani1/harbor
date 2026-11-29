/**
 * 独立看门狗：每 5 分钟由 Windows 计划任务运行（不依赖 daemon）。
 * 检查本地 Harbor、认证代理、Cloudflare Tunnel、公网入口；挂了就重启并推飞书。
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sendFeishu } from "./notify.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const LOG = path.join(ROOT, "logs", "watchdog.log");
fs.mkdirSync(path.dirname(LOG), { recursive: true });
const log = (...a) => {
  const line = `${new Date().toISOString()} ${a.join(" ")}`;
  fs.appendFileSync(LOG, line + "\n");
  console.log(line);
};

async function fetchStatus(url, timeout = 10000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeout), redirect: "manual" });
    return res.status;
  } catch {
    return 0;
  }
}

function start(script) {
  const child = spawn("wscript.exe", [path.join(ROOT, "scripts", script)], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
}

function tunnelRunning() {
  try {
    const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq cloudflared.exe", "/FO", "CSV", "/NH"], { encoding: "utf8" });
    return out.includes("cloudflared.exe");
  } catch {
    return false;
  }
}

const events = [];
let local = await fetchStatus("http://127.0.0.1:4400/api/health");
if (local !== 200) {
  events.push(`local health=${local}`);
  start("run-web.vbs");
  await new Promise((r) => setTimeout(r, 10000));
  local = await fetchStatus("http://127.0.0.1:4400/api/health");
  events.push(`after restart local=${local}`);
}

let proxy = await fetchStatus("http://127.0.0.1:4401/");
if (![200, 401].includes(proxy)) {
  events.push(`proxy=${proxy}`);
  start("run-proxy.vbs");
  await new Promise((r) => setTimeout(r, 3000));
  proxy = await fetchStatus("http://127.0.0.1:4401/");
  events.push(`after proxy restart=${proxy}`);
}

if (!tunnelRunning()) {
  events.push("cloudflared down");
  start("run-tunnel.vbs");
  await new Promise((r) => setTimeout(r, 5000));
  events.push(`tunnel restarted=${tunnelRunning()}`);
}

const publicStatus = await fetchStatus("https://harbor.moverscope.com/", 15000);
if (![200, 401].includes(publicStatus)) events.push(`public=${publicStatus}`);

if (events.length) {
  log("ALERT", events.join("; "), "local=", local, "proxy=", proxy, "public=", publicStatus);
  await sendFeishu(`Harbor watchdog 自愈\n${events.join("\n")}\nlocal=${local} proxy=${proxy} public=${publicStatus}`);
} else {
  log("OK", `local=${local} proxy=${proxy} public=${publicStatus}`);
}
