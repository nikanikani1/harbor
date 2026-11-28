import fs from "node:fs";
const p = "data/seed.json";
const d = JSON.parse(fs.readFileSync(p, "utf8"));

d.profiles = [
  { site: "yuezi", idea: "香港月子中心信息不对称：家长要在酒店、医院、中介之间跨渠道比价", audience: "准父母与港漂家庭", problem: "价格、房型、护理内容不透明，查询渠道分散", revenuePath: "客资转介：按有效条 HK$200–800 或成交返 10–20%", exitPlan: "卖给月子中心集团或本地母婴中介，作为获客资产", principles: "不冒充官方、不编价、数据标来源、PDPO 同意后才转交", currentStage: "W2 验证买家：3 条真实客资，待成交" },
  { site: "fitout", idea: "香港装修报价与公司名单不透明，业主怕被坑", audience: "香港业主、居屋/公屋业主", problem: "报价差异大、公司资质难核、缺少地区化信息", revenuePath: "装修客资转介：按条或成交返点", exitPlan: "卖给装修平台/本地装修公司联盟", principles: "不编价、标注数据来源、只合作真实经营公司", currentStage: "W2：1 条真实客资，先跑通月子中心再复制" },
  { site: "encodekit", idea: "Base64/URL 编解码是高频长尾工具需求，适合免费工具站吃搜索", audience: "开发者、运营、学生", problem: "在线工具广告多、体验差", revenuePath: "AdSense（待接）+ 未来高级功能订阅", exitPlan: "并入工具站矩阵出售", principles: "纯前端处理、不上传内容、首屏可用", currentStage: "收录与流量积累；AdSense 未接" },
  { site: "xmlformatter", idea: "XML 格式化/校验的稳定长尾需求", audience: "后端/集成开发者", problem: "格式化工具不稳定、广告干扰", revenuePath: "AdSense（待接）", exitPlan: "工具站矩阵出售", principles: "纯前端、隐私优先", currentStage: "收录与流量积累" },
  { site: "stemextractor", idea: "AI 人声分离按次付费，切 DJ/短视频/翻唱人群", audience: "内容创作者、音乐爱好者", problem: "专业分轨工具贵、门槛高", revenuePath: "Waffo 按次 pack（$2.90 试用起）", exitPlan: "并入 AI 工具矩阵或卖给音频 SaaS", principles: "真实卡支付验证前不加大投放", currentStage: "Workers 已上线；真实卡支付未验证" },
  { site: "headshotsnap", idea: "AI 职业头像生成，按次付费", audience: "求职者、职场社交用户", problem: "专业摄影贵、周期长", revenuePath: "Waffo 按次 pack（$9/5 张起）", exitPlan: "卖给 HR/招聘平台或并入矩阵", principles: "隐私与肖像合规、失败退款", currentStage: "Workers 已上线；支付未验证" },
  { site: "huemirror", idea: "AI 发色试色，按次付费", audience: "染发/造型用户", problem: "试色只能靠想象或到店", revenuePath: "Waffo 按次 pack（$4.90/4 looks）", exitPlan: "卖给美发连锁/美妆平台", principles: "不保存原图、结果仅供预览", currentStage: "与 YardCanvas 共用代码；支付未验证" },
  { site: "yardcanvas", idea: "上传院子照片生成景观设计概念", audience: "房主、景观设计爱好者", problem: "设计咨询贵、沟通成本高", revenuePath: "Waffo 按次 pack（$9/4 concepts）", exitPlan: "卖给家装/园艺平台", principles: "概念图不承诺施工可行", currentStage: "与 HueMirror 共用代码；支付未验证" },
  { site: "tidytcontracts", idea: "自由职业者看不懂合同风险，需要快速检查", audience: "freelancer、小型乙方", problem: "律师贵、模板不针对自由职业场景", revenuePath: "Waffo 订阅", exitPlan: "卖给法律科技/合同模板平台", principles: "不提供法律意见、仅风险提示", currentStage: "暂停维护，仅保留外链曝光；Worker route 已接管" },
  { site: "movers", idea: "美国搬家牌照数据（FMCSA）程序化目录，吃 city+movers 长尾", audience: "美国搬家用户", problem: "搬家公司资质与投诉信息分散", revenuePath: "广告/联盟（待定）", exitPlan: "目录站出售或接本地搬家线索", principles: "数据标来源与更新日期、不虚构评分", currentStage: "2,832 页已上线，收录扩张中" },
];

