#!/usr/bin/env node
/**
 * Harbor 站点回归测试（Regression Suite）
 * =====================================================================
 * 目的：每次改代码 / 部署后，用一条命令证明「其它功能没坏」。
 *
 * 特点：
 *   - 完全独立：只用 Node 内置模块（fetch / tls / fs），不依赖 Prisma、不连数据库、不需要 pnpm install
 *   - 只读：只发 GET/HEAD（GET 用于内容断言，HEAD 可用于轻量探测），绝不提交表单、不触发支付、不发邮件
 *   - 分级：pass / warn / degraded / fail / skipped，站点状态取最差项
 *   - 抗抖动：网络类错误自动重试 1 次；首页 DNS/超时失败时短路跳过其余项，避免长时间空转
 *   - 可接入流水线：--json 纯 JSON 输出、--baseline 对比基线、--save-baseline 存基线、fail>0 退出码 1
 *
 * 用法：
 *   node harbor/worker/regression.mjs                          # 全部站（默认并发 3、单请求超时 10s）
 *   node harbor/worker/regression.mjs --site=yuezi             # 只跑一个站（可重复，slug / 域名 / 别名均可）
 *   node harbor/worker/regression.mjs --site=base64kit.com --json
 *   node harbor/worker/regression.mjs --json --out=run.json    # 同时落盘（供历史留档）
 *   node harbor/worker/regression.mjs --baseline=baseline.json # 对比上次结果，列出「变差/修好」的检查项
 *   node harbor/worker/regression.mjs --save-baseline=baseline.json
 *   node harbor/worker/regression.mjs --strict                 # warn 也视为失败（发版门禁用）
 *   node harbor/worker/regression.mjs --list                   # 列出配置里的站点与检查数
 *
 * 退出码：有 fail → 1；--strict 时 warn 或 fail → 1；否则 0
 *
 * 配置：harbor/data/regression-targets.json（每站：关键路径、内容标记、API 白名单、期望状态）
 */

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import tls from "node:tls";
import dns from "node:dns";

// 本机 IPv6 只有半连通（真实踩坑：www.* 偶发 UND_ERR_CONNECT_TIMEOUT、10s 才超时）。
// 强制解析优先 IPv4，可显著降低连接类误报；如部署环境 IPv6 正常也无副作用。
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  /* 老版本 Node 不支持则忽略 */
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HARBOR_ROOT = path.resolve(HERE, "..");
const DEFAULT_CONFIG_PATH = path.join(HARBOR_ROOT, "data", "regression-targets.json");

/* ------------------------------------------------------------------ *
 * 1. CLI
 * ------------------------------------------------------------------ */

function parseCli(argv) {
  const opts = {
    config: DEFAULT_CONFIG_PATH,
    sites: [],
    json: false,
    out: "",
    baseline: "",
    saveBaseline: "",
    concurrency: null,
    timeout: null,
    retries: null,
    strict: false,
    quiet: false,
    help: false,
    list: false,
  };
  for (const raw of argv) {
    const a = raw.trim();
    if (a === "--json") opts.json = true;
    else if (a === "--strict") opts.strict = true;
    else if (a === "--quiet") opts.quiet = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--list") opts.list = true;
    else if (a.startsWith("--site=")) opts.sites.push(a.slice("--site=".length));
    else if (a.startsWith("--config=")) opts.config = path.resolve(a.slice("--config=".length));
    else if (a.startsWith("--out=")) opts.out = path.resolve(a.slice("--out=".length));
    else if (a.startsWith("--baseline=")) opts.baseline = path.resolve(a.slice("--baseline=".length));
    else if (a.startsWith("--save-baseline=")) opts.saveBaseline = path.resolve(a.slice("--save-baseline=".length));
    else if (a.startsWith("--concurrency=")) opts.concurrency = Number(a.slice("--concurrency=".length));
    else if (a.startsWith("--timeout=")) opts.timeout = Number(a.slice("--timeout=".length));
    else if (a.startsWith("--retries=")) opts.retries = Number(a.slice("--retries=".length));
    else if (!a.startsWith("-")) opts.sites.push(a);
  }
  return opts;
}

const opts = parseCli(process.argv.slice(2));
// --json 模式下 stdout 只能有 JSON，人看的日志改走 stderr
const info = (...args) => {
  if (opts.json || opts.quiet) console.error(...args);
  else console.log(...args);
};
const log = (...args) => {
  if (!opts.json) console.log(...args);
};

const HELP = `Harbor 站点回归测试

用法：
  node worker/regression.mjs [选项]

选项：
  --site=<slug|域名|别名>   只跑指定站，可重复；匹配不上则报错退出
  --json                   stdout 输出纯 JSON（日志走 stderr），供流水线解析
  --out=<file>             把 JSON 结果另存一份（历史留档 / 基线）
  --baseline=<file>       对比此前 JSON 结果，列出变差(worse)与修好(fixed)的检查项
  --save-baseline=<file>  把本次结果存为基线
  --concurrency=<n>       站点级并发，默认取配置（3）
  --timeout=<ms>          单请求超时，默认取配置（10000）
  --retries=<n>           网络类错误重试次数，默认取配置（1）
  --strict                warn 也视为失败（发版门禁用）
  --list                  只列出配置中的站点与检查数
  --quiet                 只打印最终汇总行
  -h, --help              打印本帮助

退出码：fail>0 → 1；--strict 时 warn>0 也 → 1；否则 0
`;

