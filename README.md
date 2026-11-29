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

> 注：StemExtractor 的 `DNS ENOTFOUND` 事后确认是本机 resolver 抖动（RDAP 域名正常、复测 200），巡检器已加 3 次重试 + resolve4 兜底；TidyContracts 是真超时（Render 休眠/暂停）。**第一次跑就抓到 1 个真问题 + 1 个误报并当场修掉误报**——这正是「有人看」和「没人看」的区别。

## 共享工作台 V0.5（人与 AI 的共同事实）

- **变更台账 `/changes`**：每次改站必须登记一条（类型 / 为什么 / 改前 / 改后 / 影响 / 操作者 human|AI）。AI 改完执行
  `node tools/log-change.mjs --site=... --type=... --title=... --why=... --before=... --after=...`；也支持
  `POST /api/changes`（header `x-harbor-token`，token 在 `.env` 的 `HARBOR_CHANGE_TOKEN`）。
- **站点详情新增**：站点档案（最初想法 / 受众 / 营收路径 / 退出）、技术栈分层、变更时间线、复盘效果（改动→基线→之后→结论）、账号与密钥引用（只存 env/vault 引用，不落明文）、公用/私有任务与进度。
- **复盘页 `/reviews`**：ReviewEffect 列表（曝光/点击/客资/收入）+ 复盘周期；**资产页 `/assets`**：账号密钥引用、额度快照、域名到期与自动续费。
- **周复盘动作闭环**：`worker/review-pack.mjs` 每周三生成周期与建议；`node tools/review-action.mjs list|approve|execute|verify|drop` 管理状态机（PROPOSED→APPROVED→EXECUTED→VERIFIED），execute 自动写 ChangeLog，verify 自动写 ReviewEffect。
- **监控 `/monitoring`**：6 个渠道 + 8 条「监控项 → 渠道」映射，5 个业务渠道 webhook 已配置并逐个测试通过（系统故障 / 外链 / SEO / 客资 / AI 任务 / 日报），告警按规则投递，不再默认回退系统群。
- **回归已进任务引擎**：`regression_scan` 每日 09:30 由 daemon 执行，结果写 `TaskRun`；最新基线 101 pass / 4 warn / 5 degraded / 0 fail。
- **GSC 真实数据**：`ego-browser nodejs < tools/gsc-pull-harbor.mjs` 拉 10 站近 7 天搜索效果 → `node worker/gsc-ingest.mjs` 写入 `SiteMetricDaily` / `GscQueryDaily`；站点详情与 `/reviews` 自动展示（当前 8/10 站有数据，HueMirror/YardCanvas 的 GSC 资源当前账号无权限）。
- **数据**：`ChangeLog`、`SiteProfile`、`TechStack`、`Credential`、`ApiUsageSnapshot`、`MonitorChannel`、`MonitorRule`、`ReviewEffect`、`DecisionLog`、`RegressionRun`；`Task` 增加 `visibility/progress`。
- **CI 回写**：`POST /api/ci/regression` + `tools/ci-report.mjs`，部署/回归结果可自动写 `RegressionRun`、`ChangeLog`、失败自动开 `Alert`。
- 规则：**没登记 ChangeLog 的改动视为没完成**；密钥只写引用与额度，不写明文；飞书 webhook 只认 `FEISHU_WEBHOOK`，不再多级 fallback（避免发错群）。

### 配套文档

- 完整 V2 蓝图（24 张表、12 Tab、四层门禁）：[`../workbench-design/WORKBENCH-V2.md`](../workbench-design/WORKBENCH-V2.md)
- 流水线与变更门禁：[`docs/PIPELINE.md`](docs/PIPELINE.md)、[`templates/ci/`](templates/ci/)
- 回归测试：[`docs/REGRESSION.md`](docs/REGRESSION.md)（`node worker/regression.mjs`）
- 飞书渠道盘点：[`../workbench-design/evidence/04-feishu-channels.md`](../workbench-design/evidence/04-feishu-channels.md)

## 外网访问（2026-11-28 已收敛为固定域名）

## 外网访问（2026-11-28 已收敛为固定域名）

- **固定地址：`https://harbor.moverscope.com`**（免费：用的是现有 `moverscope.com` 的一个子域，不额外买域名）
- 认证：Basic Auth，用户名 `nikawang`，密码见 `.env` 的 `HARBOR_PASS`
- 链路：`Cloudflare named tunnel（harbor）→ tools/auth-proxy.mjs:4401 → next start 127.0.0.1:4400`
- Cloudflare 侧：tunnel `harbor`（remote config，ingress 指向本机 4401）+ CNAME `harbor.moverscope.com → <tunnel-id>.cfargotunnel.com`（proxied）
- token 与凭据都只在 `.env`（已 gitignore）：`CLOUDFLARE_API_TOKEN`（Tunnel/Access 管理）、`CLOUDFLARE_DNS_TOKEN`（仅 moverscope.com 的 DNS:Edit）、`CLOUDFLARE_TUNNEL_TOKEN`（named tunnel 运行凭据）
- 一键启动：`scripts\start-public.cmd`；tunnel 日志：`logs\tunnel.log`
- 已脱离终端：web / 代理 / tunnel 用 `wscript` 启动；登录启动项 `HarborPublic` / `HarborWorker`
- 下一步可升级为 **Cloudflare Access（一次性邮箱验证码或 Google IdP）+ 去掉 Basic Auth**，需要先启用 Zero Trust 并建 Access 应用。

