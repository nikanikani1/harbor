# 站点治理 v0.1（2026-11-29）

> 目标：10 个站、4 套代码、10 个域名，做到「每个站都能回答：代码在哪、部署到哪、DNS 在哪个 Cloudflare 账号、有没有备份、到期日是哪天」。
> 数据源：Harbor `/governance` 页面（Site / Codebase / Domain 表），本文件是规则与现状快照。

## 1. 结论先行

- **不是「一个站一个仓库」**：10 个站来自 **4 套代码资产**。这本身没问题（同构站共代码更省维护），问题是「没有登记」和「没有备份」。
- **10 个域名全部已在 Cloudflare 后面**（DNS + 代理），但 **8 个在当前账号，2 个在另一个 Cloudflare 账号**（zone 状态 `moved`）。
- **2 个仓库没有 git remote**（`sites`、`movers`）——本机坏了就没了；已补本地 bundle 备份，长期应推到 GitHub。
- **部署方式不统一**：4 个静态站手工 `wrangler pages deploy`；4 个付费 AI 站 + TidyContracts 走 Render；MoveScope 托管未确认。

## 2. 仓库 → 站点

| 仓库 | 本地路径 | remote / 分支 | 承载站点 | 部署方式 | 备份 |
|---|---|---|---|---|---|
| `sites-static` | `D:\ai-workspace\sites` | **无 remote** / master | EncodeKit、XMLFormatter、FitoutHK、YueziHK | wrangler pages（手工） | ⚠️ 仅本地 bundle |
| `paid-tools` | `D:\ai-workspace\paid-tools` | `nikanikani1/paid-tools` / main | HeadshotSnap、StemExtractor、HueMirror、YardCanvas | Render（git push） | ✅ GitHub |
| `contract-site` | `D:\ai-workspace\contract-site` | `nikanikani1/station-sites` / main | TidyContracts | Render（git push） | ✅ GitHub（命名不一致） |
| `movers` | `D:\ai-workspace\movers` | **无 remote** / master | MoveScope | 未确认 | ⚠️ 仅本地 bundle |

> 注意：`paid-tools/apps/photo-studio` 用 `SITE=haircolor|landscape` 一份代码构建出 HueMirror 和 YardCanvas；`sites` 里 hk-yuezi / hk-renovation 是两套静态站配置。

## 3. 域名与 Cloudflare 账号

| 域名 | 站点 | CF zone 状态 | CF 账号 | 到期 | 备注 |
|---|---|---|---|---|---|
| yuezi.hk | YueziHK | active | 当前 | 2027-11-12 | autoRenew 未确认 |
| fitout.hk | FitoutHK | active | 当前 | 2027-11-12 | autoRenew 未确认 |
| base64kit.com | EncodeKit | **moved** | 其他 | 2027-11-09 | 记录可迁移（A/AAAA + MX/SPF + Google TXT） |
| prettyxml.com | XMLFormatter | **moved** | 其他 | 2027-11-09 | 同上 |
| tidycontracts.com | TidyContracts | active | 当前 | 2027-10-31 | Render 休眠 |
| headshotsnap.com | HeadshotSnap | active | 当前 | 待补 | |
| stemextractor.com | StemExtractor | active | 当前 | 2027-11-12 | www 未 301 |
| gethuemirror.com | HueMirror | active | 当前 | 2027-11-21 | |
| getyardcanvas.com | YardCanvas | active | 当前 | 2027-11-21 | |
| moverscope.com | MoveScope | active | 当前 | 2027-11-24 | www 未 301 |

**2 个 moved zone 的合并方案**：这两个域名仍解析在 Cloudflare（另一账号），A/AAAA 为代理记录、MX 是 Cloudflare Email Routing、TXT 有 SPF 与 Google 验证。合并到当前账号需要：① 当前账号 add zone；② 按现有记录新建 A/AAAA/MX/TXT（代理状态一致）；③ 在 Dynadot 把 NS 改成新账号分配的一对；④ 观察 24h，旧账号 zone 会变成 moved。风险点：NS 切换窗口 5–30 分钟，必须先把记录建全。

## 4. 已发现的治理缺口（按优先级）

- **P0 仓库无异地备份**：`sites`、`movers` 无 remote。已生成 `D:\ai-workspace\_backups\*.bundle`；下一步建 GitHub 私有仓库并 push。
- **P0 域名到期记录不全**：有 3 个域名（headshotsnap 及 2 个 moved zone 待核对）没有到期日；`yuezi.hk` / `fitout.hk` 自动续费未开启。
- **P1 Cloudflare 账号分裂**：base64kit / prettyxml 在另一账号；当前 token 无法管理。
- **P1 部署不统一**：静态站手工部署、Render 站靠 git push；没有「部署后自动验证」和统一回滚入口（`Deployment` 表已预留）。
- **P1 仓库命名不一致**：`contract-site` → `station-sites`；建议改名或加 README 说明。
- **P2 废弃项目混在根目录**：`priceread`、`pricing-watch-app` 不属于 10 站，应归档；`render-keepalive` 仍服务 TidyContracts 保活。
- **P2 www 归一缺失**：`stemextractor.com`、`moverscope.com` 的 www 没有 301 到 apex。

## 5. 治理规则（从今天起执行）

1. **一个站必须登记四项**：代码仓库（+ remote）、部署方式、DNS 账号、域名到期日。缺一项不允许上线（`LaunchRun` 门禁在 V1 实现）。
2. **仓库可以多站共用**，但 `Codebase` 里必须写明「哪几个站、用什么构建变量」；一次部署影响几个站要在部署前提示。
3. **部署必须留下 `Deployment` 记录**（commit、站点、时间、结果、回滚目标），禁止「本地改完直接传」。
4. **所有域名统一在同一个 Cloudflare 账号**；新增站先加 zone，再改 NS，再上线。
5. **每个仓库必须有 remote 备份**，无 remote 的仓库每周五自动 bundle 到 `D:\ai-workspace\_backups`（下一步做成任务）。
6. **密钥不进仓库**：密钥只放 `.env.local` / DPAPI vault / 云平台 Secret；Harbor 只存引用。
7. **废弃项目移到 `_archive/`**，不留在根目录干扰。

## 6. 下一步（按顺序）

1. 给 `sites`、`movers` 建 GitHub 私有仓库并 push（需确认仓库名，建议 `sites-static`、`movers`）。
2. 合并 `base64kit.com` / `prettyxml.com` 到当前 Cloudflare 账号（需 Dynadot 改 NS，见 §3 方案）。
3. 把 4 个静态站接到 Cloudflare Pages 的 Git 集成（或 GitHub Actions），去掉手工 `wrangler`。
4. 给 4 个 Render 站确认「保留 Render」还是「迁 Cloudflare Workers」——AI 图片/音频站涉及 CPU/R2，V1 再决定。
5. 3 个域名补到期记录 + 开启 autoRenew；www 301 补齐。

## 7. 「都接 CF」的现状口径

- **DNS/代理：10/10 已接 Cloudflare**（包括 2 个在另一账号的）。
- **部署：4/10 在 Cloudflare Pages/Workers**（4 个静态站），4 个 AI 站 + TidyContracts 在 Render（DNS 仍走 CF），MoveScope 待确认。
- **CI：0 个仓库接入 Cloudflare Git 集成**；目前是手工/平台自动构建。
- 因此「都接 CF」还差：**账号合并 + 部署入口统一 + CI**，不是 DNS 层。