const RANK = { pass: 0, skipped: 0, degraded: 1, warn: 2, fail: 3 };
const GRADE_LABEL = { pass: "PASS", warn: "WARN", degraded: "DEGR", fail: "FAIL", skipped: "SKIP" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ *
 * 2. 配置加载
 * ------------------------------------------------------------------ */

function die(message) {
  console.error(`[regression] ${message}`);
  process.exit(2);
}

let config;
try {
  config = JSON.parse(await readFile(opts.config, "utf8"));
} catch (e) {
  die(`无法读取配置 ${opts.config}：${e.message}`);
}
if (!config || !Array.isArray(config.sites) || !config.sites.length) die(`配置缺少 sites[]：${opts.config}`);

const defaults = {
  timeoutMs: 10000,
  retries: 1,
  concurrency: 3,
  slowMs: 3000,
  sslMinDays: 14,
  assetMax: 3,
  userAgent: "HarborRegression/1.0 (read-only GET/HEAD; site regression suite)",
  ...(config.defaults || {}),
};
const timeoutMs = Number.isFinite(opts.timeout) && opts.timeout > 0 ? opts.timeout : defaults.timeoutMs;
const retries = Number.isFinite(opts.retries) && opts.retries >= 0 ? opts.retries : defaults.retries;
const concurrency = Number.isFinite(opts.concurrency) && opts.concurrency > 0 ? opts.concurrency : defaults.concurrency;

// 站点筛选：slug / domain / aliases 任一匹配
const allSites = config.sites;
const selected = opts.sites.length
  ? allSites.filter((s) =>
      opts.sites.some((q) => {
        const needle = q.toLowerCase();
        return (
          String(s.slug).toLowerCase() === needle ||
          String(s.domain).toLowerCase() === needle ||
          (s.aliases || []).some((a) => String(a).toLowerCase() === needle)
        );
      })
    )
  : allSites;
if (opts.sites.length && !selected.length) {
  die(`--site 没有匹配到任何站：${opts.sites.join(", ")}；可选：${allSites.map((s) => s.slug).join(", ")}`);
}

/* ------------------------------------------------------------------ *
 * 3. 底层：请求 / 错误分类 / TLS / 内容匹配
 * ------------------------------------------------------------------ */

function classifyError(e) {
  const name = e?.name || "";
  const code = e?.cause?.code || e?.code || "";
  if (name === "TimeoutError" || name === "AbortError") return "timeout";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "dns";
  if (code === "ECONNREFUSED") return "refused";
  if (code === "ECONNRESET" || code === "UND_ERR_SOCKET") return "reset";
  if (code === "CERT_HAS_EXPIRED" || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE") return "tls";
  if (code === "UND_ERR_CONNECT_TIMEOUT") return "connect-timeout";
  return code || name || "network";
}

/**
 * 单次 HTTP 请求（带网络错误重试）。
 * @returns {{ok:boolean,status:number,ms:number,finalUrl:string,location:string,contentType:string,body:string,attempts:number,error:string}}
 */
async function request(url, { method = "GET", timeout = timeoutMs, retries: r = retries, redirect = "follow", readBody = true, headers = {} } = {}) {
  let last = null;
  let totalMs = 0; // 含重试的总耗时：报告里的「用了多久」必须真实，否则会漏掉被重试吸收的抖动
  for (let attempt = 0; attempt <= r; attempt += 1) {
    const started = Date.now();
    try {
      const res = await fetch(url, {
        method,
        redirect,
        signal: AbortSignal.timeout(timeout),
        headers: { "user-agent": defaults.userAgent, accept: "text/html,application/json,*/*", ...headers },
      });
      let body = "";
      if (readBody && method !== "HEAD") {
        try {
          body = await res.text();
        } catch {
          body = "";
        }
      }
      const lastMs = Date.now() - started;
      return {
        ok: true,
        status: res.status,
        ms: totalMs + lastMs,
        lastMs,
        finalUrl: res.url || url,
        location: res.headers.get("location") || "",
        contentType: (res.headers.get("content-type") || "").toLowerCase(),
        body,
        attempts: attempt + 1,
        error: "",
      };
    } catch (e) {
      const lastMs = Date.now() - started;
      totalMs += lastMs;
      last = {
        ok: false,
        status: 0,
        ms: totalMs,
        lastMs,
        finalUrl: url,
        location: "",
        contentType: "",
        body: "",
        attempts: attempt + 1,
        error: classifyError(e),
      };
      if (attempt < r) {
        const backoff = 500 * (attempt + 1); // 抗抖动：给 Cloudflare / 本机 resolver 一次机会
        await sleep(backoff);
        totalMs += backoff; // 退避时间也计入总耗时
      }
    }
  }
  return last;
}

const retryNote = (r) => (r && r.attempts > 1 ? `・重试${r.attempts - 1}次后成功` : "");

/**
 * 本机 DNS 失败时的第三方佐证（Cloudflare DoH，只读 GET）。
 * 真实事故：本机 resolver 偶发 ENOTFOUND，但站点其实 200。只用它给「本机 DNS 失败」定性，
 * 不拿它当站点可用性判据：resolves=本机抖动（degraded），nxdomain=域名真没了（fail）。
 */
async function dnsSecondOpinion(domain) {
  const r = await request(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`, {
    timeout: 5000,
    retries: 0,
    readBody: true,
    headers: { accept: "application/dns-json" },
  });
  if (!r.ok || r.status !== 200) return { verdict: "unknown", detail: `DoH 不可用（${r.error || r.status}）` };
  try {
    const data = JSON.parse(r.body);
    const answers = (data.Answer || []).filter((a) => a.type === 1 && a.data).map((a) => a.data);
    if (data.Status === 0 && answers.length) return { verdict: "resolves", detail: answers.slice(0, 2).join(", ") };
    if (data.Status === 3) return { verdict: "nxdomain", detail: "NXDOMAIN" };
    return { verdict: "unknown", detail: `DoH Status=${data.Status}` };
  } catch {
    return { verdict: "unknown", detail: "DoH 响应不可解析" };
  }
}

function sslProbe(host, timeout) {
  return new Promise((resolve) => {
    const started = Date.now();
    let settled = false;
    const done = (r) => {
      if (!settled) {
        settled = true;
        resolve({ ...r, ms: Date.now() - started });
      }
    };
    let socket;
    try {
      socket = tls.connect({ host, servername: host, port: 443, timeout, rejectUnauthorized: false }, () => {
        const cert = socket.getPeerCertificate() || {};
        const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
        const days = validTo ? Math.round((validTo.getTime() - Date.now()) / 86400000) : null;
        const info = {
          ok: true,
          days,
          validTo: validTo ? validTo.toISOString().slice(0, 10) : null,
          issuer: (cert.issuer && (cert.issuer.O || cert.issuer.CN)) || "",
          authorized: Boolean(socket.authorized),
          authorizationError: socket.authorizationError ? String(socket.authorizationError) : "",
          error: null,
        };
        socket.destroy();
        done(info);
      });
      socket.on("error", (e) =>
        done({ ok: false, days: null, validTo: null, issuer: "", authorized: false, authorizationError: "", error: e.code || e.message })
      );
      socket.on("timeout", () => {
        socket.destroy();
        done({ ok: false, days: null, validTo: null, issuer: "", authorized: false, authorizationError: "", error: "timeout" });
      });
    } catch (e) {
      done({ ok: false, days: null, validTo: null, issuer: "", authorized: false, authorizationError: "", error: String(e) });
    }
  });
}

function matchPattern(haystack, pattern) {
  if (typeof pattern === "string") return haystack.toLowerCase().includes(pattern.toLowerCase());
  if (pattern && typeof pattern === "object") {
    if (pattern.re) {
      try {
        return new RegExp(pattern.re, pattern.flags || "i").test(haystack);
      } catch {
        return false;
      }
    }
    if (Array.isArray(pattern.any)) return pattern.any.some((p) => matchPattern(haystack, p));
  }
  return false;
}

function describePattern(p) {
  if (typeof p === "string") return `"${p}"`;
  if (p && p.re) return `/${p.re}/`;
  return JSON.stringify(p);
}

function countMatches(haystack, pattern) {
  if (typeof pattern === "string") {
    const needle = pattern.toLowerCase();
    let i = 0;
    let n = 0;
    while ((i = haystack.toLowerCase().indexOf(needle, i)) !== -1) {
      n += 1;
      i += needle.length;
    }
    return n;
  }
  if (pattern && pattern.re) {
    try {
      return [...haystack.matchAll(new RegExp(pattern.re, pattern.flags || "gi"))].length;
    } catch {
      return 0;
    }
  }
  return 0;
}

/* ------------------------------------------------------------------ *
 * 4. 分级与检查项
 * ------------------------------------------------------------------ */

function failGrade(ctx) {
  // 站点明确标注 PAUSED / 非 LIVE 时，失败降级为 degraded（不算 fail，不阻断）
  return ctx.site.expectedStatus && ctx.site.expectedStatus !== "LIVE" ? "degraded" : "fail";
}

function worstGrade(grades) {
  let worst = "pass";
  for (const g of grades) {
    if (g === "skipped") continue;
    if (RANK[g] > RANK[worst]) worst = g;
  }
  return worst;
}

function newCheck(kind, label, url, method = "GET") {
  return {
    id: `${kind}:${label}`,
    kind,
    label,
    method,
    url,
    status: null,
    ms: 0,
    bytes: null,
    grade: "pass",
    detail: "",
    attempts: 0,
  };
}

function finish(check, grade, detail) {
  check.grade = grade;
  check.detail = detail;
  return check;
}

function networkFailure(check, ctx, r, spec = {}) {
  check.status = 0;
  check.ms = r.ms;
  check.attempts = r.attempts;
  const tries = r.attempts > 1 ? `，共 ${r.attempts} 次尝试` : "";
  const msg = `${r.error || "network"}（${r.ms}ms${tries}）`;
  if (spec.optional) return finish(check, "warn", `非核心项不可达：${msg}`);
  if (r.error === "timeout" || r.error === "connect-timeout" || r.error === "dns" || r.error === "reset" || r.error === "refused") {
    return finish(check, failGrade(ctx), `请求失败：${msg}`);
  }
  return finish(check, failGrade(ctx), `请求失败：${msg}`);
}

/** 判定 HTTP 状态码，返回最终 grade（pass 表示可继续做内容断言） */
function gradeStatus(check, ctx, r, spec = {}) {
  const expect = spec.expect || [200];
  const inExpect = expect.includes("any2xx") ? r.status >= 200 && r.status < 300 : expect.includes(r.status);
  const degradedStatuses = spec.degradedStatuses || [];
  if (inExpect) return "pass";
  if (degradedStatuses.includes(r.status)) {
    return finish(check, "degraded", `HTTP ${r.status}（配置允许降级：${degradedStatuses.join("/")}）`).grade;
  }
  if (spec.allowDegraded && r.status >= 500) {
    return finish(check, "degraded", `HTTP ${r.status}（5xx 允许降级，不阻断）`).grade;
  }
  if (r.status >= 500) return finish(check, failGrade(ctx), `HTTP ${r.status} 服务端错误`).grade;
  if (spec.optional) return finish(check, "warn", `HTTP ${r.status}（非核心项，期望 ${expect.join("/")}）`).grade;
  return finish(check, failGrade(ctx), `HTTP ${r.status}（期望 ${expect.join("/")}）`).grade;
}

/* ---------------------------- 页面检查 ---------------------------- */

async function runPageCheck(ctx, spec, prefetched) {
  const url = ctx.base + spec.path;
  const check = newCheck("page", spec.id || spec.path, url, spec.method || "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  // prefetched：首页响应只发一次，检查与「静态资源抽样」共用，避免重复请求偶发挂 10s
  const r = prefetched || (await request(url, { method: check.method, readBody: true }));
  check.status = r.status;
  check.ms = r.ms;
  check.attempts = r.attempts;
  if (!r.ok) {
    let c = networkFailure(check, ctx, r, spec);
    // 首页是整站可用性的唯一入口：失败前先做本机 DNS 二次确认，避免把「本机 resolver 抖动」误判成站点事故
    if (spec.id === "home") {
      if (r.error === "dns") {
        const opinion = await dnsSecondOpinion(ctx.site.domain);
        check.evidence = { dnsSecondOpinion: opinion };
        if (opinion.verdict === "resolves") {
          c = finish(
            check,
            "degraded",
            `本机 DNS 解析失败（重试 ${r.attempts - 1} 次），但公共 DNS 可解析 ${ctx.site.domain} → 判定本机网络抖动，非站点故障`
          );
        } else if (opinion.verdict === "nxdomain") {
          c = finish(check, failGrade(ctx), `DNS NXDOMAIN：${ctx.site.domain} 在公共 DNS 中无记录（域名过期/被删）`);
        }
      }
      ctx.abort(`首页不可达（${c.grade}），跳过其余检查以免空转`);
    }
    return c;
  }
  if (r.status >= 500 && !(spec.degradedStatuses || []).includes(r.status)) {
    if (spec.id === "home") ctx.abort(`首页 HTTP ${r.status}，跳过其余检查`);
    return finish(check, failGrade(ctx), `HTTP ${r.status} 服务端错误`);
  }
  const verdict = gradeStatus(check, ctx, r, spec);
  if (verdict !== "pass") return check;

  const body = r.body || "";
  check.bytes = body.length;

  const missingMust = (spec.mustContain || []).filter((p) => !matchPattern(body, p));
  if (missingMust.length) {
    return finish(check, failGrade(ctx), `缺少关键 UI/结构标记：${missingMust.map(describePattern).join(", ")}`);
  }
  const anyList = spec.containsAny || [];
  if (anyList.length && !anyList.some((p) => matchPattern(body, p))) {
    return finish(check, "warn", `未匹配任一内容标记：${anyList.map(describePattern).join(" | ")}`);
  }
  if (spec.minBytes && body.length < spec.minBytes) {
    return finish(check, "warn", `响应体 ${body.length}B < 期望 ${spec.minBytes}B（疑似空页/降级页，HTTP ${r.status}）`);
  }
  const maxMs = spec.maxMs || defaults.slowMs;
  if (maxMs && r.lastMs > maxMs) {
    return finish(check, "warn", `响应 ${r.lastMs}ms > 阈值 ${maxMs}ms（HTTP ${r.status}・${body.length}B${retryNote(r)}）`);
  }
  return finish(check, "pass", `HTTP ${r.status}・${body.length}B・${r.ms}ms${retryNote(r)}`);
}

/* ---------------------------- API 检查 ---------------------------- */

async function runApiCheck(ctx, spec) {
  const url = ctx.base + spec.path;
  const check = newCheck("api", spec.path, url, "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const r = await request(url, { readBody: true });
  check.status = r.status;
  check.ms = r.ms;
  check.attempts = r.attempts;
  if (!r.ok) {
    if (spec.allowDegraded || spec.optional) return finish(check, "degraded", `API 不可达（${r.error}，${r.ms}ms）：允许降级`);
    return networkFailure(check, ctx, r, spec);
  }
  const verdict = gradeStatus(check, ctx, r, spec);
  if (verdict !== "pass") return check;

  if (spec.json !== false) {
    let parsed = null;
    try {
      parsed = JSON.parse(r.body);
    } catch {
      return finish(check, "warn", `HTTP ${r.status} 但不是 JSON（${r.contentType || "no content-type"}），可能是 SPA 回退页`);
    }
    const fields = spec.jsonFields || [];
    const missing = fields.filter((f) => !(f in parsed));
    if (missing.length) return finish(check, "warn", `JSON 缺少字段：${missing.join(", ")}（HTTP ${r.status}）`);
    const statusValue = parsed.status || parsed.ok || "";
    return finish(check, "pass", `HTTP ${r.status}・JSON ok${statusValue ? `・status=${statusValue}` : ""}・${r.ms}ms${retryNote(r)}`);
  }
  return finish(check, "pass", `HTTP ${r.status}・${r.ms}ms${retryNote(r)}`);
}

/* -------------------------- 静态资源抽样 -------------------------- */

function extractAssetUrls(html, kinds, max) {
  const out = [];
  for (const m of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
    let u = m[1];
    if (!u || u.startsWith("data:")) continue;
    if (!kinds.some((k) => new RegExp(`\\.${k}(?:[?#]|$)`, "i").test(u))) continue;
    if (u.startsWith("//") || /^https?:\/\//i.test(u) || u.startsWith("/cdn-cgi")) continue;
    if (!u.startsWith("/")) u = "/" + u.replace(/^\.\//, "");
    if (!out.includes(u)) out.push(u);
    if (out.length >= max) break;
  }
  return out;
}

async function runAssetsCheck(ctx, spec = {}) {
  const kinds = spec.kinds || ["js", "css"];
  const max = spec.max || defaults.assetMax;
  const check = newCheck("assets", "静态资源", `${ctx.base}${ctx.homePath}`, "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const home = ctx.cache.get("home");
  if (!home || !home.ok) return finish(check, "skipped", "首页不可达，无法抽样静态资源");
  const urls = (spec.urls && spec.urls.length ? spec.urls : extractAssetUrls(home.body || "", kinds, max)).slice(0, max);
  if (!urls.length) return finish(check, "warn", "首页未发现可抽样的 JS/CSS（资源可能内联，属正常但无法抽样）");
  const results = [];
  for (const u of urls) {
    const r = await request(ctx.base + u, { readBody: false, retries: 0 });
    results.push({ url: u, status: r.status, ms: r.ms, contentType: r.contentType, error: r.error });
  }
  check.evidence = { assets: results };
  check.status = results[0]?.status ?? null;
  check.ms = results.reduce((a, x) => a + x.ms, 0);
  const bad = results.filter((x) => x.status !== 200);
  if (bad.length) {
    const detail = bad.map((x) => `${x.url}→${x.status || x.error}`).join(", ");
    return finish(check, spec.critical ? failGrade(ctx) : "warn", `${bad.length}/${results.length} 个资源异常：${detail}`);
  }
  const badType = results.filter((x) => {
    const u = x.url.split("?")[0];
    if (/\.css$/i.test(u)) return !/text\/css/.test(x.contentType);
    if (/\.js$/i.test(u)) return !/javascript|ecmascript/.test(x.contentType);
    return false;
  });
  if (badType.length) {
    return finish(check, "warn", `Content-Type 异常：${badType.map((x) => `${x.url}→${x.contentType || "空"}`).join(", ")}`);
  }
  return finish(check, "pass", `${results.length}/${results.length} 个资源 200（${results.map((x) => x.ms + "ms").join("/")}）`);
}

/* ---------------------------- sitemap ---------------------------- */

async function runSitemapCheck(ctx, spec = {}) {
  const p = spec.path || "/sitemap.xml";
  const url = ctx.base + p;
  const check = newCheck("sitemap", "sitemap", url, "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const r = await request(url, { readBody: true });
  check.status = r.status;
  check.ms = r.ms;
  if (!r.ok) return finish(check, r.error === "timeout" ? "warn" : "warn", `sitemap 不可达：${r.error}（SEO 项，不阻断）`);
  if (r.status >= 500) return finish(check, failGrade(ctx), `HTTP ${r.status} 服务端错误`);
  if (r.status !== 200) return finish(check, "warn", `HTTP ${r.status}（期望 200）`);
  const locs = [...(r.body || "").matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  check.evidence = { locCount: locs.length, sample: locs.slice(0, 3) };
  const minUrls = spec.minUrls || 1;
  if (locs.length === 0) return finish(check, "warn", "sitemap 200 但 0 个 <loc>（空 sitemap）");
  if (locs.length < minUrls) {
    return finish(check, "warn", `仅 ${locs.length} 个 URL < 期望下限 ${minUrls}（疑似内容缺失或 sitemap 生成异常）`);
  }
  return finish(check, "pass", `${locs.length} 个 URL（下限 ${minUrls}）・${r.ms}ms${retryNote(r)}`);
}

/* ----------------------------- robots ----------------------------- */

async function runRobotsCheck(ctx, spec = {}) {
  const p = spec.path || "/robots.txt";
  const url = ctx.base + p;
  const check = newCheck("robots", "robots", url, "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const r = await request(url, { readBody: true });
  check.status = r.status;
  check.ms = r.ms;
  if (!r.ok) return finish(check, "warn", `robots 不可达：${r.error}（SEO 项，不阻断）`);
  if (r.status >= 500) return finish(check, failGrade(ctx), `HTTP ${r.status} 服务端错误`);
  if (r.status !== 200) return finish(check, "warn", `HTTP ${r.status}（期望 200）`);
  const hasSitemap = /sitemap\s*:/i.test(r.body || "");
  if (spec.requireSitemap !== false && !hasSitemap) {
    return finish(check, "warn", "200 但缺少 Sitemap: 行（sitemap 可能不会被发现）");
  }
  return finish(check, "pass", `${hasSitemap ? "200・含 Sitemap 行" : "200"}・${r.ms}ms${retryNote(r)}`);
}

/* ---------------------------- www 归一 ---------------------------- */

async function runWwwCheck(ctx, spec = {}) {
  const apex = ctx.site.domain;
  const url = `https://www.${apex}/`;
  const check = newCheck("www", "www 归一", url, "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const r = await request(url, { redirect: "manual", readBody: false });
  check.status = r.status;
  check.ms = r.ms;
  check.attempts = r.attempts;
  if (!r.ok) {
    const msg = `www.${apex} 不可达：${r.error}（主域不受影响；已知缺口，不阻断）`;
    return finish(check, spec.required ? failGrade(ctx) : "warn", msg);
  }
  if ([301, 308, 302, 307].includes(r.status)) {
    let host = "";
    try {
      host = new URL(r.location).hostname;
    } catch {
      host = "";
    }
    if (host === apex) return finish(check, "pass", `${r.status} → https://${apex}/`);
    return finish(check, "warn", `${r.status} 但跳转目标不是主域：${r.location || "(无 Location)"}`);
  }
  if (r.status === 200) return finish(check, "warn", "www 直接返回 200（未归一，重复内容风险；建议 301 到主域）");
  return finish(check, "warn", `HTTP ${r.status}（期望 301/308 → 主域）`);
}

/* ----------------------------- 证书 ----------------------------- */

async function runSslCheck(ctx, spec = {}) {
  const check = newCheck("ssl", "证书", `https://${ctx.site.domain}/`, "TLS");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const s = await sslProbe(ctx.site.domain, timeoutMs);
  check.ms = s.ms;
  if (!s.ok || s.days === null) return finish(check, "warn", `TLS 探测失败：${s.error || "无证书信息"}`);
  check.evidence = { validTo: s.validTo, days: s.days, issuer: s.issuer };
  const minDays = spec.minDays || defaults.sslMinDays;
  if (s.days <= 0) return finish(check, failGrade(ctx), `证书已过期（${s.validTo}）`);
  if (s.days < minDays) return finish(check, "warn", `证书 ${s.days} 天后到期（${s.validTo}，阈值 ${minDays} 天）`);
  if (s.authorized === false && s.authorizationError) {
    return finish(check, "warn", `证书链校验异常：${s.authorizationError}（到期 ${s.validTo}）`);
  }
  return finish(check, "pass", `有效至 ${s.validTo}（剩 ${s.days} 天）`);
}

/* ------------------------ 分析 / consent 标记 ------------------------ */

async function runAnalyticsCheck(ctx, spec = {}) {
  const paths = spec.paths || [ctx.homePath];
  const check = newCheck("analytics", "分析/consent 标记", ctx.base + paths[0], "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  let haystack = "";
  const fetched = [];
  for (const p of paths) {
    const r = p.startsWith("/assets/")
      ? await request(ctx.base + p, { readBody: true, retries: 0 })
      : await request(ctx.base + p, { readBody: true });
    if (r.ok && r.status === 200) {
      haystack += "\n" + (r.body || "");
      fetched.push(`${p}(${r.status})`);
    } else {
      fetched.push(`${p}(${r.status || r.error})`);
    }
  }
  if (!haystack) return finish(check, "warn", `无法读取页面：${fetched.join(", ")}`);
  const expectedGa = spec.expectGa4 || [];
  const foundGa = expectedGa.filter((id) => haystack.toLowerCase().includes(String(id).toLowerCase()));
  const missingGa = expectedGa.filter((id) => !foundGa.includes(id));
  const markers = spec.markers || [];
  const missingMarkers = markers.filter((m) => !matchPattern(haystack, m));
  check.evidence = { ga4: foundGa, missingGa, markers, missingMarkers };
  if (missingGa.length) {
    return finish(check, "warn", `未找到 GA4 ID：${missingGa.join(", ")}（consent 后加载或 ID 变更，需人工确认）`);
  }
  if (missingMarkers.length) {
    return finish(check, "warn", `未找到标记：${missingMarkers.map(describePattern).join(", ")}`);
  }
  return finish(check, "pass", `GA4 ${foundGa.join("/") || "—"}・consent 标记存在`);
}

/* --------------------------- 隐私抽样 --------------------------- */

function stripScripts(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
}

async function runPrivacyCheck(ctx, spec = {}) {
  const p = spec.path || ctx.homePath;
  const url = ctx.base + p;
  const check = newCheck("privacy", "隐私抽样", url, "GET");
  if (ctx.aborted) return skipCheck(check, ctx, ctx.abortReason);
  const r = await request(url, { readBody: true });
  check.status = r.status;
  check.ms = r.ms;
  if (!r.ok || r.status !== 200) return finish(check, "warn", `无法读取 ${p}（${r.status || r.error}），跳过隐私抽样`);
  const visible = stripScripts(r.body || "");
  const emails = [...new Set((visible.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map((e) => e.toLowerCase()))];
  const allow = (spec.allowEmails || []).map((e) => e.toLowerCase());
  const plainEmails = emails.filter((e) => !allow.includes(e));
  const telLinks = [...new Set([...visible.matchAll(/href=["']tel:([^"']+)["']/gi)].map((m) => m[1]))];
  const cfProtected = /email-protection|__cf_email__/i.test(r.body || "");
  check.evidence = { plainEmails, telLinks, cfProtected };
  if (plainEmails.length || telLinks.length) {
    const bits = [];
    if (plainEmails.length) bits.push(`明文邮箱 ${plainEmails.slice(0, 3).join(", ")}`);
    if (telLinks.length) bits.push(`tel: 链接 ${telLinks.slice(0, 3).join(", ")}`);
    return finish(check, "warn", `${bits.join("；")}（不显示电话本身可接受；明文联系方式仅提示，不阻断）`);
  }
  return finish(check, "pass", `${cfProtected ? "邮箱走 Cloudflare email-protection；" : ""}未发现明文邮箱/电话（不显示电话可接受）`);
}

function skipCheck(check, ctx, reason) {
  check.grade = "skipped";
  check.detail = `跳过：${reason || "前置检查失败"}`;
  return check;
}

/* ------------------------------------------------------------------ *
 * 5. 单站执行
 * ------------------------------------------------------------------ */

async function runSite(site) {
  const siteStarted = Date.now();
  const ctx = {
    site,
    base: `https://${site.domain}`,
    homePath: (site.home && site.home.path) || "/",
    cache: new Map(),
    aborted: false,
    abortReason: "",
    abort(reason) {
      if (this.aborted) return;
      this.aborted = true;
      this.abortReason = reason || "前置检查失败";
    },
  };
  const checks = [];
  const add = (c) => {
    checks.push(c);
    return c;
  };

  // 1) 首页（只请求一次；响应缓存给静态资源抽样复用）
  const homeSpec = { id: "home", path: ctx.homePath, ...(site.home || {}) };
  const homeResponse = await request(ctx.base + homeSpec.path, { readBody: true });
  if (homeResponse.ok) ctx.cache.set("home", homeResponse);
  const home = add(await runPageCheck(ctx, homeSpec, homeResponse));

  // 2) 关键页
  for (const page of site.keyPages || []) {
    add(await runPageCheck(ctx, { ...page, id: page.id || page.path }));
  }

  // 3) 静态资源抽样（从首页 HTML 动态提取，天然适配重新构建后的 hash 变化）
  if (site.assets !== false) {
    add(await runAssetsCheck(ctx, typeof site.assets === "object" ? site.assets : {}));
  }

  // 4) API 白名单
  for (const api of site.apis || []) {
    add(await runApiCheck(ctx, api));
  }

  // 5) sitemap / robots
  if (site.sitemap !== false) add(await runSitemapCheck(ctx, typeof site.sitemap === "object" ? site.sitemap : {}));
  if (site.robots !== false) add(await runRobotsCheck(ctx, typeof site.robots === "object" ? site.robots : {}));

  // 6) www / apex 归一 + 证书
  if (site.www !== false) add(await runWwwCheck(ctx, typeof site.www === "object" ? site.www : {}));
  if (site.ssl !== false) add(await runSslCheck(ctx, typeof site.ssl === "object" ? site.ssl : {}));

  // 7) 分析标记 / 隐私抽样（客资站）
  if (site.analytics) add(await runAnalyticsCheck(ctx, site.analytics));
  if (site.privacy) add(await runPrivacyCheck(ctx, site.privacy));

  const counts = { pass: 0, warn: 0, degraded: 0, fail: 0, skipped: 0, total: checks.length };
  for (const c of checks) counts[c.grade] += 1;
  const status = worstGrade(checks.map((c) => c.grade));
  const failDetail = checks.filter((c) => c.grade === "fail");

  return {
    slug: site.slug,
    name: site.name || site.slug,
    domain: site.domain,
    archetype: site.archetype || "",
    expectedStatus: site.expectedStatus || "LIVE",
    status,
    ok: status !== "fail",
    counts,
    durationMs: Date.now() - siteStarted,
    homeStatus: home.status,
    checks,
    failDetail: failDetail.map((c) => `${c.label}: ${c.detail}`),
  };
}

/* ------------------------------------------------------------------ *
 * 6. 并发调度 / 汇总
 * ------------------------------------------------------------------ */

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

function printSiteLine(result) {
  const { counts } = result;
  const flag = GRADE_LABEL[result.status] || "?";
  const padFlag = `[${flag}]`.padEnd(7);
  const name = `${result.slug}`.padEnd(15);
  const domain = `${result.domain}`.padEnd(22);
  const tally = `pass ${String(counts.pass).padStart(2)} · warn ${counts.warn} · degr ${counts.degraded} · fail ${counts.fail}${counts.skipped ? ` · skip ${counts.skipped}` : ""}`;
  console.log(`${padFlag}${name}${domain}${tally.padEnd(46)} ${String(result.durationMs).padStart(5)}ms`);
  for (const c of result.checks) {
    if (c.grade === "pass" || c.grade === "skipped") continue;
    console.log(`         ${GRADE_LABEL[c.grade].padEnd(5)} ${c.label}  ${c.detail}`);
  }
}

async function main() {
  const startedAt = new Date();

  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  if (opts.list) {
    console.log(`配置：${opts.config}`);
    console.log(`站点：${allSites.length}（默认并发 ${concurrency}・超时 ${timeoutMs}ms・重试 ${retries}）\n`);
    for (const s of allSites) {
      const n =
        1 + (s.keyPages || []).length + (s.assets === false ? 0 : 1) + (s.apis || []).length + (s.sitemap === false ? 0 : 1) +
        (s.robots === false ? 0 : 1) + (s.www === false ? 0 : 1) + (s.ssl === false ? 0 : 1) +
        (s.analytics ? 1 : 0) + (s.privacy ? 1 : 0);
      console.log(`${s.slug.padEnd(15)} ${String(s.domain).padEnd(22)} ${String(s.archetype || "").padEnd(10)} ${String(s.expectedStatus || "").padEnd(7)} 检查项 ${n}`);
    }
    return 0;
  }

  info(
    `Harbor 站点回归测试 · ${startedAt.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · ${selected.length} 个站 · 并发 ${concurrency} · 超时 ${timeoutMs}ms · 重试 ${retries}`
  );
  info(`配置：${opts.config}`);

  const siteResults = await mapLimit(selected, concurrency, runSite);

  const totals = { sites: siteResults.length, checks: 0, pass: 0, warn: 0, degraded: 0, fail: 0, skipped: 0 };
  const statusCount = { pass: 0, warn: 0, degraded: 0, fail: 0 };
  for (const r of siteResults) {
    totals.checks += r.counts.total;
    totals.pass += r.counts.pass;
    totals.warn += r.counts.warn;
    totals.degraded += r.counts.degraded;
    totals.fail += r.counts.fail;
    totals.skipped += r.counts.skipped;
    statusCount[r.status] += 1;
  }
  const exitCode = totals.fail > 0 || (opts.strict && totals.warn > 0) ? 1 : 0;
  const finishedAt = new Date();

  // 基线对比
  let baselineDiff = null;
  if (opts.baseline) {
    try {
      const prev = JSON.parse(await readFile(opts.baseline, "utf8"));
      baselineDiff = diffAgainstBaseline(prev, siteResults);
    } catch (e) {
      info(`[baseline] 无法对比基线 ${opts.baseline}：${e.message}`);
    }
  }

  const result = {
    version: 1,
    suite: "harbor-regression",
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    configPath: opts.config,
    options: { concurrency, timeoutMs, retries, strict: opts.strict, sites: opts.sites },
    sites: siteResults,
    totals: { ...totals, siteStatus: statusCount },
    baseline: baselineDiff,
    exitCode,
  };

  if (opts.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } else if (!opts.quiet) {
    console.log("");
    for (const r of siteResults) printSiteLine(r);
    console.log("");
    if (baselineDiff) {
      console.log(`基线对比：变差 ${baselineDiff.worse.length} 项，修好 ${baselineDiff.fixed.length} 项`);
      for (const w of baselineDiff.worse.slice(0, 20)) console.log(`  [WORSE] ${w.site} ${w.id}: ${w.from} → ${w.to}  ${w.detail}`);
      for (const f of baselineDiff.fixed.slice(0, 20)) console.log(`  [FIXED] ${f.site} ${f.id}: ${f.from} → ${f.to}`);
      console.log("");
    }
  }

  // 汇总行：--quiet 时也保留（CI 里一行够看）
  if (!opts.json) {
    console.log(
      `合计：${totals.sites} 站 / ${totals.checks} 项检查 · pass ${totals.pass} · warn ${totals.warn} · degraded ${totals.degraded} · fail ${totals.fail}` +
        (totals.skipped ? ` · skipped ${totals.skipped}` : "")
    );
    console.log(
      `站点状态：PASS ${statusCount.pass} · WARN ${statusCount.warn} · DEGRADED ${statusCount.degraded} · FAIL ${statusCount.fail} · 用时 ${(result.durationMs / 1000).toFixed(1)}s`
    );
    console.log(`退出码 ${exitCode}${exitCode ? "（存在 fail 或 --strict 下有 warn）" : ""}`);
  }

  if (opts.out) {
    await writeFile(opts.out, JSON.stringify(result, null, 2) + "\n", "utf8");
    info(`[regression] 结果已写入 ${opts.out}`);
  }
  if (opts.saveBaseline) {
    await writeFile(opts.saveBaseline, JSON.stringify(result, null, 2) + "\n", "utf8");
    info(`[regression] 基线已保存 ${opts.saveBaseline}`);
  }

  return exitCode;
}

function diffAgainstBaseline(prev, current) {
  const index = new Map();
  for (const site of prev.sites || []) {
    for (const c of site.checks || []) index.set(`${site.slug}|${c.id}`, { grade: c.grade, detail: c.detail });
  }
  const worse = [];
  const fixed = [];
  for (const site of current) {
    for (const c of site.checks) {
      const old = index.get(`${site.slug}|${c.id}`);
      if (!old) continue;
      const delta = (RANK[c.grade] ?? 0) - (RANK[old.grade] ?? 0);
      if (delta > 0) worse.push({ site: site.slug, id: c.id, from: old.grade, to: c.grade, detail: c.detail });
      else if (delta < 0) fixed.push({ site: site.slug, id: c.id, from: old.grade, to: c.grade });
    }
  }
  return { worse, fixed, comparedChecks: index.size };
}

try {
  const code = await main();
  process.exit(code);
} catch (e) {
  console.error("[regression] 未捕获异常：", e);
  process.exit(2);
}
