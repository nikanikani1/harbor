# PIPELINE — 代码变更 → 验证 → 部署 → 回归 标准流水线（v0.1）

> 日期：2026-11-29 ｜ 状态：草案（可直接落地，V1 再补 Harbor 入库端点）
> 配套模板：`harbor/templates/ci/pages-static.yml`、`workers.yml`、`next.yml`、`PULL_REQUEST_TEMPLATE.md`
> 上游依据：`harbor/docs/GOVERNANCE.md`（仓库→站点→域名登记）、`paid-tools/docs/DEPLOY-ROLLBACK.md`、`contract-site/docs/cloudflare-migration.md`、`movers/web/DEPLOY.md`、`sites/*/README.md`
>
> 一句话：**构建成功 ≠ 线上没坏。** 本流水线的目的不是“让 CI 绿”，而是让每次改动都留下「diff + 为什么 + 影响谁 + 怎么退」四件证据，并在部署后自动证明线上还能用。

---

## 1. 结论先行

1. **4 套代码资产撑 10 个站**（不是一站一仓）：`paid-tools`（4 个 Workers）、`sites-static`（4 个 Pages 静态站）、`movers`（1 个 Pages 静态导出站）、`contract-site`（1 个 Worker route 站）。同构站共用代码本身合理，问题在「没有登记、没有门禁」。
2. **部署已经自动化，验证没有**：Pages 4+1 个项目接了 Git 集成；paid-tools 走 Workers Builds；contract-site 走 Worker route。但 **push 即上线，线上好坏没人自动证明**。
3. **CI 覆盖现状**：`paid-tools` 有 `ci.yml`（只验证：install/typecheck/3 个 next build）+ `monitor.yml`（每日只读巡检）；`contract-site` 有一个 **必失败** 的 `deploy-cloudflare.yml`（`working-directory: contract-site` 在仓库根即 contract-site 时不存在）；`sites-static`、`movers`、`harbor` **零 workflow**。
4. **最大的事故类型不是“构建失败”**：而是「构建成功但线上坏」——Windows 产物上 Workers 全 500、PR 改了共用代码让另一个站回归、secrets 配错、Pages 部署目录口径不一致。这些只有**部署后冒烟/回归**能抓到。
5. **先补的三件事**（按顺序）：① 4 个仓库装上 CI 模板（先 verify 不 deploy）；② PR 门禁四件套（diff/ChangeLog/影响站点/回滚）；③ 部署后冒烟 + `RegressionRun` 入库（V1 端点）+ 回滚点自动记录。

---

## 2. 现状盘点

### 2.1 总表（2026-11-29 实测）

