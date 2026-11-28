import fs from "node:fs";
const p = "data/seed.json";
const d = JSON.parse(fs.readFileSync(p, "utf8"));

d.credentials = [
  { service: "Google", label: "GSC / GA4 主账号", account: "wanghaotiannika@gmail.com", credentialRef: "browser-session:chrome", status: "active", lastVerifiedAt: "2026-11-14", notes: "GSC 网域资源 + GA4 管理" },
  { service: "Cloudflare", label: "管理 token（Tunnel/Access）", account: "wanghaotiannika@gmail.com", credentialRef: "env:CLOUDFLARE_API_TOKEN", status: "active", quotaLimit: 10000000, quotaUnit: "requests/month", lastVerifiedAt: "2026-11-29", notes: "Workers Paid $5：10M req + 30M CPU ms" },
  { service: "Cloudflare", label: "DNS token（moverscope 专用）", account: "wanghaotiannika@gmail.com", credentialRef: "env:CLOUDFLARE_DNS_TOKEN", status: "active", lastVerifiedAt: "2026-11-29", notes: "仅 moverscope.com DNS:Edit" },
  { service: "Cloudflare", label: "named tunnel token", account: "harbor", credentialRef: "file:secrets/tunnel-token.txt", status: "active", lastVerifiedAt: "2026-11-29", notes: "harbor.moverscope.com" },
  { service: "Waffo", label: "商户/商店密钥", account: "wanghaotiannika@gmail.com", credentialRef: "env:WAFFO_PRIVATE_KEY / WAFFO_WEBHOOK_PUBLIC_KEY", status: "active", lastVerifiedAt: "2026-11-14", notes: "按次 pack；真实卡支付未验证" },
  { service: "Replicate", label: "AI 推理 token", account: "wanghaotiannika@gmail.com", credentialRef: "env:REPLICATE_API_TOKEN", status: "active", quotaUnit: "credits", lastVerifiedAt: "2026-11-14", notes: "demucs / 头像 / 图片生成" },
  { service: "Neon", label: "数据库连接串（voice/headshot 等）", account: "wanghaotiannika@gmail.com", credentialRef: "env:DATABASE_URL_*", status: "active", lastVerifiedAt: "2026-11-12", notes: "PrismaNeonHttp" },
  { service: "Cloudflare R2", label: "S3 API keys", account: "wanghaotiannika@gmail.com", credentialRef: "env:R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY", status: "active", lastVerifiedAt: "2026-11-12", notes: "音频/图片文件" },
  { service: "Semrush", label: "共享账号", account: "nkawang", credentialRef: "browser-session", status: "active", lastVerifiedAt: "2026-11-12", notes: "共享账号，勿改密码；无 API" },
  { service: "Dynadot", label: "域名注册商", account: "nkawang", credentialRef: "browser-session", status: "active", lastVerifiedAt: "2026-11-12", notes: "10 个域名；autoRenew 未开" },
  { service: "GitHub", label: "部署用 SSH key", account: "nikanikani1", credentialRef: "file:~/.ssh/id_ed25519", status: "active", lastVerifiedAt: "2026-11-29", notes: "sites-static / movers / paid-tools / station-sites" },
  { service: "Feishu", label: "系统异常巡检群机器人", account: "webhook", credentialRef: "env:FEISHU_WEBHOOK", status: "active", lastVerifiedAt: "2026-11-29", notes: "webhook 末 6 位 cda6e9" },
  { service: "DeepSeek", label: "合同检查模型 key", account: "contract-site", credentialRef: "env:DEEPSEEK_API_KEY (Render env)", status: "unknown", notes: "TidyContracts 暂停中" },
];

d.monitorChannels = [
  { key: "system", name: "Harbor · 系统异常巡检", purpose: "站点宕机、巡检失败、任务失败、证书/域名异常", webhookRef: "FEISHU_WEBHOOK", webhookMask: "cda6e9", severityMin: "warning", enabled: true, notes: "用户指定的系统异常群，已真实发过测试" },
  { key: "deploy", name: "Harbor · 部署与回归", purpose: "部署成功/失败、回归测试结果、回滚", webhookRef: "FEISHU_WEBHOOK_DEPLOY", webhookMask: null, severityMin: "info", enabled: false, notes: "需建群 + 机器人" },
  { key: "seo", name: "Harbor · SEO 与收录", purpose: "周复盘、收录变化、排名/点击异常", webhookRef: "FEISHU_WEBHOOK_SEO", webhookMask: null, severityMin: "info", enabled: false, notes: "需建群 + 机器人" },
  { key: "lead", name: "Harbor · 客资与商业", purpose: "新客资、5 分钟 SLA 超时、买家反馈", webhookRef: "FEISHU_WEBHOOK_LEAD", webhookMask: null, severityMin: "warning", enabled: false, notes: "需建群 + 机器人" },
  { key: "report", name: "Harbor · 日报周报", purpose: "每日摘要、周报、组合健康分", webhookRef: "FEISHU_WEBHOOK_REPORT", webhookMask: null, severityMin: "info", enabled: false, notes: "需建群 + 机器人" },
];

d.monitorRules = [
  { key: "uptime.site_health", name: "站点可用性巡检失败", category: "uptime", site: null, severity: "critical", channel: "system", condition: "home/dns 失败或连续 2 次失败", enabled: true, notes: "" },
  { key: "task.failure", name: "定时任务失败/STALE", category: "task", site: null, severity: "warning", channel: "system", condition: "TaskRun 失败或超过 2 个周期未成功", enabled: true, notes: "" },
  { key: "deploy.regression", name: "部署后回归失败", category: "deploy", site: null, severity: "critical", channel: "deploy", condition: "regression fail > 0", enabled: true, notes: "接入回归脚本后启用" },
  { key: "seo.weekly", name: "GSC 周复盘与异常波动", category: "seo", site: null, severity: "info", channel: "seo", condition: "每周三 12:00 数据包；点击/曝光环比跌 >30%", enabled: true, notes: "" },
  { key: "lead.sla", name: "客资 5 分钟未回访", category: "lead", site: null, severity: "critical", channel: "lead", condition: "slaDueAt 超时", enabled: true, notes: "接入 IMAP 后启用" },
  { key: "report.daily", name: "每日运营摘要", category: "task", site: null, severity: "info", channel: "report", condition: "每日 09:00", enabled: true, notes: "" },
];

d.apiUsage = [
  { credential: ["Cloudflare", "管理 token（Tunnel/Access）"], periodStart: "2026-11-01", periodEnd: "2026-11-30", used: null, limit: 10000000, cost: 5, currency: "USD", note: "Workers Paid 固定 $5，含 10M req / 30M CPU ms" },
  { credential: ["Replicate", "AI 推理 token"], periodStart: "2026-11-01", periodEnd: "2026-11-30", used: null, limit: null, cost: null, currency: "USD", note: "按次计费，额度待从后台补" },
  { credential: ["Semrush", "共享账号"], periodStart: "2026-11-01", periodEnd: "2026-11-30", used: null, limit: null, cost: null, currency: "USD", note: "共享账号无 API，手工导出 CSV" },
];

fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\n");
console.log("part3 ok", d.credentials.length, d.monitorChannels.length, d.monitorRules.length, d.apiUsage.length);
