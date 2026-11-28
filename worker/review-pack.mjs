/**
 * 周复盘数据包：每站生成 ReviewCycle（周一开始）+ 最多 2 条 ReviewAction。
 * 数据来源：SiteMetricDaily（GSC 最近快照）。规则是启发式，warn-only，不自动改站。
 * 用法：node worker/review-pack.mjs
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* 可选 */
}

const prisma = new PrismaClient();

// 当前周（上海时区）周一 00:00
const cst = new Date(new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" }).replace(" ", "T") + "+08:00");
const dow = cst.getDay(); // 0=Sun
const monday = new Date(cst);
monday.setDate(cst.getDate() - ((dow + 6) % 7));
monday.setHours(0, 0, 0, 0);
const sunday = new Date(monday);
sunday.setDate(monday.getDate() + 6);
sunday.setHours(23, 59, 59, 999);
const nextCheckAt = new Date(cst.getTime() + 14 * 86400000);

const sites = await prisma.site.findMany();
let cycles = 0;
let actions = 0;

for (const site of sites) {
  const metric = await prisma.siteMetricDaily.findFirst({
    where: { siteId: site.id, date: { gte: new Date(Date.now() - 30 * 86400000) } },
    orderBy: { date: "desc" },
  });
  const m = metric
    ? {
        date: metric.date.toISOString().slice(0, 10),
        impressions: metric.impressions,
        clicks: metric.clicks,
        ctr: metric.ctr,
        avgPosition: metric.avgPosition,
        source: metric.source,
      }
    : null;

  let diagnosis = "无 GSC 数据：先确认资源验证与收录";
  let decision = "本周只做 1–2 个动作；先补数据，再谈优化";
  let proposals = [{ title: "确认 GSC 资源验证 + 提交 sitemap", kind: "tech", hypothesis: "数据缺失时，先保证能被抓到", expectedMetric: "indexedPages" }];

  if (m) {
    const imp = m.impressions ?? 0;
    const clicks = m.clicks ?? 0;
    const ctr = m.ctr ?? 0;
    const pos = m.avgPosition ?? 100;
    if (imp < 100) {
      diagnosis = "曝光不足：收录/长尾覆盖不够";
      decision = "本周补 1 个高需求长尾页 + 2 条内链，不做全站改版";
      proposals = [
        { title: "新增 1 个高需求长尾页并接内链", kind: "content", hypothesis: "补页面后 2 周曝光从个位数到 100+", expectedMetric: "impressions" },
        { title: "检查 sitemap 与收录状态（未收录页提交）", kind: "tech", hypothesis: "收录率提升带动曝光", expectedMetric: "indexedPages" },
      ];
    } else if (ctr < 1 && imp >= 100) {
      diagnosis = "有曝光没点击：标题/描述 CTR 偏低";
      decision = "本周只改 Top 3 查询对应页的标题与描述";
      proposals = [
        { title: "重写 Top 3 查询对应页的 title/description", kind: "title", hypothesis: "CTR 从 <1% 提到 1.5%", expectedMetric: "ctr" },
      ];
    } else if (pos > 40) {
      diagnosis = "排名偏后：内容深度/权重不足";
      decision = "本周补 2 篇内容深度 + 内链，不追新站";
      proposals = [
        { title: "补内容深度（H2+FAQ）并加 2 条内链", kind: "content", hypothesis: "均排从 40+ 进 30 内", expectedMetric: "avgPosition" },
      ];
    } else {
      diagnosis = "已进前 40：维持节奏，抓点击";
      decision = "本周保持发布节奏，验证 2 周内点击变化";
      proposals = [
        { title: "保持内容节奏，观察 2 周点击", kind: "content", hypothesis: "点击随排名自然增长", expectedMetric: "clicks" },
      ];
    }
    if (clicks === 0 && imp >= 100) decision += "；同时检查结构化数据/摘要展示";
  }

  const cycle = await prisma.reviewCycle.upsert({
    where: { siteId_weekStart: { siteId: site.id, weekStart: monday } },
    update: {
      weekEnd: sunday,
      pulledAt: new Date(),
      summaryJson: JSON.stringify(m),
      diagnosis,
      decision,
      nextCheckAt,
      status: "OPEN",
    },
    create: {
      siteId: site.id,
      weekStart: monday,
      weekEnd: sunday,
      pulledAt: new Date(),
      summaryJson: JSON.stringify(m),
      diagnosis,
      decision,
      nextCheckAt,
      status: "OPEN",
    },
    include: { actions: true },
  });
  cycles += 1;

  if (cycle.actions.length === 0) {
    for (const p of proposals.slice(0, 2)) {
      await prisma.reviewAction.create({
        data: {
          cycleId: cycle.id,
          siteId: site.id,
          title: p.title,
          kind: p.kind,
          hypothesis: p.hypothesis,
          expectedMetric: p.expectedMetric,
          verifyOn: nextCheckAt,
          status: "PROPOSED",
        },
      });
      actions += 1;
    }
  }
}

console.log(JSON.stringify({ weekStart: monday.toISOString(), cycles, actions }));

// 标记逾期未验证的动作（只提示，不阻断）
const overdue = await prisma.reviewAction.count({ where: { status: "PROPOSED", verifyOn: { lt: new Date() } } });
console.log(JSON.stringify({ overdueActions: overdue }));
await prisma.$disconnect();