| 仓库 | 本地路径 | remote / 分支 | 技术栈 | 构建命令 | 部署方式 | CI 现状 | 回滚能力 | 主要缺口 |
|---|---|---|---|---|---|---|---|---|
| `paid-tools` | `D:\ai-workspace\paid-tools` | `nikanikani1/paid-tools` / `main` | npm workspaces + Next 16 + OpenNext；apps：voice / headshot / photo-studio（photo 一份代码出 2 站） | `npm ci` → `npm run typecheck` → `npm run build:{voice,headshot,photo}` → `npm run db:generate` → `npm run cf:build:*`（**必须 Linux**） | Cloudflare Workers Builds（每 app 一个项目：`paid-tools-voice` / `paid-tools-headshot` / `paid-tools-haircolor` / `paid-tools-landscape`）；photo 用两份 wrangler 配置 | ✅ `ci.yml`（验证）+ ✅ `monitor.yml`（每日 01:00 UTC 冒烟+指标） | `wrangler deployments list` → `wrangler rollback <version-id>`；两站独立 | ① CI 不跑 open-next/dry-run ② 不部署、不冒烟、不记录回滚点 ③ `/api/version` commit=`dev`（未注入 GIT_COMMIT）④ photo 两站不在 CI |
| `sites-static` | `D:\ai-workspace\sites` | `nikanikani1/sites-static` / `master` | 纯静态 HTML + Python 生成器（`_build/build.py`，输出到站点根目录）；4 站：EncodeKit / XMLFormatter / YueziHK / FitoutHK | `PYTHONIOENCODING=utf-8 python3 _build/build.py`（每站，写站点根）；`node pack-dist.mjs`（仅 encode/xml，**硬编码 D:/ 路径**） | Cloudflare Pages（Git 集成，push 自动构建）：encodekit / xmlformatter / hk-yuezi / fitout-hk | ❌ 无 workflow | Pages Dashboard → Deployments → Rollback；或重部署旧 commit | ① 无任何 CI 门禁 ② `pack-dist.mjs` 硬编码 `D:/ai-workspace/sites`，CI 不可用 ③ 部署目录口径不一致：build.py 写站点根，hk-yuezi README 部署根目录、hk-renovation README 部署 `dist/`（历史打包快照）④ 项目名有出入（`xmlformatter` vs `xml-formatter`、`hk-yuezi` vs `yuezi-hk`，**以 CF 控制台为准**）⑤ QA 脚本（qa-check.mjs / _build/qa.py）没接进流程 |
| `movers` | `D:\ai-workspace\movers` | `nikanikani1/movers` / `master` | Next 16 静态导出（`web/`，`output: export`）+ Python 数据管道（`scripts/` FMCSA 抓取） | `cd web && npx next build --webpack` → `web/out` | Cloudflare Pages 项目 `moverscope`；域名 moverscope.com | ❌ 无 workflow | Pages Dashboard 回滚 / 重部署旧 commit | ① 无 CI ② 数据新鲜度（L1/L2 更新）没接 CI/定时任务 ③ 部署靠本机 wrangler（`DEPLOY.md`），无部署记录 |
| `contract-site` | `D:\ai-workspace\contract-site` | `nikanikani1/station-sites` / `main`（**仓库命名不一致**） | Next 16 + OpenNext + Neon Postgres + Prisma + Tailwind v4；站 TidyContracts | `npm ci` → `npx prisma generate` → `npm run lint` → `npm run build`（webpack）→ `npm run cf:build` | Worker `tidycontracts-cf`，route 接管 `tidycontracts.com/*` + `www`；Render 为历史遗留（服务应清理） | ⚠️ `deploy-cloudflare.yml` 存在但**必失败**（错误 `working-directory`）、只触发 `cloudflare-migration` 分支/手动、无 lint/typecheck/冒烟 | `wrangler deployments list` / `versions list` → `wrangler rollback`；DB 只向前兼容 | ① 修 workflow ② 无 lint/typecheck/测试门禁 ③ `/api/version` 仍读 `RENDER_*`，在 CF 上恒 `unknown` ④ Prisma schema 变更无审批/备份流程 ⑤ Render 残留 |
| `harbor`（控制台，非站点仓库） | `D:\ai-workspace\harbor` | 本地 `master`，未见 remote | Next 16 + SQLite/Prisma；`worker/check.mjs`（6 项健康巡检入库）、`worker/notify.mjs`（飞书） | `npm run build`；`npm run check` / `check:dry` | 本机 / 隧道（非公开站点） | ❌ 无 workflow | 本地 SQLite 备份 | ① `ChangeLog` / `RegressionRun` 表已建但**没有写入 API/UI** ② 无 CI ③ 部署记录仍靠手写 |

### 2.2 站点 → 代码 → 部署 映射（10 站）

| 站点 | 域名 | 代码资产 | 部署 | 关键冒烟 |
|---|---|---|---|---|
| HeadshotSnap | headshotsnap.com | paid-tools/apps/headshot | Worker `paid-tools-headshot` | `/` `/pricing` `/api/version` `/api/health` `/sitemap.xml` |
| StemExtractor | stemextractor.com | paid-tools/apps/voice | Worker `paid-tools-voice` | 同上 |
| HueMirror | gethuemirror.com | paid-tools/apps/photo-studio + `wrangler.haircolor.jsonc` | Worker `paid-tools-haircolor` | `/` `/api/version` `/api/health` |
| YardCanvas | getyardcanvas.com | 同上 + `wrangler.jsonc` | Worker `paid-tools-landscape` | 同上 |
| EncodeKit | base64kit.com | sites/encode-decode | Pages `encodekit` | `/` `/base64-decode/` `/sitemap.xml` `/robots.txt` |
| XMLFormatter | prettyxml.com | sites/xml-formatter | Pages `xmlformatter`（待确认） | `/` `/xml-formatter/` `/sitemap.xml` |
| YueziHK | yuezi.hk | sites/hk-yuezi | Pages `hk-yuezi`（待确认） | `/` `/centres/` `/sitemap.xml` |
| FitoutHK | fitout.hk | sites/hk-renovation | Pages `fitout-hk` | `/` `/companies/` `/sitemap.xml` |
| MoveScope | moverscope.com | movers/web | Pages `moverscope` | `/` `/cost/` `/movers/` `/data-changelog/` |
| TidyContracts | tidycontracts.com | contract-site | Worker `tidycontracts-cf`（route） | `/`→`/en` `/en` `/zh` `/en/pricing` `/api/version` |

