# CI-ROLLOUT — 三仓 verify-only CI 落地记录（2026-11-29）

> 范围：`paid-tools`、`movers`、`contract-site`（**不含 `sites-static`**，由 Lead 单独处理）
> 原则：本轮只做 **verify-only** —— 只验证「装得上、类型过、构建过」，**不部署、不写 secrets、不调用 Cloudflare/Render**。
> 关联：`harbor/docs/PIPELINE.md`（完整流水线设计）、`harbor/templates/ci/*.yml`（后续 deploy/smoke/regression 模板）。

---

## 1. 本轮改动总表

| 仓库 | GitHub | 分支 | commit | 文件 | 动作 |
|---|---|---|---|---|---|
| paid-tools | `nikanikani1/paid-tools` | `main` | `fc349e1` | `.github/workflows/ci.yml` | 修改（沿用原有 verify-only ci.yml，补 prisma generate） |
| movers | `nikanikani1/movers` | `master` | `dba59d1` | `.github/workflows/verify.yml` | 新增 |
| contract-site | `nikanikani1/station-sites` | `main` | `5196901` | `.github/workflows/verify.yml`（新增）+ `deploy-cloudflare.yml`（删除） | 用一个 verify-only 工作流替换必失败且会真部署的旧工作流 |

远端已确认（`git ls-remote --heads`）：

```
paid-tools     main   fc349e199c9066cbb47d7536b6e0d5964373a463
movers         master dba59d1b97b72fa1aeee300ae57f1f2e5f7888db
contract-site  main   5196901f648f2055d36d19785c3496ba0b753644
```

共同配置：`on: push / pull_request / workflow_dispatch`、`concurrency`（同 ref 取消旧跑）、`permissions: contents: read`、`timeout-minutes: 20`、**无 secrets / 无部署命令**。

---

## 2. 每仓细节

### 2.1 paid-tools（修改）

原有 `ci.yml` 已经是 verify-only（install + typecheck + voice/headshot/photo 三次 `next build`），符合本轮要求。改动只有两处：

1. 在 `npm ci` 之后补 **`npm run db:generate`**（Prisma client）：apps 通过 `@paid/core` 引用生成物，之前的 CI 没有显式生成步骤，属于隐性依赖；`prisma generate` 只读 schema、不连库、不需要 secret。
2. verify job 名称从 `(voice, headshot)` 改为 `(voice, headshot, photo)`，如实反映它构建 3 个 app。

不做的事（保持原样）：不部署、不跑 wrangler、不加 Cloudflare token、不改部署逻辑（生产仍走 Workers Builds / 手工流程，见 `docs/DEPLOY-ROLLBACK.md`）。

**检查项（Actions UI）**：`CI / verify`，预期 8–15 分钟：
`Checkout → Setup Node 22 → Install (npm ci) → Generate Prisma client → Typecheck → Build voice → Build headshot → Build photo studio`。

### 2.2 movers（新增）

新增 `.github/workflows/verify.yml`：

- 触发：`push`（`main` + `master`）、`pull_request`、`workflow_dispatch`。**注意：本仓默认分支是 `master`**，所以两个都写；将来若改名为 `main` 无需改文件。
- 运行：`ubuntu-latest` + Node 22，工作目录 `web/`。
- 步骤：`npm ci` → `npx next build --webpack` → 断言 `web/out/index.html` 存在。
- 使用 `--webpack` 而不是默认 turbopack：与 `movers/web/DEPLOY.md` 记录的已验证构建路径一致。
- 不部署：生产 Pages 部署仍由 Cloudflare Pages Git 集成负责。

**检查项**：`verify / install + build (web)`，预期 2–4 分钟。

### 2.3 contract-site（替换）

旧 `.github/workflows/deploy-cloudflare.yml` 有两个问题：

1. `working-directory: contract-site` —— 仓库根**就是** `contract-site`，该目录在 runner 上不存在，步骤必失败；
2. 失败前只要跑通就会 `npx wrangler deploy` 到生产（`tidycontracts.com` route）。

本轮处理：**删除旧文件，新增 `.github/workflows/verify.yml`**（只验证）：

