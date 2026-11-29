/**
 * 启动 cloudflared named tunnel（读取 secrets/tunnel-token.txt，自动去掉前缀），日志写 logs/tunnel.log。
 * 由 scripts/run-tunnel.vbs 调用；也用于 watchdog 自愈。
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const raw = fs.readFileSync(path.join(ROOT, "secrets", "tunnel-token.txt"), "utf8").trim();
const token = raw.replace(/^CLOUDFLARE_TUNNEL_TOKEN=/, "");
if (!token) {
  console.error("tunnel token empty");
  process.exit(1);
}
const log = fs.openSync(path.join(ROOT, "logs", "tunnel.log"), "a");
const child = spawn(path.join(ROOT, "bin", "cloudflared.exe"), ["--no-autoupdate", "--protocol", "http2", "tunnel", "run", "--token", token], {
  cwd: ROOT,
  detached: true,
  stdio: ["ignore", log, log],
  windowsHide: true,
});
child.unref();
console.log("cloudflared started pid", child.pid);