> 域名 10/10 在当前 Cloudflare 账号且 active；`www` 301 已有两个域（stemextractor / moverscope），其余上线新站时按同样标准检查。

---

## 3. 设计原则

1. **验证与部署分离**：PR/push 只允许「构建 + 检查 + dry-run」，生产写入只发生在受控的 deploy job（`environment: production`，需人工审批）。
2. **部署后必须证明**：每次部署都跑冒烟（关键页/API/SEO 文件）+ 回归（站点清单），结果落 artifact，并尽力写 Harbor。
3. **共用代码 = 全量回归**：`paid-tools` 的 photo-studio 一份代码出两站；`sites-static` 四站共享 `_headers`/`_redirects`/QA 脚本。改共用部分默认「所有相关站受影响」。
4. **门禁四件套缺一不可**：代码 diff、ChangeLog（why/before/after）、受影响站点与回归范围、回滚方式。
5. **失败默认阻断，warn 必须可见**：构建/冒烟/回归 FAIL 阻断；指标类 warn 只进 summary/artifact/飞书，避免“慢一点就红”。
6. **密钥只进 environment / Cloudflare Secret，不进仓库、不进 CI 日志**。CI 模板里的全部是占位符。

---

## 4. 三类流水线（文字流程图）

### 4.1 静态站（sites-static；movers 用变体）— `pages-static.yml`

```
push/PR(master) ──► verify(matrix: 4 站)
   install(python3/node22) → build(_build/build.py)
   → QA(HTML 链接/资源/SEO：qa-check.mjs 或 _build/qa.py)
   → stage(排除 _build/_qa/*.md) → 本地 http.server 冒烟(关键页 200 + <title>)
   → artifact(可部署目录 + QA JSON)
                          │
workflow_dispatch(deploy=true) ──► deploy(matrix)
   download artifact → wrangler pages deploy --project-name=<site> --branch=master
                          │
                          ▼
                     regression(线上)
   home/deep/sitemap/robots 200 + www→apex 301
   → regression-<site>.json → POST Harbor(V1，未配置则 skip) → artifact
                          │
                          ▼
                     notify(飞书：verify/deploy/regression 三段结果)
```

失败语义：`build/QA/local smoke` 任一 FAIL → verify 红，阻断合并；`deploy` 只在 dispatch 且 `deploy=true`；`regression` FAIL → 触发回滚（第 8 节）。

> 现状提醒：Pages 已接 Git 集成，push 会自动部署，所以模板默认 **push 只验证**；要改成 CI 独占部署，先关 Pages 的 Git 集成，再把 deploy 的 if 改成 push 也触发。

### 4.2 Workers 站（paid-tools）— `workers.yml`

```
push/PR(main) ──► verify(matrix: voice｜headshot｜photo-studio)
   setup-node22 → npm ci → db:generate → typecheck
   → next build(站点 URL/kind 注入) → cf:build(open-next)
   → wrangler deploy --dry-run（产物必须产出 worker.js）
                          │
workflow_dispatch(deploy=true) ──► deploy(matrix: 4 个 Worker)
   ① 记录回滚点 wrangler deployments list --json → artifact
   ② cf:build(再次，Linux) → wrangler deploy（voice/headshot/photo 两份配置）
                          │
                          ▼
   smoke：/api/version 200 + commit 对账（GIT_COMMIT 注入前 warn）+ /api/health 200
          + /、/pricing、sitemap、robots ✓
                          │
                          ▼
   regression：tools/smoke-paid-tools.mjs（27 项必须全 PASS）
          + monitor（critical 阻断 / warn 不阻断）→ Harbor(V1) → 飞书
```

关键补丁：
- 构建/部署注入 `GIT_COMMIT=${{ github.sha }}`，让 `/api/version.commit` 从 `dev` 变成真 commit（代码侧读取已存在）。
- `wrangler rollback` 只回代码+配置，**secrets 是版本快照**；若事故是 secrets 配错，应 `wrangler secret put` 修正后重部署，不要用 rollback 带坏 secret。
- `cf:build` 必须 Linux（Windows 产物线上 500 是已复现的坑）。

