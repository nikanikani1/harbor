# HANDOVER — 交给下一个 AI 的接手说明

> 目标：下一个 AI（或人）读完这份文档，能在 30 分钟内接手 Harbor，不需要重新摸索。
> 最后更新：2026-11-29 12:00（Asia/Shanghai）

## 1. 先读什么（按顺序）

1. `harbor/README.md` — 运行方式、外网入口、数据存储、共享工作台规则
2. `harbor/docs/GOAL-AUDIT.md` — 目标与当前能力、已知缺口
3. `harbor/docs/PIPELINE.md` — 变更 → 验证 → 部署 → 回归门禁
4. `harbor/docs/REGRESSION.md` — 10 站回归测试
5. `workbench-design/WORKBENCH-V2.md` — 完整 V2 设计（24 表蓝图，当前落地子集）
6. `workbench-design/SCHEMA-MAP.html` — 44 张表关系图

## 2. 系统全貌

- **Harbor**：Next.js 16 + Prisma + 本地 SQLite，本机运行；外网 `https://harbor.moverscope.com`（Basic Auth，Cloudflare named tunnel → 本机 4401 代理 → 4400）
- **daemon**：本机 `worker/daemon.mjs`，每 30s 心跳；每日巡检 08:00、回归 09:30、GSC 10:00、标准检查 11:00、周复盘周三 12:00、告警路由每 15 分钟、数据库备份 03:00、Harbor 自检 07:30
- **数据**：`harbor/prisma/dev.db`（SQLite，44 表），**不在云端**；备份 `D:\ai-workspace\_backups\harbor-db\`（保留 30 份）
- **外网**：Cloudflare Tunnel + Access/Basic Auth；云端没有数据库

## 3. 关键命令

```bash
cd D:\ai-workspace\harbor
# 启动 Web / 代理 / Tunnel（本机任务已注册，通常无需手动）
wscript scripts\run-web.vbs        # 4400
wscript scripts\run-proxy.vbs      # 4401 Basic Auth
wscript scripts\run-worker.vbs     # daemon
# 自检（改完 Harbor 必跑）
node worker/harbor-check.mjs
# 站点回归
node worker/regression.mjs --json
# 数据库备份 / 恢复
node worker/backup-db.mjs
# 变更登记
node tools/log-change.mjs --site=... --type=... --title="..." --why="..."
# 复盘动作
node tools/review-action.mjs list|approve|execute|verify --id=...
```

## 4. 密钥与账号（只存引用）

- Web 登录：Basic Auth（凭据在运行配置中，不写入本仓库）
- 飞书 webhook：`.env` 的 `FEISHU_WEBHOOK` / `_LINK` / `_SEO` / `_LEAD` / `_TASK` / `_REPORT`；完整值在 `harbor/secrets/feishu-webhooks.json`（gitignored）
- Cloudflare / GitHub / Semrush / Waffo / Replicate / Neon：见 `/assets` 页面的引用名；明文只在 `.env` / 浏览器登录态
- Semrush 两个账号 `nikawang` / `nikawang2` 已登记为资产；**到期日待核对**（Semrush 后台 → 订阅），拿到后填 `Credential.expiresAt`

## 5. 接手后的第一小时

1. 跑 `node worker/harbor-check.mjs`，确认 20 项全过
2. 打开 `/`、`/sites`、`/backlinks`、`/keywords` 看数据是否最新
3. 检查 daemon 心跳（`/tasks` 或 DB `Runner.lastHeartbeatAt`）
4. 跑一次 `node worker/regression.mjs`（10 站 110 项，期望 0 fail）
5. 读最近 20 条 `ChangeLog`，了解当前状态与待办
6. 不要直接改线上站点：先看 `/reviews` 的待批准动作和 `PIPELINE.md` 门禁

## 6. 已知边界（不要假装没有）

- Harbor 是**单机**：本机断网/关机，工作台与外网入口都不可用；没有高可用/多副本
- SQLite 是单文件：并发写入能力有限；Harbor 是低并发工作台，可接受
- GSC 数据靠浏览器会话拉取（`tools/gsc-pull-harbor.mjs` → `gsc-ingest`）；若 Google 登录失效，任务会失败但不会写假数据
- 飞书群已配置 5 个 webhook；群本身由用户创建
- `workbench-design/WORKBENCH-V2.md` 是完整蓝图；当前只落地核心表（ChangeLog/StandardCheck/ReviewEffect 等），不是全部 24 表
- 外链平台历史 1000+ 成功记录尚未导出；当前外链库是 2026-11-12 的 124 条渠道 + 183 条投递记录
- 不要提交 `.env`、`secrets/`、`_backups/`；不要把密钥写进代码或文档

## 7. 备份清单（人类 + AI 的上下文）

- 数据：`D:\ai-workspace\_backups\harbor-db\`（每日 03:00，30 份）
- 技能：`C:\Users\ht\.dsh\skills\`（由 `worker/backup-context.mjs` 备份）
- 设计/规范：`workbench-design/`、`harbor/docs/`
- Schema/种子：`harbor/prisma/schema.prisma`、`harbor/data/seed.json`
- 提示词/会话：当前 DSH 会话不是文件；重要决策请落到 `ChangeLog` / `DecisionLog` / 本文档，别只留在聊天里
