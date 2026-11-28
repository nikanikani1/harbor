import fs from "node:fs";
const p = "data/seed.json";
const d = JSON.parse(fs.readFileSync(p, "utf8"));

d.changes = [
  { site: "yuezi", type: "launch", title: "yuezi.hk 上线（28–31 URL，GSC/GA4/邮箱/表单接通）", why: "验证香港本地服务客资路径", before: "无站", after: "GSC 已验证、sitemap 已提交、hello@ 转发可用", impact: "开始收录", operator: "ai:dsh", occurredAt: "2026-11-11T22:00:00+08:00", severity: "major", tags: "launch" },
  { site: "fitout", type: "launch", title: "fitout.hk 上线（47 URL，GSC/GA4/邮箱/表单接通）", why: "复制月子中心客资模式到装修", before: "无站", after: "上线 47 页", impact: "开始收录", operator: "ai:dsh", occurredAt: "2026-11-11T22:00:00+08:00", severity: "major", tags: "launch" },
  { site: "yuezi", type: "review", title: "W48 内容优化：首页/陪月页 H2+FAQ，5 页内链", why: "香港月子中心排名 23.4、陪月 43.9，需补内容深度", before: "GSC 曝光 126（11-18）", after: "GSC 曝光 737（11-25）", impact: "曝光 +485%，点击 2→9", operator: "ai:dsh", occurredAt: "2026-11-25T12:25:00+08:00", severity: "normal", tags: "seo,review" },
  { site: "fitout", type: "review", title: "W48 内容优化：厕所装修页 H2+FAQ，4 页内链", why: "廁所裝修排名 68.8，需接住曝光", before: "GSC 曝光 165（11-18）", after: "GSC 曝光 1,090（11-25）", impact: "曝光 +561%，均排 65→53", operator: "ai:dsh", occurredAt: "2026-11-25T12:25:00+08:00", severity: "normal", tags: "seo,review" },
  { site: "stemextractor", type: "tech_stack", title: "StemExtractor 从 Render 迁到 Cloudflare Workers（OpenNext）", why: "$5 Workers 计划可覆盖；Render 冷启动/成本不优", before: "Render Web Service", after: "Workers + custom domain + R2", impact: "自定义域已绑；真实卡支付仍待验证", operator: "ai:dsh", occurredAt: "2026-11-22T07:34:00+08:00", severity: "major", tags: "stack,migration" },
  { site: "headshotsnap", type: "tech_stack", title: "HeadshotSnap 迁到 Cloudflare Workers", why: "同上", before: "Render", after: "Workers + custom domain", impact: "域名已绑、支付待验证", operator: "ai:dsh", occurredAt: "2026-11-22T07:39:00+08:00", severity: "major", tags: "stack,migration" },
  { site: "huemirror", type: "tech_stack", title: "HueMirror 迁到 Cloudflare Workers", why: "photo-studio 同代码多站部署", before: "Render", after: "Workers + gethuemirror.com", impact: "域名已绑", operator: "ai:dsh", occurredAt: "2026-11-22T07:34:00+08:00", severity: "major", tags: "stack,migration" },
  { site: "yardcanvas", type: "tech_stack", title: "YardCanvas 迁到 Cloudflare Workers", why: "同上", before: "Render", after: "Workers + getyardcanvas.com", impact: "域名已绑", operator: "ai:dsh", occurredAt: "2026-11-22T07:33:00+08:00", severity: "major", tags: "stack,migration" },
  { site: "tidytcontracts", type: "deploy", title: "TidyContracts 由 Worker route 接管 tidycontracts.com", why: "Render 服务休眠且站点暂停，先保可用", before: "Render（休眠）", after: "Worker route + 占位 DNS", impact: "/en 200、/api/health 仍异常，待修", operator: "ai:dsh", occurredAt: "2026-11-28T20:06:00+08:00", severity: "major", tags: "deploy,worker" },
  { site: "encodekit", type: "config", title: "base64kit.com / prettyxml.com 从 moved 残留 zone 恢复", why: "两个 zone 在旧账号 moved，治理不一致", before: "moved 只读", after: "当前账号 active，DNS 未变、站点 200", impact: "10/10 域名同账号", operator: "ai:dsh", occurredAt: "2026-11-29T00:40:00+08:00", severity: "major", tags: "dns,governance" },
  { site: "encodekit", type: "deploy", title: "静态站接 Cloudflare Pages Git 集成", why: "手工 wrangler 部署，无 CI", before: "direct upload", after: "sites-static push → 自动构建部署", impact: "5/5 Pages 项目 build success", operator: "ai:dsh", occurredAt: "2026-11-29T01:15:00+08:00", severity: "major", tags: "ci,pages" },
  { site: "movers", type: "config", title: "www.moverscope.com → apex 301", why: "www 返回 200 重复内容", before: "www 200", after: "301 到 moverscope.com", impact: "统一主域", operator: "ai:dsh", occurredAt: "2026-11-29T00:58:00+08:00", severity: "normal", tags: "seo,redirect" },
  { site: "tidytcontracts", type: "config", title: "TidyContracts 暂停维护，保留外链曝光", why: "投入产出不达标，先保收录", before: "持续优化", after: "暂停内容/功能迭代", impact: "减少投入，等待决策", operator: "human:ht", occurredAt: "2026-11-20T00:00:00+08:00", severity: "major", tags: "decision,pause" },
];