### 4.3 Next 站（contract-site）— `next.yml`

```
push/PR(main) ──► verify
   setup-node22 → npm ci → prisma generate
   → lint → tsc --noEmit → test(有脚本才跑)
   → next build(webpack) → open-next build → wrangler deploy --dry-run
   → （PR 改了 prisma/ 时打 warning：数据库变更需审批+备份）
                          │
workflow_dispatch(deploy=true, environment=production) ──► deploy
   ① 记录回滚点（wrangler deployments list --json → artifact）
   ② cf:build → wrangler deploy（Worker tidycontracts-cf，route 接管两个域名）
                          │
                          ▼
   smoke：/ → 30x 且跟随 200；/en /zh /en/pricing /en/review /en/templates
          /robots.txt /sitemap.xml；/api/version 200 + commit 对账（当前 warn）
                          │
                          ▼
   regression：多语言页面 200 + canonical 不含 localhost + sitemap 含正式域名
          → Harbor(V1) → 飞书
```

补充：数据库只做**向前兼容迁移**（加列/加表，不删不改类型）；CI 永远不跑 `db push`/`migrate deploy`。

---

## 5. 变更门禁（Definition of Done）

### 5.1 每次改动必须包含四件套

| # | 要素 | 落点 | 不合格的后果 |
|---|---|---|---|
| a | 代码 diff（含手工动作清单） | PR「1. diff」节 + commit | 无法 review、无法回滚 |
| b | Harbor `ChangeLog` 条目（why / before / after / impact） | PR「8. 登记」JSON +仓库 PR 模板 | 下次不知道为什么改、回归无从对齐 |
| c | 受影响站点 + 回归范围 | PR「4/5」节 | 共用代码回归漏站 |
| d | 回滚方式（命令/控制台路径/旧版本号） | PR「6」节 + deploy 回滚点 artifact | 事故时现找命令 |

### 5.2 PR 模板

已产出 `harbor/templates/ci/PULL_REQUEST_TEMPLATE.md`，章节固定为：
`0 一句话 → 1 diff → 2 why → 3 before/after → 4 受影响站点 → 5 回归范围 → 6 回滚 → 7 证据 → 8 Harbor JSON → 9 AI DoD → 10 commit 约定 → 11 审阅`。
安装：复制到各仓库 `.github/PULL_REQUEST_TEMPLATE.md`（仓库根或 `.github/` 均可，建议 `.github/`）。

### 5.3 Commit 约定

```
<type>(<repo>/<site>): <≤50 字摘要>

why: ...
before: ...
after: ...

Sites-Impact: paid-tools/voice, paid-tools/headshot
Regression: smoke-27, version-health
Rollback: worker-version paid-tools-voice
ChangeLog: <harbor id 或 PR 链接>
```

- 一个 commit = 一个可回滚单元；跨仓库改动拆 PR、用同一 ChangeLog 关联。
- 合并：squash merge，PR 标题即 commit 标题。
- 禁止 `update` / `fix bug` / `wip`；`hotfix` 必须附事故一句话与回滚点。

### 5.4 AI 执行完成定义（DoD）

- [ ] diff 只含相关文件（无顺手格式化/无关重排）
- [ ] 本地等价命令全绿（见附录 B）
- [ ] CI 绿；红必须贴原因与豁免理由（默认不豁免）
- [ ] ChangeLog 四项齐全（why/before/after/impact）
- [ ] 受影响站点 + 回归范围已登记
- [ ] 回滚方式可执行且已确认旧版本号
- [ ] 实际跑了部署后冒烟（不是“应该没问题”）
- [ ] 飞书通知已发（结果一条）
- [ ] 未提交密钥；未把未验证版本推生产

### 5.5 合并门禁（GitHub 侧设置，本地无法改，列为待办）

- `main`（paid-tools/contract-site）与 `master`（sites-static/movers）：禁止直接 push，必须 PR。
- 受保护分支 required checks：`verify`（三模板同名 job 可 merge 前统一为 `verify`）。
- deploy job 挂 `environment: production`，配置 required reviewers（1 人）。
- secrets 分环境：`CLOUDFLARE_API_TOKEN` 只授予 production environment。
- 状态检查未配置前，PR 模板至少保证人工勾选 DoD。

---

## 6. 与 Harbor `ChangeLog` / `RegressionRun` 的对接

