/**
 * V0 外网入口的临时认证层：Basic Auth 反向代理。
 * cloudflared → 本文件(4401) → Next.js(4400)
 * 正式方案换成 Cloudflare Access（Google SSO）后即可删除。
 *
 * 用法：node --env-file=.env tools/auth-proxy.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* .env 可选 */
}

const PORT = Number(process.env.AUTH_PROXY_PORT || 4401);
const TARGET = new URL(process.env.AUTH_PROXY_TARGET || "http://127.0.0.1:4400");
const USER = process.env.HARBOR_USER || "harbor";
const PASS = process.env.HARBOR_PASS || "";

if (!PASS) {
  console.error("[auth-proxy] 未设置 HARBOR_PASS，拒绝以无密码方式暴露服务");
  process.exit(1);
}

const EXPECTED = "Basic " + Buffer.from(`${USER}:${PASS}`).toString("base64");

function unauthorized(res) {
  res.writeHead(401, {
    "WWW-Authenticate": 'Basic realm="Harbor", charset="UTF-8"',
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end("需要登录 Harbor");
}

const server = http.createServer((req, res) => {
  const auth = req.headers.authorization || "";
  if (auth !== EXPECTED) return unauthorized(res);

  const headers = { ...req.headers, host: TARGET.host };
  const proxyReq = http.request(
    {
      hostname: TARGET.hostname,
      port: TARGET.port || 80,
      path: req.url,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on("error", (e) => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end(`bad gateway: ${e.message}`);
  });
  req.pipe(proxyReq);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[auth-proxy] http://127.0.0.1:${PORT} -> ${TARGET.origin} (user=${USER})`);
});
