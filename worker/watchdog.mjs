/**
 * 独立看门狗：每 5 分钟由 Windows 计划任务运行（不依赖 daemon）。
 * 关键改进：只在「状态变化/连续失败达到阈值/6 小时未恢复」时发飞书，避免每 5 分钟刷屏。
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sendFeishu } from "./notify.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const LOG = path.join(ROOT, "logs", "watchdog.log");
const STATE_FILE = path.join(ROOT, "logs", "watchdog-state.json");
fs.mkdirSync(path.dirname(LOG), { recursive: true });
const log = (...a) => {
  const line = `${new Date().toISOString()} ${a.join(" ")}`;
  fs.appendFileSync(LOG, line + "\n");
  console.log(line);
};
const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
state.publicFails = state.publicFails ?? 0;
state.lastAlertAt = state.lastAlertAt ?? 0;
state.mode = state.mode ?? "OK";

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
    return execFileSync("tasklist", ["/FI", "IMAGENAME eq cloudflared.exe", "/FO", "CSV", "/NH"], { encoding: "utf8" }).includes("cloudflared.exe");
  } catch { return false; }
}
async function notify(text) {
  state.lastAlertAt = Date.now();
  await sendFeishu(text);
}

const hard = [];
let local = await fetchStatus("http://127.0.0.1:4400/api/health");
let health = null;
try {
  const r = await fetch("http://127.0.0.1:4400/api/health", { signal: AbortSignal.timeout(10000) });
  health = await r.json();
} catch {}
if (local === 503 && health?.checks?.daemon && !health.checks.daemon.ok) {
  hard.push("daemon_down");
  start("run-worker.vbs");
  await new Promise((r) => setTimeout(r, 8000));
}
if (local === 0) {
  hard.push(`local=${local}`);
  start("run-web.vbs");
  await new Promise((r) => setTimeout(r, 10000));
  local = await fetchStatus("http://127.0.0.1:4400/api/health");
  hard.push(`local_after=${local}`);
}
let proxy = await fetchStatus("http://127.0.0.1:4401/");
if (![200, 401].includes(proxy)) {
  hard.push(`proxy=${proxy}`);
  start("run-proxy.vbs");
  await new Promise((r) => setTimeout(r, 3000));
  proxy = await fetchStatus("http://127.0.0.1:4401/");
  hard.push(`proxy_after=${proxy}`);
}
if (!tunnelRunning()) {
  hard.push("cloudflared_down");
  start("run-tunnel.vbs");
  await new Promise((r) => setTimeout(r, 5000));
}
const publicStatus = await fetchStatus("https://harbor.moverscope.com/", 15000);

const publicOk = [200, 401].includes(publicStatus);
if (publicOk) state.publicFails = 0;
else state.publicFails += 1;

const hardFail = hard.length > 0 || local !== 200 || ![200, 401].includes(proxy);
let shouldAlert = false;
let reason = "";
if (hardFail) {
  state.mode = "HARD";
  if (state.lastAlertAt === 0 || Date.now() - state.lastAlertAt > 3600000) shouldAlert = true;
  reason = `hard: ${hard.join("; ") || `local=${local} proxy=${proxy}`}`;
} else if (state.publicFails >= 3) {
  if (Date.now() - (state.lastTunnelRestart || 0) > 1800000) {
    try { execFileSync("taskkill", ["/IM", "cloudflared.exe", "/F"], { stdio: "ignore" }); } catch {}
    start("run-tunnel.vbs");
    state.lastTunnelRestart = Date.now();
    hard.push("tunnel_restarted");
    await new Promise((r) => setTimeout(r, 10000));
  }
  if (state.mode !== "PUBLIC_DEGRADED" || Date.now() - state.lastAlertAt > 6 * 3600000) shouldAlert = true;
  state.mode = "PUBLIC_DEGRADED";
  reason = `public down x${state.publicFails} (local/proxy OK)`;
} else if (state.mode === "PUBLIC_DEGRADED" || state.mode === "HARD") {
  state.mode = "OK";
  shouldAlert = true;
  reason = "recovered";
}

if (shouldAlert) {
  log("ALERT", reason, "local=", local, "proxy=", proxy, "public=", publicStatus);
  await notify(`Harbor watchdog ${reason}\nlocal=${local} proxy=${proxy} public=${publicStatus}\n（同状态不会每 5 分钟重复，恢复或 6 小时后再提醒）`);
} else {
  log("OK", `local=${local} proxy=${proxy} public=${publicStatus} publicFails=${state.publicFails} mode=${state.mode}`);
}
fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