### 6.1 数据模型（已有，见 `harbor/prisma/schema.prisma`）

| 模型 | 关键字段 | 流水线写入时机 |
|---|---|---|
| `ChangeLog` | `siteId, type, title, why, before, after, impact, evidenceUrl, operator, agentRunId, deploymentId, severity, occurredAt` | PR 合入 / 部署完成时（人工或 CI POST） |
| `RegressionRun` | `siteId, startedAt, finishedAt, status(running/pass/warn/fail), passed, failed, degraded, summary, reportPath` | 每次 verify/部署后回归开始时建、结束时更新 |
| `Deployment` | `siteId, codebaseId, commit, url, status(success/failed/rolled_back), deployedAt, rollbackOf, note` | 每次部署（Pages/Workers/route）成功后 |

### 6.2 现状与 V1 缺口

- **已存在**：表结构、`worker/check.mjs`（6 项健康检查 → `HealthCheck`/`Alert`/`Timeline`）、`worker/notify.mjs`（飞书，读 `sites/_ops/patrol/.feishu-webhook`）。
- **缺**：没有任何 HTTP 入库端点；`ChangeLog`/`RegressionRun` 没有 UI/API 写入。
- **过渡方案（本周末可用）**：CI 把回归结果作为 artifact + 飞书摘要；人工在 Harbor `/governance` 或 Prisma Studio 补 `Deployment` 一行。PR 模板里的 JSON 就是给后续脚本的输入。
- **V1 端点规格（建议）**：`POST /api/ci/regression`，`Authorization: Bearer $HARBOR_INGEST_TOKEN`，幂等键 `repo+commit+runId`；body：
  ```json
  {
    "repo": "nikanikani1/paid-tools",
    "commit": "abc1234",
    "runId": "123456",
    "runUrl": "https://github.com/.../actions/runs/123456",
    "changeLog": { "type": "deploy", "title": "", "why": "", "before": "", "after": "", "impact": "", "operator": "ai:dsh" },
    "sites": [{ "slug": "stemextractor", "status": "pass", "passed": 27, "failed": 0 }],
    "deployments": [{ "worker": "paid-tools-voice", "versionId": "…", "rollbackOf": null }]
  }
  ```
  写入逻辑：`RegressionRun`（每 site 一条）+ `ChangeLog`（type 来自请求）+ `Deployment`（成功/失败）。
- **站点 slug 映射**：CI 侧用域名（`stemextractor.com`）→ Harbor `Site.slug`（`stemextractor`）显式映射表，避免猜。

---

## 7. 各仓库待补动作（按优先级）

### P0（本周，不做就继续“裸奔部署”）

| # | 动作 | 仓库 | 验收 |
|---|---|---|---|
| 1 | 落地 `pages-static.yml`（先只 verify，不改 Pages Git 部署） | sites-static | PR 触发 verify 绿；4 站 build+QA+local smoke 通过 |
| 2 | 用 `workers.yml` 替换/扩展 `ci.yml`（补 db:generate + cf:build + dry-run） | paid-tools | dry-run 产出 worker.js；CI 20→40 分钟内 |
| 3 | 修 `deploy-cloudflare.yml`：`working-directory` 全部去掉/改根目录；补 lint/typecheck；触发分支改 `main` | contract-site | workflow 不再路径必失败；PR 有 verify |
| 4 | 建 `movers` 的 pages workflow（pages-static 变体：`web/` + next export + out） | movers | push master verify 绿 |
| 5 | 三仓安装 PR 模板 + 开分支保护（required: verify） | 全部 | 直接 push 主分支被拒 |
| 6 | 部署注入 `GIT_COMMIT`（paid-tools + contract-site 的 `/api/version` 读取） | paid-tools / contract-site | 线上 `/api/version.commit` = 部署 commit |
| 7 | 部署后回归 + 回滚点记录进 job（模板已含） | 全部 | 每次部署 artifact 里有 rollback-point 与 regression JSON |

### P1（两周内）