- 触发：`push`(`main`)、`pull_request`、`workflow_dispatch`；Node 22；timeout 20。
- 步骤：`npm ci` → `npx prisma generate` → `npx tsc --noEmit` → `npm run build`（`next build --webpack`）。
- 构建期环境用**非敏感占位值**（不是 secrets）：`DATABASE_URL=postgresql://verify:verify@localhost:5432/verify`、`NEXT_PUBLIC_SITE_URL=https://tidycontracts.com`；`next build` 不连接数据库。
- 明确不跑 lint：当前基线 `npm run lint` 有 **1108 个既有 error / 19190 warning**（本地实测），直接计入门禁会让 CI 永远红；先记录为 P1 待修项（见 §5）。
- Node 22 是硬要求：本机 Node 20.10 构建会因 `@tailwindcss/node` 的 ESM `require()` 失败（已实测）；Node 24 上已完成一次完整 `next build` 验证（exit 0）。

**检查项**：`verify / install + prisma + typecheck + build`，预期 3–6 分钟。

---

## 3. 预期检查项汇总（GitHub Actions）

| 仓库 | workflow | job（check 名） | 触发 | 预计耗时 |
|---|---|---|---|---|
| paid-tools | `CI` | `verify`（install + typecheck + build (voice, headshot, photo)） | push main / PR / dispatch | 8–15 min |
| movers | `verify` | `verify`（install + build (web)） | push main/master / PR / dispatch | 2–4 min |
| contract-site | `verify` | `verify`（install + prisma + typecheck + build） | push main / PR / dispatch | 3–6 min |

> 分支保护里选 required check 时，按**job 显示名**选择（paid-tools 的名为 `install + typecheck + build (voice, headshot, photo)`）。

---

## 4. 分支保护设置步骤（需要 Lead / 管理员在 GitHub UI 操作）

对三个仓库分别执行（paid-tools、contract-site → `main`；movers → `master`）：

1. 打开 `https://github.com/nikanikani1/<repo>/settings/branches`。
2. **Add branch protection rule** / **Add classic branch protection rule**，Branch name pattern 填 `main`（movers 填 `master`）。
3. 勾选：
   - **Require a pull request before merging**（solo 开发可把 Required approvals 设为 0；跨人协作设 1）。
   - **Require status checks to pass before merging** → 搜索并添加对应 check（见 §3；第一次需先有一次 workflow 运行成功，check 名才会出现在列表里）。
   - **Require branches to be up to date before merging**（可选，建议开）。
   - **Do not allow bypassing the above settings**（建议开；若担心 Actions 故障阻塞热修，可先保留 admin bypass，事故后再收紧）。
4. 同一规则里勾选 **Do not allow force pushes** 和 **Do not allow deletions**。
5. 保存。之后再直接 `git push` 到该分支会被拒绝，必须走 PR + verify 绿。
6. 对另外两个仓库重复 1–5。

> 说明：本环境无 `gh` CLI、无 GitHub token，也没有可用的浏览器登录会话，**无法自动配置分支保护**，以上必须手动点。

---

## 5. 验证情况与未做项

### 已证实的

- 3 个 workflow 均通过 YAML 解析（PyYAML），job 结构正确。
- 本地等价命令：
  - paid-tools：`npm run db:generate` 通过（Prisma Client 生成成功）。
  - contract-site：`npx tsc --noEmit` 通过；`next build --webpack` 在 **Node 24** 上完整通过（Node 20 失败，已记录在 workflow 注释里）。
  - movers：`next build --webpack` 在 Node 24 上完整通过（`out/` 静态导出）。
- 三个 commit 已实际 push，远端 head 与本地 sha 一致（见 §1），远端文件内容已抽检（paid-tools 有 `db:generate`、movers/contract-site 有 `verify.yml`、contract-site 远端已无 `deploy-cloudflare.yml`）。
- 推送后线上只读抽检（2026-11-29 02:55，验证平台自动构建副作用未伤生产）：
  - `stemextractor.com/api/version` 200（`commit=dev`，runtime v22.23.4）
  - `headshotsnap.com/api/version` 200
  - `moverscope.com/` 200
  - `tidycontracts.com/api/version` 200（`commit=unknown`，确认 contract-site 的 RENDER_* 待迁移为 GIT_COMMIT）
  - `gethuemirror.com` / `getyardcanvas.com` 的 `/api/version` 为 404 属预期（photo-studio 无该路由）

### 未做 / 待确认

