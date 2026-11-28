# Harbor · 站点工作台 V0

> 10 个站 + 一支 AI 船队的个人运营控制台。当前是 **V0 控制塔**：先把「看得见」做到——站点主档、真实巡检、任务引擎骨架、驾驶舱。

设计文档在 [`../workbench-design/`](../workbench-design/)：主设计 [`DESIGN.md`](../workbench-design/DESIGN.md)、上线规范 [`launch-checklist.md`](../workbench-design/launch-checklist.md)、可点击原型 [`mockup/index.html`](../workbench-design/mockup/index.html)。

## 现在能做什么

- **站点主档**：10 个站 / 4 套代码资产 / 域名 / GSC·GA4·Waffo 属性 / 别名，全部入库（SQLite）。
- **真实全站巡检**：6 项检查（DNS / 首页 / robots / sitemap / www 归一 / 证书），结果写 `TaskRun`、`HealthCheck`、`Alert`、`TimelineEvent`。
- **驾驶舱**：健康矩阵、6 项检查信号、健康分、未处理告警、缺口提示。
- **任务注册中心**：12 个任务（1 个在跑、4 个历史停用、7 个待接管），运行历史可查。

## 快速开始

```bash
# 准备环境变量（SQLite 默认即可）
cp .env.example .env

# 依赖已安装；首次或改 schema 后：
node ./node_modules/prisma/build/index.js generate
node ./node_modules/prisma/build/index.js db push
node prisma/seed.mjs

# 跑一次全站巡检（真实请求，约 60s）
node worker/check.mjs

# 启动工作台
node ./node_modules/next/dist/bin/next dev -p 4400
# → http://127.0.0.1:4400
```

Windows 上 Node 用 24 版（系统 Node 20 偏旧）：

```
C:\Users\ht\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe
```

如果 pnpm 报 `Ignored build scripts`，在 `package.json` 的 `pnpm.onlyBuiltDependencies` 里放行 `prisma`、`@prisma/client`、`@prisma/engines` 后重新 `pnpm install`。

## 目录

```
harbor/
  data/seed.json            10 站 / 域名 / 属性 / 任务 / 买家 / 客资（幂等 upsert）
  prisma/schema.prisma      SQLite 开发库（由 workbench-design/schema.prisma 自动生成）
  prisma/seed.mjs           导入脚本
  worker/check.mjs          巡检器（6 项检查 → TaskRun/HealthCheck/Alert/Timeline）
  scripts/make-sqlite-schema.mjs  设计稿 Postgres schema → SQLite 生成器
  src/app/                  驾驶舱 / 站点 / 任务（Next.js 16 App Router）
  screenshots/              真实运行截图
```

## 巡检实测（2026-11-28 21:58）

```
7/10 站全绿 · 49/60 项检查通过
StemExtractor  stemextractor.com  1/6  DNS ENOTFOUND（域名解析失败）
TidyContracts  tidycontracts.com  1/6  全部超时（服务疑似休眠/暂停）
MoveScope      moverscope.com     5/6  www 归一超时
```

这就是工作台的第一价值：**以前这 10 个站里只有 2 个有人看，现在 10 个都在看，而且第一次跑就抓到 2 个真问题。**

## 已确认的产品决策（2026-11-28）

| # | 决策 | 对实现的影响 |
|---|---|---|
| 1 | **需要外网访问** | 生产用 Neon Postgres + 云端 Web（Render / Cloudflare）+ 本机 Runner 轮询；登录放 Cloudflare Access，不自研账号体系 |
| 2 | 愿意做 GSC API OAuth | V1 用官方 API 替换 ego-browser 抓取（含 sitemap 提交 / URL Inspection） |
| 3 | 客资可扩到 5–10 站 / 多买家 | `Buyer` 已有 capacity/regions/commission；`Settlement` 按周/月对账 |
| 4 | 有卖站 / 接代运营计划 | `SiteReport`（portfolio / exit / agency）+ `Deployment` 审计纳入模型 |
| 5 | 浅色主题 | 当前 UI 即浅色；设计 token 已固化 |

## 下一步（V0 收尾 → V1）

1. **Worker 常驻**：Windows 服务（NSSM）+ cron 解析 + 错过补跑；失败推飞书。
2. **远程架构**：Neon Postgres + 云端 Web + 本机 Runner（心跳表已建 `Runner`）；Cloudflare Access 挡住登录。
3. **补齐资产**：8 个域名到期、6 站 GA4、账号 2FA 状态。
4. **V1 业务闭环**：GSC API → 周复盘工作台；客资 IMAP + 5 分钟 SLA；外链 CRM。