| # | 动作 | 说明 |
|---|---|---|
| 8 | `pack-dist.mjs` 去硬编码：读 `process.env.SITES_ROOT` 或 `process.cwd()` | 否则 CI 只能绕过脚本 |
| 9 | 确认 Pages 项目名与输出目录口径（encodekit/xmlformatter/hk-yuezi/fitout-hk/moverscope） | 以 CF 控制台为准；改名或改模板 matrix |
| 10 | Harbor 加 `POST /api/ci/regression` + token；CI 打开入库 | 打通 ChangeLog/RegressionRun |
| 11 | `Deployment` 自动写入（Phase 2） | 与回归同一端点 |
| 12 | movers 数据新鲜度任务（FMCSA 周更）接 GitHub Actions cron 或 Windows 计划任务 | 对齐 `docs/DATA-FRESHNESS-SEO.md` |
| 13 | contract-site 补最小单测（现只有 `test-*.cjs` 手工脚本） | 至少 `/api/version`、报告解析 |
| 14 | 清理 Render 残留服务 + `contract-site` 仓库改名/补 README 说明 | 治理缺口（GOVERNANCE §4） |

### P2（一个月内）

| # | 动作 | 说明 |
|---|---|---|
| 15 | 回滚演练（每类站各一次，记录耗时） | 见第 8 节 |
| 16 | 域名到期/auto-renew 提醒 | 与流水线解耦，但事故等级最高 |
| 17 | 归档 `priceread` / `pricing-watch-app` / `render-keepalive` | 减少根目录噪声 |
| 18 | 各仓库 `CODEOWNERS` + PR 审阅轮值 | 高风险（支付/密钥/DNS）双人确认 |

---

## 8. 回滚手册

### 8.1 决策树

| 症状 | 先判断 | 动作 |
|---|---|---|
| 全站 5xx / 白屏，刚部署 | 新版本问题 | **立即回滚**（8.3/8.4），再查日志 |
| 单个 API 5xx，页面正常 | 上游（Replicate/R2/Waffo/Neon）或 secrets | 不回滚；查 `/api/health`、CF 面板、上游状态；secrets 配错 → 修正后重部署 |
| 支付/checkout 异常 | 先看 secrets / 产品 ID 是否被改动 | 修 secret 重部署；不要在坏版本上改代码 |
| 只有 SEO 文件异常（sitemap 404/含 localhost） | 构建产物缺文件 | 回滚或重新构建；回归脚本会红 |
| 只有某站坏、其他正常 | 共用代码改动 | 回滚该站部署；其余站跑跨站回归 |
| 证书/DNS 错误（1016/522） | NS / Custom Domain / route | 修 DNS/route，无需回滚代码 |
| DB 报错（新代码依赖新列） | 迁移未执行/不兼容 | 执行向前兼容迁移；**不要回滚 DB** |

### 8.2 Pages（sites-static / movers）

1. Cloudflare Dashboard → Pages → 项目 → Deployments → 找到上一个正常部署 → **Rollback**（静态资源与 `_headers`/`_redirects` 一起回退）。
2. CLI 查历史：`npx wrangler pages deployment list --project-name=<project>`。
3. 兜底：`git checkout <old-commit>` 重新构建并部署（模板 deploy job 用 dispatch 可指定分支）。
4. 回滚后必跑：`curl -I` 首页/深页/sitemap/robots + `www` 301。

### 8.3 Workers（paid-tools，4 个 Worker 独立）

```bash
cd apps/voice   # 或 headshot / photo-studio（注意 -c wrangler.haircolor.jsonc）
npx wrangler deployments list          # 找上一个正常 version-id / deployment
npx wrangler rollback                  # 回上一版（或 wrangler rollback <version-id>）
node tools/smoke-paid-tools.mjs --no-proxy   # 回滚后必须 27/27 PASS
```

注意：Cloudflare version 含 **该版本的 secrets 快照**；secrets 配错导致的故障，正确修法是 `wrangler secret put` 后重新部署，不是 rollback。

### 8.4 Worker route（contract-site / TidyContracts）

```bash
npx wrangler deployments list
npx wrangler versions list
npx wrangler rollback [version-id]
```
- route 已接管 `tidycontracts.com/*` 与 `www`；回滚后确认 route 仍指向新脚本（历史坑：Workers Builds 的脚本名 = 项目名，不跟 `wrangler.jsonc` 的 `name`）。
- Render 若仍在线，**不要**在回滚时切回 Render（环境变量/数据库连接不一致，会把事故放大）；Render 只作为“已冻结的历史”。

### 8.5 DNS / 域名层

- Custom Domain / route 切换是秒级：把 domain 指回旧 Worker 即可。
- 改 NS/记录前把 TTL 降到 60s 并保留旧记录；回滚窗口 1 分钟。
- 域名 auto-renew 未开是独立风险（GOVERNANCE §4），到期前 60 天提醒。