d.decisions = [
  { site: null, title: "AI 工具站迁 Cloudflare Workers（而不是继续 Render）", context: "4 个 AI 站原在 Render，冷启动/成本与 $5 Workers 计划不匹配", options: "继续 Render / Workers OpenNext / Vercel", decision: "Workers + OpenNext；保留 Render 作回滚点", rationale: "$5/账号含 10M req + 30M CPU ms；AI 调用是 I/O，CPU 不是瓶颈；R2 存文件", decidedBy: "human:ht + ai:dsh", decidedAt: "2026-11-21T00:00:00+08:00" },
  { site: "yuezi", title: "客资转介而不是自营月子中心", context: "没有线下资源与资质", options: "自营/广告/客资转介", decision: "客资转介（按条/成交返点）", rationale: "轻资产、现金流快；先验证买家再扩站", decidedBy: "human:ht", decidedAt: "2026-11-10T00:00:00+08:00" },
  { site: "tidytcontracts", title: "TidyContracts 暂停而非继续投入", context: "AI 合同检查竞争激烈、付费验证不足、维护成本高", options: "继续投入/暂停/关站", decision: "暂停功能与内容，仅保留外链曝光", rationale: "把精力转向客资站与已上线工具站", decidedBy: "human:ht", decidedAt: "2026-11-20T00:00:00+08:00" },
  { site: null, title: "静态站共用一个仓库（sites-static），而非一站一仓", context: "4 个静态站构建方式相同；拆成 4 仓维护成本更高", options: "一站一仓 / 单仓多站", decision: "单仓多站；每站一个子目录 + Pages root_dir 指向子目录", rationale: "复用构建脚本；通过 Pages Git 集成的 root_dir 隔离部署", decidedBy: "ai:dsh", decidedAt: "2026-11-29T00:00:00+08:00" },
];

d.reviewEffects = [
  { site: "yuezi", metric: "impressions", baseline: 126, after: 737, deltaPct: 485, observedAt: "2026-11-25T12:00:00+08:00", verdict: "positive", note: "W48 内容优化后 7 天曝光（GSC）", changeTitle: "W48 内容优化：首页/陪月页 H2+FAQ，5 页内链" },
  { site: "fitout", metric: "impressions", baseline: 165, after: 1090, deltaPct: 561, observedAt: "2026-11-25T12:00:00+08:00", verdict: "positive", note: "W48 内容优化后 7 天曝光（GSC）", changeTitle: "W48 内容优化：厕所装修页 H2+FAQ，4 页内链" },
  { site: "yuezi", metric: "clicks", baseline: 2, after: 9, deltaPct: 350, observedAt: "2026-11-25T12:00:00+08:00", verdict: "positive", note: "首批自然点击", changeTitle: "W48 内容优化：首页/陪月页 H2+FAQ，5 页内链" },
];

fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\n");
console.log("part2 ok", d.changes.length, d.decisions.length, d.reviewEffects.length);
