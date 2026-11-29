#!/usr/bin/env node
/**
 * 域名到手后的一键接入：立项 → Site/Profile/Domain/LaunchRun/Steps + ChangeLog
 * 用法：node tools/onboard-site.mjs --intake=<id> --domain=example.com [--archetype=TOOL] [--hosting=cloudflare-pages]
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch {}
const prisma = new PrismaClient();
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=(.*)$/s);
  return m ? [m[1], m[2]] : [a.replace(/^--/, ""), true];
}));

const intake = args.intake ? await prisma.siteIntake.findUnique({ where: { id: args.intake } }) : null;
if (!intake) { console.error("缺少有效 --intake=<id>"); process.exit(1); }
if (!args.domain) { console.error("缺少 --domain=<用户买好的域名>"); process.exit(1); }

const domain = String(args.domain).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
const slug = String(args.slug ?? domain.split(".")[0]).replace(/[^a-z0-9-]/g, "").slice(0, 30);
if (!slug) { console.error("无法从域名生成 slug"); process.exit(1); }
const existing = await prisma.site.findUnique({ where: { slug } });
if (existing) { console.error(`slug 已存在：${slug}`); process.exit(1); }

const monetization = /客资|lead/i.test(intake.revenuePath ?? "") ? "lead_brokerage"
  : /订阅|waffo|付费/i.test(intake.revenuePath ?? "") ? "waffo"
  : /广告|ads/i.test(intake.revenuePath ?? "") ? "adsense_pending" : "affiliate_pending";

const site = await prisma.$transaction(async (tx) => {
  const s = await tx.site.create({
    data: {
      slug,
      name: domain,
      archetype: String(args.archetype ?? "TOOL"),
      status: "LAUNCHING",
      primaryDomain: domain,
      hosting: String(args.hosting ?? "cloudflare-pages"),
      language: "en",
      monetization,
      businessGoal: intake.exitPlan ?? null,
      notes: intake.idea,
    },
  });
  await tx.siteProfile.create({
    data: { siteId: s.id, idea: intake.idea, audience: intake.audience, problem: intake.problem, revenuePath: intake.revenuePath, exitPlan: intake.exitPlan, currentStage: "建站中：域名已给，等待仓库/页面/部署" },
  });
  await tx.domain.create({
    data: { siteId: s.id, fqdn: domain, cfAccount: "current", dnsProvider: "cloudflare", autoRenew: false, notes: "用户购买；到期日待登记" },
  });
  const run = await tx.launchRun.create({
    data: {
      siteId: s.id,
      workingName: domain,
      archetype: String(args.archetype ?? "TOOL"),
      templateKey: String(args.template ?? "tool-v1"),
      status: "IN_PROGRESS",
      readiness: 10,
    },
  });
  const steps = [
    ["domain.registered", "域名已购买", "domain", "manual", "DONE", 1],
    ["dns.configured", "DNS 接入 Cloudflare", "domain", "auto", "PENDING", 1],
    ["repo.created", "仓库与分支", "code", "auto", "PENDING", 2],
    ["build.configured", "构建命令与 Pages/Workers 配置", "code", "auto", "PENDING", 2],
    ["deploy.live", "首次部署成功", "deploy", "auto", "PENDING", 2],
    ["seo.gsc", "GSC 资源验证 + sitemap 提交", "seo", "auto", "PENDING", 1],
    ["forms.payment", "表单/支付/邮件链路", "product", "manual", "PENDING", 2],
    ["acceptance.passed", "前端/后端全流程验收", "qa", "auto", "PENDING", 2],
    ["monitoring.enabled", "巡检/回归/GSC/复盘挂载", "ops", "auto", "PENDING", 1],
  ];
  for (const [key, title, category, kind, status, weight] of steps) {
    await tx.launchStep.create({ data: { runId: run.id, key, title, category, kind, status, weight, order: steps.indexOf(steps.find((x) => x[0] === key)) } });
  }
  await tx.changeLog.create({
    data: { siteId: s.id, type: "launch", title: `接入新站立项：${domain}`, why: intake.idea, before: "未建站", after: `${slug} / ${domain} / LaunchRun ${run.id}`, impact: "进入建站流水线；等待 DNS/仓库/部署/验收", operator: "ai:dsh", severity: "major", tags: "onboarding" },
  });
  await tx.siteIntake.update({ where: { id: intake.id }, data: { status: "BUILDING", chosenDomain: domain, siteId: s.id } });
  return s;
});

console.log(JSON.stringify({ site: site.slug, domain, intake: intake.id, next: "配置 DNS → 建仓/模板 → 部署 → GSC → 验收" }));
await prisma.$disconnect();