### 8.6 数据库（Neon / Prisma）

- 只做**向前兼容**变更：加列/加表，不删不改类型；回滚代码不依赖回滚 DB。
- 真需回退数据：先 Neon 分支/快照备份，再执行，人工确认；流水线不自动做。

### 8.7 回滚后收尾

- 写 `ChangeLog`（type=`incident`，why=故障原因，before=坏版本，after=回滚版本，severity=`hotfix`）。
- 写 `Deployment`（status=`rolled_back`，`rollbackOf`=被回滚的 deployment）。
- 飞书发一条：回滚版本号 + 验证结果 + 观察窗口负责人。

---

## 9. 「一项目一 git」取舍（只讨论，不拆）

### 9.1 现状判断

- 10 站 / 4 仓库，**不是 1:1**，但每个仓有明确边界：`paid-tools`=付费工具（Workers + 支付 + R2）、`sites-static`=SEO 静态工具/落地页（Pages）、`movers`=数据驱动垂直站（Pages 静态导出 + Python 数据管道）、`contract-site`=独立产品（Neon + Prisma + 报告）。
- 当前仓库数量（4）远小于维护阈值；拆分的收益（独立回滚/权限隔离）此时 < 成本（4→7 套 CI、依赖升级、secrets、PR 模板、跨仓同步）。

### 9.2 建议

| 资产 | 建议 | 理由 |
|---|---|---|
| `sites-static` 内 4 站 | **不拆**（保持一仓多站） | 共享 `_headers`/`_redirects`/QA 脚本/打包逻辑；每站已有独立 Pages 项目，可独立部署/回滚；用 path filter 只跑受影响站即可 |
| `movers` | **保持独立** | 数据管道（Python/FMCSA/Neon）与静态仓无共享；合并会把 30+ 数据脚本塞进静态仓 |
| `paid-tools` | **保持独立** | workspaces 已内聚 4 个 Worker；拆成 4 仓会复制 core 包与 Prisma schema，维护成本 > 收益 |
| `contract-site` | **保持独立** | 独立产品 + 独立 DB/Prisma + 独立 secrets；与付费工具站无共享代码 |
| `sites-static` + `movers` | **不合并** | 同是 Pages 但构建链不同（Python 生成 vs Next export）；合并后 path filter 与产物目录更复杂 |
| `paid-tools` + `contract-site` | **不合并** | 一个 workspaces/Workers/支付，一个 Neon/Prisma/报告；合并会把两类 secrets 与发布节奏绑死 |

### 9.3 成本对照（拆 vs 合）

| 方案 | 一次性成本 | 长期成本 | 收益 |
|---|---|---|---|
| 拆到一站一仓（10 仓） | 10× CI workflow、10× secrets 配置、仓库初始化/迁移 ~2–3 天 | 每次依赖升级/模板更新 ×10；跨仓改动需多 PR | 单站权限/回滚完全隔离 |
| 保持 4 仓（推荐） | 0 | 4× 模板维护；共用代码改动需全量回归（已有脚本） | 复用高、改动集中、回滚粒度已够（Pages 按项目 / Worker 按版本） |
| 合并成 1 仓（monorepo） | 迁移 + 历史合并 ~3–5 天；Pages 项目 root 配置需重配 | CI 复杂（路径过滤、矩阵、缓存）；任何站故障都可能触发全量构建 | 一次 CI 覆盖全部、原子跨站改动 |

### 9.4 何时重审

- 站数 > 15，或单仓 CI 时间 > 20 分钟成为瓶颈；
- 团队 > 3 人且出现发布节奏冲突；
- 某站需要独立权限（客户/合规/独立 owner）；
- 某站技术栈分叉到无法共用构建链（如从 Pages 迁到别家）。

> 现在**不真拆**：只做三件低成本事——`Codebase` 表登记完整（已有）、path filter 只跑受影响站、每站独立部署项目（Pages 已有 / Worker 已独立）。

---

## 10. 落地路线（建议顺序）

