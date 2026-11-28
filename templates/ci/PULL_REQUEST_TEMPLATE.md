# PR 变更门禁模板（Harbor Pipeline v0.1）

> 用法：复制到各仓库 `.github/PULL_REQUEST_TEMPLATE.md`。标题、章节名保持稳定，Harbor 后续可机器解析。
> 标题格式：`<type>(<repo>/<site>): <一句话>`
> 例：`fix(paid-tools/voice): /api/health 在 R2 未配置时返回 200`
> 类型：`feat` / `fix` / `refactor` / `perf` / `docs` / `build` / `ci` / `chore` / `hotfix`

## 0. 一句话结论

<!-- 改了什么、线上会有什么可观察变化。必填。 -->

## 1. 代码 diff（改了什么）

| 文件 / 模块 | 行为变化 | 风险级别（低/中/高） |
| --- | --- | --- |
|  |  |  |

- diff 范围（commit / 文件数 / 是否含生成物）：  
- 未包含在 diff 中的手工动作（控制台点击、DNS、secrets、数据库）：  

## 2. 为什么改（why）

<!-- 触发原因：bug / 数据 / SEO / 合规 / 用户反馈。贴证据链接。 -->

## 3. 改之前 / 改之后（before / after）

- **before**：  
- **after**：  
- 可验证的差异（curl 输出 / 截图 / 数字）：  

## 4. 受影响站点与部署面

| 仓库 | 站点 | 域名 | 部署方式 | 是否需重新部署 |
| --- | --- | --- | --- | --- |
|  |  |  | Pages / Workers / Worker route | 是 / 否 |

- 共用代码资产提示：`paid-tools/apps/photo-studio` 一份代码出 HueMirror + YardCanvas，改动默认视为 **两站都受影响**。
- 未受影响站点（抽检依据）：  

## 5. 回归范围（勾选 + 写明范围）

- [ ] 静态站：`build` + 链接/资源检查 + 本地关键页冒烟 → 部署后回归（站点：______）
- [ ] Workers 站：`typecheck` + `build` + `wrangler deploy --dry-run` → `/api/version` + `/api/health` 冒烟 → `tools/smoke-paid-tools.mjs` 全 PASS
- [ ] Next 站：`lint` + `tsc --noEmit` + `build` + `opennext build` → 关键路由冒烟
- [ ] 跨站回归：对未改动站点抽检首页/核心页（列出 URL）：______
- [ ] 回归豁免及理由（没有豁免就不要勾）：______

## 6. 回滚方式（必须可执行）

- 回滚层级（单选/多选）：代码 revert / Pages 部署回滚 / Worker 版本回滚 / DNS 回滚 / 数据库（只允许向前兼容，不回滚）
- 回滚命令或控制台路径：
  - Workers：`wrangler deployments list` → `wrangler rollback <version-id>`；回滚前版本号：______
  - Pages：Dashboard → Deployments → 目标版本 → Rollback；或重新部署上一个 commit：______
  - Worker route（contract-site）：`wrangler versions list` / `wrangler rollback`；旧版本号：______
- 回滚后验证命令：______
- 回滚耗时估计与决策人：______

## 7. 证据（缺一项不允许合入）

- [ ] CI run URL：  
- [ ] Harbor `ChangeLog` 条目 id：  
- [ ] Harbor `RegressionRun` id / artifact：  
- [ ] 部署后冒烟输出（粘贴摘要）：  
- [ ] `Deployment` 记录（commit / 站点 / 结果 / 回滚目标）：  

## 8. Harbor 登记（机器可读，粘在 PR 描述里）

```json
{
  "changeLog": {
    "type": "deploy|content|tech_stack|secret|config|fix|incident",
    "title": "",
    "why": "",
    "before": "",
    "after": "",
    "impact": "受影响站点/页面/API",
    "evidenceUrl": "PR/CI/部署 URL",
    "operator": "ai:dsh | human:<name>",
    "severity": "normal | major | hotfix"
  },
  "sites": ["paid-tools/voice"],
  "regressionScope": ["version-health", "smoke-27", "pricing-truth"],
  "rollback": { "method": "worker-version | pages-deployment | revert-commit", "target": "" }
}
```

## 9. AI 执行完成定义（DoD，全部勾选才算“做完”）

- [ ] diff 只包含本次改动相关文件，没有顺手格式化/无关重排
- [ ] 本地等价命令全绿（`npm ci && typecheck && build` / `python3 _build/build.py` 等）
- [ ] CI 绿；红则贴失败原因与豁免理由（默认不允许豁免）
- [ ] 已写 Harbor ChangeLog（why / before / after / impact 四项齐全）
- [ ] 已登记受影响站点 + 回归范围 + 回滚方式
- [ ] 已实际执行部署后冒烟（不是“应该没问题”）
- [ ] 飞书通知已发送（部署/回归结果一条消息）
- [ ] 未提交 `.env*`、密钥、webhook、私钥；未在 CI 里写入生产密钥
- [ ] 未部署未验证的版本到生产；生产分支只接受可回滚的变更

## 10. Commit 约定

```
<type>(<repo>/<site>): <50 字内摘要>

why: ...
before: ...
after: ...

Sites-Impact: paid-tools/voice, paid-tools/headshot
Regression: smoke-27, version-health
Rollback: worker-version <name>
ChangeLog: <harbor-change-log-id 或 PR 链接>
```

- 一个 commit = 一个可回滚单元；跨仓库改动拆成多个 PR，用同一 ChangeLog 关联。
- 禁止 `update`、`fix bug`、`wip` 这类无法回滚定位的标题；`hotfix` 必须附事故一句话与回滚点。
- 合并策略：squash merge，PR 标题即 commit 标题。
- 禁止直接 push 主分支：`master`（sites-static / movers）、`main`（paid-tools / contract-site）都必须走 PR + CI。

## 11. 审阅

- [ ] 审阅人已看 diff，而不是只看 CI 绿
- [ ] 高风险项（支付 / 密钥 / DNS / 数据库 / 共用代码）有第二人确认
- [ ] 合并后 24h 观察窗口负责人：______