d.techStacks = [
  ["yuezi", "build", "Python 静态生成器", "_build/build.py", "active", "2026-11-11", "本地构建后上传 Pages"],
  ["yuezi", "hosting", "Cloudflare Pages", "", "active", "2026-11-11", "Git 集成 2026-11-29 接入"],
  ["yuezi", "dns", "Cloudflare", "", "active", "2026-11-12", "corey/tegan NS"],
  ["yuezi", "analytics", "GA4", "G-YHS3BYD360", "active", "2026-11-11", "Cookie 同意后加载"],
  ["yuezi", "email", "Cloudflare Email Routing", "hello@yuezi.hk", "active", "2026-11-12", "转发到 Gmail"],
  ["yuezi", "forms", "FormSubmit", "", "active", "2026-11-11", "表单通知 + consent"],
  ["fitout", "build", "Python 静态生成器", "_build/build.py", "active", "2026-11-11", ""],
  ["fitout", "hosting", "Cloudflare Pages", "", "active", "2026-11-11", "Git 集成 2026-11-29"],
  ["fitout", "analytics", "GA4", "G-DZ0VTX1C47", "active", "2026-11-11", ""],
  ["encodekit", "build", "Python 静态生成器", "_build/build.py", "active", "", ""],
  ["encodekit", "hosting", "Cloudflare Pages", "", "active", "", "Git 集成 2026-11-29"],
  ["encodekit", "analytics", "GA4", "G-1E6ZFD7LVR", "degraded", "", "analytics_storage=denied"],
  ["xmlformatter", "build", "Python 静态生成器", "_build/build.py", "active", "", ""],
  ["xmlformatter", "hosting", "Cloudflare Pages", "", "active", "", "Git 集成 2026-11-29"],
  ["xmlformatter", "analytics", "GA4", "G-JFXRN0REMJ", "degraded", "", "analytics_storage=denied"],
  ["stemextractor", "framework", "Next.js", "16.4.5", "active", "", "App Router"],
  ["stemextractor", "hosting", "Cloudflare Workers", "OpenNext 1.20", "active", "2026-11-22", "custom domain stemextractor.com"],
  ["stemextractor", "db", "Neon Postgres", "Prisma 6.19 HTTP adapter", "active", "", ""],
  ["stemextractor", "ai", "Replicate", "", "active", "", "demucs 分轨"],
  ["stemextractor", "payment", "Waffo", "", "active", "", "按次 pack"],
  ["stemextractor", "storage", "Cloudflare R2", "", "active", "", "音频文件"],
  ["headshotsnap", "framework", "Next.js", "16.4.5", "active", "", ""],
  ["headshotsnap", "hosting", "Cloudflare Workers", "OpenNext 1.20", "active", "2026-11-22", ""],
  ["headshotsnap", "ai", "Replicate", "", "active", "", "头像生成"],
  ["headshotsnap", "payment", "Waffo", "", "active", "", ""],
  ["huemirror", "framework", "Next.js", "16.4.5", "active", "", "photo-studio SITE=haircolor"],
  ["huemirror", "hosting", "Cloudflare Workers", "OpenNext 1.20", "active", "2026-11-22", ""],
  ["yardcanvas", "framework", "Next.js", "16.4.5", "active", "", "photo-studio SITE=landscape"],
  ["yardcanvas", "hosting", "Cloudflare Workers", "OpenNext 1.20", "active", "2026-11-22", ""],
  ["tidytcontracts", "framework", "Next.js", "16", "active", "", ""],
  ["tidytcontracts", "hosting", "Cloudflare Workers", "route 接管", "active", "2026-11-28", "Render 服务暂停"],
  ["tidytcontracts", "db", "Neon Postgres", "", "active", "", ""],
  ["tidytcontracts", "ai", "DeepSeek", "", "active", "", "合同风险检查"],
  ["tidytcontracts", "email", "Resend", "", "unknown", "", ""],
  ["movers", "framework", "Next.js 静态导出", "16.4.6", "active", "", ""],
  ["movers", "hosting", "Cloudflare Pages", "", "active", "2026-11-24", "Git 集成 2026-11-29"],
  ["movers", "data", "FMCSA 公开数据", "", "active", "", "120 城 2,832 页"],
].map(([site, layer, name, version, status, since, notes]) => ({ site, layer, name, version: version || null, status, since: since || null, notes: notes || null }));

fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\n");
console.log("part1 ok", d.profiles.length, d.techStacks.length);