| 阶段 | 动作 | 验收 |
|---|---|---|
| 第 0 步（半天） | 把 3 个 yml + PR 模板复制进 4 个仓库（先只跑 verify） | 每个仓库一次 PR 能看到 verify 绿 |
| 第 1 步（1 天） | 开分支保护 + production environment 审批；修 contract-site workflow 路径；paid-tools 注入 GIT_COMMIT | 直接 push 主分支被拒；`/api/version.commit` 非 dev |
| 第 2 步（1–2 天） | 打开 dispatch 部署 + 冒烟 + 回归 + 回滚点 artifact；每类站各演练一次回滚 | 回滚演练记录耗时 ≤ 10 分钟；回归 artifact 可下载 |
| 第 3 步（V1） | Harbor 加 `POST /api/ci/regression`，CI 自动写 `ChangeLog`/`RegressionRun`/`Deployment` | Harbor 页面能看到每次部署与回归 |

---

## 附录 A：本地等价命令（改完先自测，别等 CI）

```bash
# paid-tools（Node 22；Windows 本地 Node20 只能 next build/typecheck，不能 wrangler）
cd D:/ai-workspace/paid-tools
npm ci && npm run db:generate && npm run typecheck && npm run build
npm run cf:build:voice   # 需 Linux/WSL/Docker 或 Node≥22
node tools/smoke-paid-tools.mjs

# sites-static（每个站）
cd D:/ai-workspace/sites/<site>
PYTHONIOENCODING=utf-8 python3 _build/build.py
node ../qa-check.mjs --site .          # encode/xml
python3 _build/qa.py                    # hk-yuezi / hk-renovation
node ../pack-dist.mjs                   # encode/xml（注意硬编码路径）

# movers
cd D:/ai-workspace/movers/web && npx next build --webpack

# contract-site
cd D:/ai-workspace/contract-site
npm ci && npx prisma generate && npm run lint && npx tsc --noEmit && npm run build && npm run cf:build

# harbor
cd D:/ai-workspace/harbor && npm run check:dry
```

## 附录 B：secrets / vars 清单（占位，值只放 GitHub Environment / CF Secret）

| 仓库 | secrets | vars |
|---|---|---|
| paid-tools | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `FEISHU_WEBHOOK`, `HARBOR_INGEST_TOKEN` | `HARBOR_INGEST_URL` |
| sites-static | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `FEISHU_WEBHOOK`, `HARBOR_INGEST_TOKEN` | `HARBOR_INGEST_URL` |
| movers | 同 sites-static | `HARBOR_INGEST_URL` |
| contract-site | `NEON_DATABASE_URL`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `FEISHU_WEBHOOK`, `HARBOR_INGEST_TOKEN` | `NEXT_PUBLIC_SITE_URL`, `HARBOR_INGEST_URL` |

> 生产业务 secrets（`REPLICATE_API_TOKEN`、`WAFFO_*`、`R2_*`、`RESEND_API_KEY`、`SESSION_SECRET` 等）只放 Cloudflare Secret / 本地 `.env.local`，**永不进 CI、不进仓库**。

## 附录 C：事实来源

- `harbor/docs/GOVERNANCE.md`（仓库/域名/托管/缺口，2026-11-29）
- `paid-tools/.github/workflows/ci.yml` + `monitor.yml`、`paid-tools/docs/DEPLOY-ROLLBACK.md`、`docs/CLOUDFLARE-DEPLOY.md`
- `sites/pack-dist.mjs`、`sites/*/README.md`、`sites/*/_build/build.py`、`sites/qa-check.mjs`、`sites/_ops/monitor/README.md`
- `movers/web/DEPLOY.md`、`movers/web/next.config.ts`、`movers/README.md`、`movers/docs/DATA-FRESHNESS-SEO.md`
- `contract-site/.github/workflows/deploy-cloudflare.yml`（含路径 bug）、`wrangler.jsonc`、`docs/cloudflare-migration.md`、`open-next.config.ts`、`package.json`
- `harbor/prisma/schema.prisma`（`ChangeLog` / `RegressionRun` / `Deployment`）、`harbor/worker/check.mjs`、`notify.mjs`

## 附录 D：无法本地确认、需控制台核对的项

1. Pages 项目实际名称与构建配置（root dir / build command / output dir）：`encodekit`、`xmlformatter`、`hk-yuezi`、`fitout-hk`、`moverscope`。
2. GitHub 分支保护/required checks 现状（本地只能看到仓库内容，读不到 settings）。
3. Render 服务是否已停用/计费（`contract-site` 历史部署）。
4. Workers Builds 的项目配置（branch control、build/deploy command）。
5. 各域名 auto-renew 状态（GOVERNANCE 记录为 false，用户暂缓）。
