# 目标完成审计 — Harbor 共享工作台

> 审计时间：2026-11-29 04:30（Asia/Shanghai）· 方式：DB 计数 + 页面 200 + 任务/回归/CI 证据
> 对照目标：「站点维度记录技术栈/账号密钥/变更与决策时间线/GSC 与复盘效果/公私任务与进度/监控渠道-webhook 映射；标准化一项目一仓库与代码审查流水线；10 站回归测试；所有信息以站点维度可追溯」

## 1. 目标维度 → 实现 → 证据

| 目标维度 | 实现 | 证据 |
|---|---|---|
| 技术栈 | `TechStack` 分层记录（framework/hosting/db/ai/payment/...) | 37 条，覆盖 10 站；站点详情「技术栈」 |
| 账号 / 密钥引用 | `Credential` 只存 env/vault 引用 + 额度 + 验证日；`ApiUsageSnapshot` | 13 条；`/assets` 页展示；无明文入库 |
| 变更时间线 | `ChangeLog` + `/changes` + `tools/log-change.mjs` + `POST /api/changes` | 31 条；10 站均有归属；站点详情「变更时间线」 |
| 决策记录 | `DecisionLog`（为什么改成现在这样） | 4 条（Workers 迁移、客资模式、Tidy 暂停、单仓多站） |
| GSC 与复盘效果 | GSC 浏览器拉取 → `SiteMetricDaily` / `GscQueryDaily`；`ReviewEffect` 记录改动效果 | 9/10 站出数、80 条查询；3 条效果记录；站点详情「GSC 近 7 天」 |
| 复盘周期与动作 | `ReviewCycle`（每周三自动）+ `ReviewAction` 状态机 + `tools/review-action.mjs` | 10 个周期、15 条动作；execute 写 ChangeLog，verify 写 ReviewEffect |
| 公私任务与进度 | `Task.visibility(shared/site)` + `progress`/`progressNote`；daemon 执行时更新 | 15 个任务（巡检/回归/GSC/标准/告警/复盘）；任务页与站点详情可见 |
| 监控渠道-webhook 映射 | `MonitorChannel` + `MonitorRule` + `Alert.channel/notifiedAt`；`alert-router` 按规则投递 | 6 渠道 + 8 规则；每 15 分钟路由；已实测投递系统群；`/monitoring` 显示投递状态 |
| 一项目一仓库 + 代码审查流水线 | 4 仓映射 + `PIPELINE.md` + 3 类 CI 模板；4 仓 verify-only CI 已落地 | `docs/CI-ROLLOUT.md`；4 仓 Actions 全绿（sites-static/paid-tools/movers/contract-site） |
| 仓库标准化 | `RepoStandard` + `StandardCheck`（warn-only，90 天历史） | 7 条规则、28 条检查（23 pass / 5 warn / 0 fail）；治理页可查 |
| 10 站回归测试 | `worker/regression.mjs` 110 项；daemon 每日 09:30 | 基线 101 pass / 4 warn / 5 degraded / 0 fail；`docs/REGRESSION.md` |
| 站点维度可追溯 | 站点详情聚合：档案/域名/巡检/技术栈/密钥/变更/部署/复盘效果/GSC/任务 | `/sites/<slug>` 全部 200 |

## 2. 每站数据完整性（审计时）

| 站点 | 档案 | 技术栈 | 变更 | 复盘效果 | 部署 | GSC 曝光 | GSC 点击 | 均排 |
|---|---|---|---|---|---|---|---|---|
| YueziHK | ✅ | 6 | 4 | 2 | 2 | 726 | 19 | 32.6 |
| FitoutHK | ✅ | 3 | 4 | 1 | 2 | 1,340 | 13 | 44.0 |
| EncodeKit | ✅ | 3 | 3 | 0 | 1 | 89 | 0 | 38.6 |
| XMLFormatter | ✅ | 3 | 1 | 0 | 1 | 99 | 0 | 65.1 |
| StemExtractor | ✅ | 6 | 1 | 0 | 1 | 406 | 5 | 53.6 |
| HeadshotSnap | ✅ | 4 | 1 | 0 | 1 | 30 | 0 | 76.5 |
| HueMirror | ✅ | 2 | 1 | 0 | 1 | GSC 处理中 | — | — |
| YardCanvas | ✅ | 2 | 1 | 0 | 1 | 10 | 0 | 28.2 |
| TidyContracts | ✅ | 5 | 2 | 0 | 1 | 23 | 0 | 71.2 |
| MoveScope | ✅ | 3 | 2 | 0 | 1 | 4,340 | 3 | 58.6 |

## 3. 自动化任务（daemon 常驻）

| 任务 | 计划 | 状态 |
|---|---|---|
| 全站健康巡检 `site_health` | 每日 08:00 | 启用 |
| 全站回归 `regression_scan` | 每日 09:30 | 启用（最近 SUCCESS） |
| GSC 同步 `gsc_sync` | 每日 10:00 | 启用（拉取→入库） |
| 仓库标准 `standards_check` | 每日 11:00 | 启用（SUCCESS 1.6s） |
| 告警路由 `alert_dispatch` | 每 15 分钟 | 启用（pending=0） |
| 周复盘 `weekly_review` | 周三 12:00 | 启用（SUCCESS 200ms） |

## 4. 已知缺口 / 外部依赖（不阻塞目标能力）

1. **飞书 5 个 webhook**：已于 2026-11-29 配置完成（用户提供），5 个群逐个测试通过，告警路由已验证 `uptime→system / task→task / lead→lead / seo→seo / report→report`；不再回退系统群。
2. **分支保护未生效**：GitHub Free 私有仓限制，需升级 Team 或保持 Free（CI 仍运行）。
3. **HueMirror GSC 数据**：属性已验证，GSC 显示「正在处理数据，约 1 天」，次日自动任务会补。
4. **付费/客资真实数据**：Waffo 真实卡支付、IMAP 客资尚未接通，属 V1 范围。
5. **V2 全量迁移**：目前为 V0.5 + V2 M0（ChangeLog/StandardCheck/ReviewEffect 等核心表已落地），24 表完整版未全量迁移。

## 5. 结论

目标中的**能力与数据链路均已落地并可验证**：10 站逐站可追溯、GSC 9/10 真实数据、复盘闭环、公私任务进度、监控映射与路由、标准化 warn-only、4 仓 CI、110 项回归 0 fail。
剩余项为**外部授权/计划限制/后续增强**，不改变“工作台已可用”的事实。
