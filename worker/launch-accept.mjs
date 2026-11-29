/**
 * 新站验收：前端页面 / SEO / 安全头 / 表单 / 重定向；更新 LaunchStep 与 readiness。
 * 用法：node worker/launch-accept.mjs --site=<slug>
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const prisma = new PrismaClient();
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=(.*)$/s);
  return m ? [m[1], m[2]] : [a.replace(/^--/, ""), true];
}));
if (!args.site) { console.error("缺少 --site=<slug>"); process.exit(1); }
const site = await prisma.site.findUnique({ where: { slug: String(args.site) } });
if (!site?.primaryDomain) { console.error("站点或域名不存在"); process.exit(1); }

const base = `https://${site.primaryDomain}`;
const results = [];
async function check(name, url, opts = {}) {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15000), ...opts });
    const body = opts.body ? "" : await res.text().catch(() => "");
    return { name, ok: res.status >= 200 && res.status < 400, status: res.status, headers: res.headers, body };
  } catch (e) {
    return { name, ok: false, status: 0, error: String(e).slice(0, 100), headers: new Headers(), body: "" };
  }
}

const home = await check("home", base + "/");
results.push({ key: "acceptance.passed", ok: home.ok && home.body.length > 500, detail: `home ${home.status} ${home.body.length}B` });
if (home.ok) {
  const h = home.body;
  results.push({ key: "acceptance.passed", ok: /<title>/i.test(h) && /meta name="description"/i.test(h), detail: "title/description" });
  results.push({ key: "forms.payment", ok: /<form|type="email"|contact/i.test(h), detail: "form/contact marker" });
}
const robots = await check("robots", base + "/robots.txt");
results.push({ key: "seo.gsc", ok: robots.ok && /sitemap/i.test(robots.body), detail: `robots ${robots.status}` });
const sitemap = await check("sitemap", base + "/sitemap.xml");
results.push({ key: "seo.gsc", ok: sitemap.ok && /<urlset|<sitemapindex/i.test(sitemap.body), detail: `sitemap ${sitemap.status}` });
const www = await check("www", `https://www.${site.primaryDomain}/`);
results.push({ key: "dns.configured", ok: www.status === 301 || www.status === 308 || www.status === 200, detail: `www ${www.status}` });
const hdr = home.headers;
const sec = ["x-content-type-options", "x-frame-options", "strict-transport-security", "content-security-policy"].filter((k) => hdr.get(k));
results.push({ key: "acceptance.passed", ok: sec.length >= 2, detail: `security headers ${sec.join(",") || "none"}` });
const api = await check("api", base + "/api/health");
results.push({ key: "acceptance.passed", ok: api.status === 200 || api.status === 404, detail: `api/health ${api.status}` });

const pass = results.filter((r) => r.ok).length;
const total = results.length;
const report = { at: new Date().toISOString(), site: site.slug, domain: site.primaryDomain, pass, total, results };
fs.writeFileSync(path.join(ROOT, "data", `acceptance-${site.slug}.json`), JSON.stringify(report, null, 2) + "\n");

const run = await prisma.launchRun.findFirst({ where: { siteId: site.id }, orderBy: { startedAt: "desc" } });
if (run) {
  const keys = new Map();
  for (const r of results) keys.set(r.key, (keys.get(r.key) ?? true) && r.ok);
  for (const [key, ok] of keys) {
    await prisma.launchStep.updateMany({
      where: { runId: run.id, key },
      data: { status: ok ? "DONE" : "FAILED", lastCheckedAt: new Date() },
    });
  }
  const steps = await prisma.launchStep.findMany({ where: { runId: run.id } });
  const done = steps.filter((s) => s.status === "DONE").length;
  const readiness = Math.round((done / Math.max(1, steps.length)) * 100);
  await prisma.launchRun.update({ where: { id: run.id }, data: { readiness } });
}
console.log(JSON.stringify({ site: site.slug, pass, total, report: `data/acceptance-${site.slug}.json` }));
await prisma.$disconnect();
