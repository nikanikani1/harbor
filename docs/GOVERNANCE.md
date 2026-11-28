# 站点治理 v0.1（2026-11-29）

> 目标：10 个站、4 套代码、10 个域名，做到「每个站都能回答：代码在哪、部署到哪、DNS 在哪个 Cloudflare 账号、有没有备份、到期日是哪天」。
> 数据源：Harbor `/governance` 页面（Site / Codebase / Domain 表），本文件是规则与现状快照。

## 1. 结论先行（2026-11-29 更新）

- **不是「一个站一个仓库」**：10 个站来自 **4 套代码资产**。这本身没问题（同构站共代码更省维护），问题是「没有登记」和「没有备份」。
- **10 个域名全部在当前 Cloudflare 账号且 active**：`base64kit.com` / `prettyxml.com` 之前是 `moved` 残留副本，已移除后重新添加并激活（NS 未变）。
- **2 个仓库已补 GitHub remote**：`sites-static`、`movers`（私有仓库，已 push）。
- **托管实际情况（更正）**：4 个静态站在 **Cloudflare Pages**；4 个 AI 站在 **Cloudflare Workers（custom domain）**；只有 TidyContracts 还在 Render（已暂停，`tidycontracts-cf` Worker 已存在但未绑域名）。
- **Workers Paid $5 已生效**（账号内可见 Workers Paid Plan），4 个 AI 站就是跑在它上面。

## 2. 仓库 → 站点

| 仓库 | 本地路径 | remote / 分支 | 承载站点 | 部署方式 | 备份 |
|---|---|---|---|---|---|
| `sites-static` | `D:\ai-workspace\sites` | `nikanikani1/sites-static` / master | EncodeKit、XMLFormatter、FitoutHK、YueziHK | Cloudflare Pages（wrangler 手工） | ✅ GitHub |
| `paid-tools` | `D:\ai-workspace\paid-tools` | `nikanikani1/paid-tools` / main | HeadshotSnap、StemExtractor、HueMirror、YardCanvas | Cloudflare Workers（OpenNext，custom domain） | ✅ GitHub |
| `contract-site` | `D:\ai-workspace\contract-site` | `nikanikani1/station-sites` / main | TidyContracts | Render（已暂停；`tidycontracts-cf` Worker 待切） | ✅ GitHub（命名不一致） |
| `movers` | `D:\ai-workspace\movers` | `nikanikani1/movers` / master | MoveScope | Cloudflare Pages | ✅ GitHub |

> 注意：`paid-tools/apps/photo-studio` 用 `SITE=haircolor|landscape` 一份代码构建出 HueMirror 和 YardCanvas；`sites` 里 hk-yuezi / hk-renovation 是两套静态站配置。

## 3. 域名与 Cloudflare 账号

| 域名 | 站点 | CF zone 状态 | CF 账号 | 到期 | 备注 |
|---|---|---|---|---|---|
| yuezi.hk | YueziHK | active | 当前 | 2027-11-12 | autoRenew 未确认 |
| fitout.hk | FitoutHK | active | 当前 | 2027-11-12 | autoRenew 未确认 |
| base64kit.com | EncodeKit | active | 当前 | 2027-11-09 | 2026-11-29 从 moved 残留副本恢复 |
| prettyxml.com | XMLFormatter | active | 当前 | 2027-11-09 | 同上 |
| tidycontracts.com | TidyContracts | active | 当前 | 2027-10-31 | Render 休眠，Worker 已建未绑域名 |
| headshotsnap.com | HeadshotSnap | active | 当前 | 2027-11-12 | |
| stemextractor.com | StemExtractor | active | 当前 | 2027-11-12 | www 未 301 |
| gethuemirror.com | HueMirror | active | 当前 | 2027-11-21 | |
| getyardcanvas.com | YardCanvas | active | 当前 | 2027-11-21 | |
| moverscope.com | MoveScope | active | 当前 | 2027-11-24 | www 未 301 |

> 2026-11-29 处理：两个 `moved` zone 已在控制台移除后重新添加，NS 仍是 `corey/tegan`，自动扫描恢复了 A/AAAA/MX/TXT，站点验证 200。

## 4. 已发现的治理缺口（按优先级，2026-11-29 更新）

- **P0 域名自动续费未开启**：10 个域名都是 `autoRenew=false`；到期前忘续费 = 站点归零，建议在 Dynadot 全部开启 + 到期前 60 天提醒。
- **P1 部署不统一**：4 个静态站手工 `wrangler pages deploy`；Workers 站靠平台部署；没有统一 CI 与 `Deployment` 回滚入口（表已预留）。
- **P1 TidyContracts 仍在 Render**：`tidycontracts-cf` Worker 已建，域名未绑；站点暂停中，恢复时切。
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

1. 给 `sites-static`、`movers` 接 Cloudflare Pages 的 Git 集成/CI（现在 push 不会自动部署）。
2. TidyContracts 恢复时把 `tidycontracts.com` 绑到 `tidycontracts-cf` Worker，删 Render 服务。
3. 10 个域名全部开启 auto-renew + 到期前 60 天提醒；补 www 301。
4. 建立部署记录：每次部署写 `Deployment`（commit、站点、结果、回滚目标）。
5. `priceread`、`pricing-watch-app` 移到 `_archive/`；`contract-site` 仓库改名或补说明。

## 7. 「都接 CF」的现状口径（2026-11-29）

- **DNS/代理：10/10 在 Cloudflare 当前账号**，全部 active。
- **托管：9/10 在 Cloudflare**——4 个静态站 + MoveScope 在 Pages，4 个 AI 站在 Workers（custom domain + Workers Paid）；只有 TidyContracts 仍在 Render（已暂停）。
- **CI：0 个仓库接入 Cloudflare Git 集成**；静态站靠手工 `wrangler pages deploy`，Workers 站靠平台构建。
- 因此「都接 CF」还差：**TidyContracts 切 Worker + 静态站接 CI/部署记录**。
