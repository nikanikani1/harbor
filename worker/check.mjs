#!/usr/bin/env node
/**
 * Harbor V0 巡检器：给 10 个站跑 6 项检查，写 TaskRun / HealthCheck / Alert / Timeline。
 * 用法：
 *   node worker/check.mjs          # 真实巡检并入库
 *   node worker/check.mjs --dry-run
 *   node worker/check.mjs --site=yuezi
 */
import dns from "node:dns/promises";
import tls from "node:tls";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const onlySite = (argv.find((a) => a.startsWith("--site=")) || "").split("=")[1] || null;
const TIMEOUT_MS = 7000;

async function httpGet(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "HarborBot/0.1 (site health check)" },
    });
    let body = "";
    try {
      body = await res.text();
    } catch {
      body = "";
    }
    return {
      ok: true,
      status: res.status,
      ms: Date.now() - started,
      location: res.headers.get("location") || "",
      body,
      error: null,
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      ms: Date.now() - started,
      location: "",
      body: "",
      error: e?.cause?.code || e?.name || String(e),
    };
  }
}

function sslInfo(host) {
  return new Promise((resolve) => {
    const started = Date.now();
    let settled = false;
    const done = (r) => {
      if (!settled) {
        settled = true;
        resolve({ ...r, ms: Date.now() - started });
      }
    };
    const socket = tls.connect(
      { host, servername: host, port: 443, timeout: TIMEOUT_MS, rejectUnauthorized: false },
      () => {
        const cert = socket.getPeerCertificate();
        const validTo = cert?.valid_to ? new Date(cert.valid_to) : null;
        const days = validTo ? Math.round((validTo.getTime() - Date.now()) / 86400000) : null;
        socket.end();
        done({ ok: Boolean(days && days > 14), days, validTo: validTo?.toISOString().slice(0, 10) ?? null, error: null });
      }
    );
    socket.on("error", (e) => done({ ok: false, days: null, validTo: null, error: e.code || e.message }));
    socket.on("timeout", () => {
      socket.destroy();
      done({ ok: false, days: null, validTo: null, error: "timeout" });
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolveDomain(domain) {
  let last = null;
  for (let i = 0; i < 3; i += 1) {
    try {
      const list = await dns.lookup(domain, { all: true });
      if (list.length) return { ok: true, detail: list.map((a) => `${a.address}`).join(", ") };
    } catch (e) {
      last = e;
    }
    await sleep(700);
  }
  try {
    const list = await dns.resolve4(domain);
    if (list.length) return { ok: true, detail: `${list.join(", ")} (resolve4 fallback)` };
  } catch (e) {
    last = e;
  }
  return { ok: false, detail: last?.code || String(last) };
}

async function checkSite(site) {
  const domain = site.primaryDomain || site.domains?.[0]?.fqdn;
  if (!domain) return { site, domain: null, checks: [], error: "no domain" };
  const checks = [];

  const dnsResult = await resolveDomain(domain);
  checks.push({
    target: "dns",
    url: domain,
    ok: dnsResult.ok,
    statusCode: null,
    latencyMs: 0,
    detail: dnsResult.detail,
  });

  const home = await httpGet(`https://${domain}/`);

  // 本机 resolver 抖动时（真实事故：stemextractor 第一次误报 ENOTFOUND，但站点其实 200），
  // 不让 DNS 检查单独报红：home 正常则把 DNS 降级为通过并注明。
  const dnsCheck = checks.find((c) => c.target === "dns");
  if (dnsCheck && !dnsCheck.ok && home.status >= 200 && home.status < 400) {
    dnsCheck.ok = true;
    dnsCheck.detail = `${dnsCheck.detail}（本机 resolver 抖动；站点实测 ${home.status}，已降级为通过）`;
  }
  checks.push({
    target: "home",
    url: `https://${domain}/`,
    ok: home.status >= 200 && home.status < 400,
    statusCode: home.status || null,
    latencyMs: home.ms,
    detail: home.error || `HTTP ${home.status}${home.location ? " → " + home.location : ""}`,
  });

  const robots = await httpGet(`https://${domain}/robots.txt`);
  checks.push({
    target: "robots",
    url: `https://${domain}/robots.txt`,
    ok: robots.status === 200 && /sitemap\s*:/i.test(robots.body),
    statusCode: robots.status || null,
    latencyMs: robots.ms,
    detail: robots.error || (robots.status === 200 ? (/sitemap\s*:/i.test(robots.body) ? "含 Sitemap" : "无 Sitemap 行") : `HTTP ${robots.status}`),
  });

  const sm = await httpGet(`https://${domain}/sitemap.xml`);
  const locs = (sm.body.match(/<loc>/g) || []).length;
  checks.push({
    target: "sitemap",
    url: `https://${domain}/sitemap.xml`,
    ok: sm.status === 200 && locs > 0,
    statusCode: sm.status || null,
    latencyMs: sm.ms,
    detail: sm.error || `${locs} 个 URL`,
  });

  const www = await httpGet(`https://www.${domain}/`);
  checks.push({
    target: "www_redirect",
    url: `https://www.${domain}/`,
    ok: [301, 308].includes(www.status) && (www.location || "").includes(domain),
    statusCode: www.status || null,
    latencyMs: www.ms,
    detail: www.error || `${www.status}${www.location ? " → " + www.location : ""}`,
  });

  const ssl = await sslInfo(domain);
  checks.push({
    target: "ssl",
    url: `https://${domain}/`,
    ok: ssl.ok,
    statusCode: null,
    latencyMs: ssl.ms,
    detail: ssl.error ? ssl.error : `证书到 ${ssl.validTo}（${ssl.days} 天）`,
  });

  return { site, domain, checks, error: null };
}

async function mapLimit(items, limit, fn) {
  const results = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

function nextDaily(hour) {
  const next = new Date();
  next.setHours(hour, 0, 0, 0);
  if (next <= new Date()) next.setDate(next.getDate() + 1);
  return next;
}

async function ensureTask() {
  let task = await prisma.task.findUnique({ where: { key: "site_health" } });
  if (!task) {
    task = await prisma.task.create({
      data: {
        key: "site_health",
        name: "全站健康巡检",
        kind: "http_check",
        schedule: "0 8 * * *",
        enabled: true,
        timeoutSec: 300,
        maxRetries: 1,
        notifyPolicy: "on_failure",
        paramsJson: "{}",
      },
    });
  }
  return task;
}

async function main() {
  const started = new Date();
  const sites = await prisma.site.findMany({
    where: onlySite ? { slug: onlySite } : {},
    include: { domains: true },
    orderBy: { slug: "asc" },
  });
  if (!sites.length) {
    console.error("没有找到站点；先运行 pnpm db:seed");
    process.exit(1);
  }

  console.log(`Harbor check${dryRun ? " (dry-run)" : ""} · ${started.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · ${sites.length} sites`);
  const results = await mapLimit(sites, 4, checkSite);

  let task = null;
  let run = null;
  if (!dryRun) {
    task = await ensureTask();
    run = await prisma.taskRun.create({
      data: { taskId: task.id, status: "RUNNING", trigger: "MANUAL", startedAt: started },
    });
  }

  let totalChecks = 0;
  let totalPassed = 0;
  let sitesOk = 0;

  for (const r of results) {
    const passed = r.checks.filter((c) => c.ok).length;
    const failed = r.checks.filter((c) => !c.ok);
    totalChecks += r.checks.length;
    totalPassed += passed;
    if (failed.length === 0) sitesOk++;
    const flag = failed.length === 0 ? "OK  " : "FAIL";
    console.log(`${flag} ${r.site.slug.padEnd(14)} ${String(r.domain).padEnd(24)} ${passed}/${r.checks.length}  ${failed.map((f) => f.target + ":" + f.detail).join(" | ")}`);

    if (dryRun || !run) continue;

    await prisma.healthCheck.createMany({
      data: r.checks.map((c) => ({
        siteId: r.site.id,
        taskRunId: run.id,
        target: c.target,
        url: c.url,
        ok: c.ok,
        statusCode: c.statusCode,
        latencyMs: c.latencyMs,
        detail: c.detail,
        checkedAt: new Date(),
      })),
    });

    if (failed.length > 0) {
      const sev = failed.some((f) => f.target === "home" || f.target === "dns") ? "CRITICAL" : "WARNING";
      const title = `${r.site.name} 巡检失败：${failed.map((f) => f.target).join(", ")}`;
      const existing = await prisma.alert.findFirst({ where: { siteId: r.site.id, status: "OPEN", title } });
      if (!existing) {
        await prisma.alert.create({
          data: {
            siteId: r.site.id,
            severity: sev,
            source: "health_check",
            title,
            body: failed.map((f) => `${f.target}: ${f.detail} (${f.url})`).join("\n"),
          },
        });
      }
    } else {
      // 全绿则自动关闭该站同类告警
      await prisma.alert.updateMany({
        where: { siteId: r.site.id, status: "OPEN", source: "health_check" },
        data: { status: "RESOLVED", resolvedAt: new Date() },
      });
    }

    await prisma.timelineEvent.create({
      data: {
        siteId: r.site.id,
        kind: "health_check",
        title: `${r.site.name} 巡检 ${passed}/${r.checks.length}`,
        summary: failed.map((f) => `${f.target}: ${f.detail}`).join("; ") || "全部通过",
        refType: "TaskRun",
        refId: run.id,
      },
    });
  }

  const ok = totalPassed === totalChecks;
  const summary = `${sitesOk}/${results.length} 站全绿 · ${totalPassed}/${totalChecks} 项检查通过`;
  console.log(`\n${summary}`);

  if (run && task) {
    await prisma.taskRun.update({
      where: { id: run.id },
      data: {
        status: ok ? "SUCCESS" : "FAILED",
        finishedAt: new Date(),
        durationMs: Date.now() - started.getTime(),
        exitCode: ok ? 0 : 1,
        summary,
      },
    });
    await prisma.task.update({
      where: { id: task.id },
      data: { lastRunAt: started, nextRunAt: nextDaily(8) },
    });
  }

  console.log(dryRun ? "dry-run：未写入数据库" : "已写入 TaskRun / HealthCheck / Alert / Timeline");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