## 治理

- `/governance` 页面：10 站 → 4 套代码仓库 → 10 个域名的完整映射，自动列出「无 remote / 其他 CF 账号 / 缺到期日 / 未开自动续费」等缺口。
- 规则与现状快照见 [`docs/GOVERNANCE.md`](docs/GOVERNANCE.md)。
- 2 个无 remote 的仓库（`sites`、`movers`）已做本地 bundle 备份到 `D:\ai-workspace\_backups\`，长期应推 GitHub。
- **10/10 站点都在 Cloudflare**：4 个静态站 + MoveScope 在 **Pages（已接 Git，push 即部署）**；4 个 AI 站在 **Workers（custom domain）**；TidyContracts 走 **Worker route**。只剩 Render 残留服务待清理。
- 5 个 Pages 项目 2026-11-29 全部接入 GitHub（`sites-static` / `movers`），最新构建全部 success；`www.stemextractor.com`、`www.moverscope.com` 均已 301 到主域。
- 2 个无 remote 的仓库已建私有 GitHub 仓库并 push；本地 bundle 备份在 `D:\ai-workspace\_backups\`。

## 本机常驻

- **`HarborWorker` 跑在本机，不在云端**：它是 `worker/daemon.mjs`，登录时由 `HarborWorker` 启动，每 30 秒心跳写 `Runner`，每天 08:00 跑全站巡检、09:30 跑全站回归，失败推飞书。之所以放本机，是因为巡检要本机网络、后续还要用浏览器登录态 / git / wrangler / DPAPI 密钥；云端只需要 Tunnel 入口。
- **CI verify 已落地**：`sites-static`、`paid-tools`、`movers`、`contract-site` 的 GitHub Actions verify 全部绿（不部署）；分支保护受 GitHub Free 私有仓限制暂不生效，见 `docs/CI-ROLLOUT.md` §8。
- **PII 已修**：yuezi.hk / fitout.hk 的 FormSubmit 端点改为匿名别名，`hello@` 邮箱已激活并实测投递成功（ChangeLog + 回归已记录）。
- **Render 已清空**：TidyContracts 的 Render 服务已删除（CF Worker route 接管），`render-keepalive` 已改为打 CF 域名并删除空转 keepalive。
- 注册 / 卸载：`scripts\install-worker.cmd` / `scripts\uninstall-worker.cmd`
- 手动发飞书：`node worker/notify.mjs "消息"`（当前系统群 webhook 在 `.env` 的 `FEISHU_WEBHOOK`）

## DNS 排查结论（2026-11-28）

- **StemExtractor 不是真的挂了**：RDAP 显示域名正常（Dynadot，2027-11-12 到期，NS 指向 Cloudflare），复测 HTTP 200；首次失败是本机 resolver 抖动。
- **真实小问题**：`stemextractor.com` 与 `moverscope.com` 的 `www` 子域没有 301 到 apex（www 解析失败/超时）。要支持 www 访问，需要在 Cloudflare 补 DNS + Redirect Rule。
- TidyContracts 整站超时，与「已暂停维护」一致，暂不处理。

## 已确认的产品决策（2026-11-28）

| # | 决策 | 对实现的影响 |
|---|---|---|
| 1 | **需要外网访问** | 目标：Cloudflare 部署 + Neon + 本机 Runner；当前先用 Tunnel + Basic Auth 打通外网，后续切 named tunnel + Access |
| 2 | 愿意做 GSC API OAuth | V1 用官方 API 替换 ego-browser 抓取（含 sitemap 提交 / URL Inspection） |
| 3 | 客资可扩到 5–10 站 / 多买家 | `Buyer` 已有 capacity/regions/commission；`Settlement` 按周/月对账 |
| 4 | 有卖站 / 接代运营计划 | `SiteReport`（portfolio / exit / agency）+ `Deployment` 审计纳入模型 |
| 5 | 浅色主题 | 当前 UI 即浅色；设计 token 已固化 |

## 下一步（V0 收尾 → V1）

1. **正式外网方案**：Cloudflare 授权一次 → named tunnel + 自定义域名 + Access；需要确认用哪个子域（如 `harbor.yuezi.hk`）或新开专用域名。
2. **GSC OAuth**：你授权一次，V1 复盘就能用官方 API。
3. **补齐资产**：8 个域名到期、6 站 GA4、账号 2FA。
4. **V1 业务闭环**：周复盘工作台 → 外链 CRM → 客资 IMAP + 5 分钟 SLA。

## 数据存储与备份（本地）

- 数据库：本地 SQLite `harbor/prisma/dev.db`（`DATABASE_URL="file:./dev.db"`），当前 44 张表；云端没有数据库，Cloudflare 只做 Tunnel 入口。
- 自动备份：`worker/backup-db.mjs` 用 SQLite `VACUUM INTO` 生成一致快照，存到 `D:\ai-workspace\_backups\harbor-db\`，保留最近 30 份；daemon 任务 `db_backup` 每日 03:00 执行。
- 关系图：`workbench-design/SCHEMA-MAP.html`（44 表 / 8 域，悬停高亮），生成脚本 `workbench-design/make-schema-map.mjs`。