| 项 | 说明 |
|---|---|
| **GitHub Actions 首跑结果未观察** | 本环境无 `gh` CLI / GitHub token，DSH 浏览器未启动，无法读取私有仓 Actions 状态。**请 Lead 打开 3 个仓库的 Actions 页面确认首跑绿**；若 contract-site 或 movers 在 Node 22 上有环境差异，按日志修正后我再推。 |
| 分支保护未设置 | 需 GitHub UI 手动操作（§4）。 |
| contract-site lint 门禁 | 基线 1108 errors，未纳入；建议单独任务修到 0 后再加 `npm run lint`。 |
| movers 数据管道校验 | Python 脚本（FMCSA 抓取）未纳入 CI；建议后续加 `python -m py_compile scripts/*.py` + 数据新鲜度检查。 |
| paid-tools dry-run / 部署后冒烟 | 本轮明确不做（verify-only）；模板见 `harbor/templates/ci/workers.yml`。 |
| sites-static | 未触碰（Lead 负责）。 |

### ⚠️ 推送的副作用（不是本轮 CI 行为，是平台既有自动部署）

- **paid-tools**：push `main` 会触发 Cloudflare **Workers Builds**（生产分支 main）自动构建/部署——本次推送的是 workflow 改动、业务代码未变，但平台仍可能跑一次部署（等于把当前 main 重新部署一遍）。这是既有机制，本轮未改其配置。
- **movers**：push `master` 会触发 Cloudflare **Pages Git 集成**自动构建/部署（同样业务代码未变）。
- **contract-site**：旧 workflow 已删除，push `main` **不会**触发任何部署；worker 生产部署仍需手工 `npm run cf:deploy`。

---

## 6. 回滚方式

- 单仓回滚：`git revert <sha>` 后 push；paid-tools 只回退 Prisma 步骤与 job 名称，movers 删除新增文件即可，contract-site 会恢复旧 workflow（不建议，旧文件本身必失败）。
- 若 CI 首跑红且需紧急止血：可先把该 workflow 的 `on.push` 临时注释（仍保留 PR 验证），修好后再恢复。
- 平台自动部署的回滚见 `harbor/docs/PIPELINE.md` §8（Pages Dashboard Rollback / `wrangler rollback`）。

---

## 7. 下一步（交给 pipeline 任务）

1. 首跑绿后：把 `verify` 设为分支保护 required check。
2. 在三仓落地 `harbor/templates/ci/` 的 deploy + smoke + regression 模板（保持在 `workflow_dispatch` + `environment: production`，先只冒烟不回写生产）。
3. Harbor 加 `POST /api/ci/regression` 端点，CI 自动写 `ChangeLog` / `RegressionRun` / `Deployment`。
4. contract-site lint 修到 0 → 纳入 CI；movers 数据管道加 Python 语法/新鲜度检查。

---

## 8. 首跑结果与分支保护（2026-11-29 03:10，Lead 补记）

### 8.1 Actions 首跑

| 仓库 | 运行 | 结果 | 备注 |
|---|---|---|---|
| sites-static | verify-static #1（commit `2435a69`） | ✅ success 14s | 构建 4 站 + 隐私守卫 + 表单端点检查 |
| paid-tools | CI #17（commit `fc349e1`） | ✅ success 1m55s | install + prisma generate + typecheck + 3×build |
| movers | verify #1（commit `dba59d1`） | ✅ success 1m19s | web install + next build |
| contract-site | verify #1（commit `5196901`） | ❌ failed 53s | `tsc --noEmit` 报 `Cannot find name 'PageProps'`：Next 16 的 PageProps/LayoutProps 由 `next build` 生成，单独 tsc 前没有 `.next/types` |
| contract-site | verify #2（commit `1f223ab`） | ✅ success 1m24s | 去掉独立 tsc（`next build` 本身做类型检查） |

**修复**：删除 contract-site 的 `Typecheck (tsc --noEmit)` 步骤，保留 `Build`；已推送 `1f223ab`，verify #2 绿。

### 8.2 分支保护：被 GitHub 计划限制挡住（未生效）

在 sites-static 打开 Settings → Branches → Add classic branch protection rule，页面明确提示：

> Your rules won't be enforced on this private repository until you move to a GitHub Team or Enterprise organization account.

结论：**当前私有仓库 + GitHub Free 下，branch protection / required status checks 不会生效**。用户已决定 **保持 Free、不升级**；CI 继续作为信号（不阻断），分支保护不启用。可选方案（备查）：
1. 升级 GitHub Team（约 $4/user/月）——最省事，规则立刻生效；
2. 仓库转 Public——免费可用，但会暴露代码与历史（含早期提交里的邮箱等），不推荐；
3. 保留 Free：用「本地 pre-push 脚本 + Harbor 部署前检查」替代强制门禁（当前 CI 仍会跑，只是不阻断 push）。

本轮没有创建“看起来有、实际不生效”的规则；等选定方案后再配。

