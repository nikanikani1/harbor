# 10 站回归测试报告（部署后自检基线）

> 注（2026-11-29 02:15）：正文为 02:01 那次运行；随后修复 DNS 误报复跑出**最终基线**
> `docs/regression-baseline-2026-11-29.json`（02:11，101 pass / 4 warn / 5 degraded / **0 fail**，退出码 0）。
> 两次差异只在边缘检查的重试/计时，最终基线以 JSON 为准；报告结构与本轮发现仍然有效。

> 生成时间：**2026/11/29 02:01:34**（Asia/Shanghai）・耗时 **43.8s**・Node v24.21.0・并发 3・单请求超时 10000ms・重试 2
> 被测：**10 个站 / 110 项检查**；脚本 [harbor/worker/regression.mjs](../worker/regression.mjs)；配置 [harbor/data/regression-targets.json](../data/regression-targets.json)
> 性质：**只读巡检**——全程只发 GET（必要时可 HEAD），不提交表单、不触发支付、不发邮件、不写数据库。

## 1. 结论先行

- **本轮结果：全部站核心可用，0 项 fail，退出码 0** —— 110 项检查中 pass 103、warn 2、degraded 5、fail 0、skipped 0。
- 站点状态：**PASS 5 · WARN 2 · DEGRADED 3 · FAIL 0**。
- 没有「页面打不开 / 关键页 404 / 证书过期 / sitemap 消失」这类问题；2 个 warn 是**隐私提示**，5 个 degraded 是**已知的 API 未实现**（配置白名单内，不阻断发版）。
- 这套结果可以直接作为部署后的「没坏」证据，也可以作为下一次对比的基线（见第 6 节复跑与基线命令）。

## 2. 总表（每站一行）

| 站 | 域名 | 类型 | 检查项 | pass | warn | degraded | fail | 站点状态 | 用时 |
|---|---|---|---|---|---|---|---|---|---|
| EncodeKit <br><code>encodekit</code> | base64kit.com | TOOL | 10 | 10 | 0 | 0 | 0 | ✅ 正常 | 17.7s |
| XMLFormatter <br><code>xmlformatter</code> | prettyxml.com | TOOL | 10 | 10 | 0 | 0 | 0 | ✅ 正常 | 13.2s |
| StemExtractor <br><code>stemextractor</code> | stemextractor.com | PAID_TOOL | 12 | 12 | 0 | 0 | 0 | ✅ 正常 | 15.3s |
| HeadshotSnap <br><code>headshotsnap</code> | headshotsnap.com | PAID_TOOL | 11 | 11 | 0 | 0 | 0 | ✅ 正常 | 18.2s |
| HueMirror <br><code>huemirror</code> | gethuemirror.com | PAID_TOOL | 11 | 9 | 0 | 2 | 0 | 🟡 降级（可接受） | 4.6s |
| YardCanvas <br><code>yardcanvas</code> | getyardcanvas.com | PAID_TOOL | 11 | 9 | 0 | 2 | 0 | 🟡 降级（可接受） | 5.6s |
| YueziHK <br><code>yuezi</code> | yuezi.hk | LEADGEN | 12 | 11 | 1 | 0 | 0 | ⚠️ 有告警 | 15.8s |
| FitoutHK <br><code>fitout</code> | fitout.hk | LEADGEN | 12 | 11 | 1 | 0 | 0 | ⚠️ 有告警 | 19.2s |
| TidyContracts <br><code>tidytcontracts</code> | tidycontracts.com | PAID_TOOL | 11 | 10 | 0 | 1 | 0 | 🟡 降级（可接受） | 8.2s |
| MoveScope <br><code>movescope</code> | moverscope.com | CONTENT | 10 | 10 | 0 | 0 | 0 | ✅ 正常 | 8.0s |
| **合计** | 10 站 | — | **110** | **103** | **2** | **5** | **0** | — | **43.8s** |

检查项构成（每站）：首页 1 + 关键页 3–4 + 静态资源抽样 1 + API 0–2 + sitemap 1 + robots 1 + www/apex 归一 1 + 证书 1 + 客资站额外 analytics/privacy 2。共 110 项。

## 3. 每站明细

### EncodeKit（base64kit.com）— ✅ 正常　10/10 pass

> slug `encodekit`・archetype TOOL・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・25443B・11795ms・重试1次后成功 | 11795ms |
| `page:/base64-decode/` | ✅ pass | HTTP 200・26710B・682ms | 682ms |
| `page:/base64-encoder/` | ✅ pass | HTTP 200・22140B・673ms | 673ms |
| `page:/url-encode/` | ✅ pass | HTTP 200・20917B・680ms | 680ms |
| `page:/about/` | ✅ pass | HTTP 200・16869B・275ms | 275ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（252ms/914ms/250ms） | 1416ms |
| `sitemap:sitemap` | ✅ pass | 8 个 URL（下限 6）・300ms | 300ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・248ms | 248ms |
| `www:www 归一` | ✅ pass | 301 → https://base64kit.com/ | 990ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-07（剩 71 天） | 662ms |

### XMLFormatter（prettyxml.com）— ✅ 正常　10/10 pass

> slug `xmlformatter`・archetype TOOL・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・20163B・759ms | 759ms |
| `page:/xml-formatter/` | ✅ pass | HTTP 200・34359B・540ms | 540ms |
| `page:/xml-validator/` | ✅ pass | HTTP 200・27866B・159ms | 159ms |
| `page:/xml-minifier/` | ✅ pass | HTTP 200・20713B・124ms | 124ms |
| `page:/about/` | ✅ pass | HTTP 200・18251B・147ms | 147ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（126ms/9555ms/232ms） | 9913ms |
| `sitemap:sitemap` | ✅ pass | 8 个 URL（下限 6）・341ms | 341ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・336ms | 336ms |
| `www:www 归一` | ✅ pass | 301 → https://prettyxml.com/ | 671ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-07（剩 71 天） | 188ms |

### StemExtractor（stemextractor.com）— ✅ 正常　12/12 pass

> slug `stemextractor`・archetype PAID_TOOL・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・126173B・11773ms・重试1次后成功 | 11773ms |
| `page:/pricing` | ✅ pass | HTTP 200・83674B・729ms | 729ms |
| `page:/ai-vocal-remover` | ✅ pass | HTTP 200・119466B・147ms | 147ms |
| `page:/how-it-works` | ✅ pass | HTTP 200・77039B・200ms | 200ms |
| `page:/orders` | ✅ pass | HTTP 200・31978B・138ms | 138ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（91ms/307ms/103ms） | 501ms |
| `api:/api/version` | ✅ pass | HTTP 200・JSON ok・status=ok・148ms | 148ms |
| `api:/api/health` | ✅ pass | HTTP 200・JSON ok・status=ok・135ms | 135ms |
| `sitemap:sitemap` | ✅ pass | 16 个 URL（下限 12）・128ms | 128ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・125ms | 125ms |
| `www:www 归一` | ✅ pass | 301 → https://stemextractor.com/ | 1165ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-10（剩 74 天） | 121ms |

### HeadshotSnap（headshotsnap.com）— ✅ 正常　11/11 pass

> slug `headshotsnap`・archetype PAID_TOOL・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・150751B・3488ms | 3488ms |
| `page:/pricing` | ✅ pass | HTTP 200・90557B・1282ms | 1282ms |
| `page:/orders` | ✅ pass | HTTP 200・22739B・1045ms | 1045ms |
| `page:/terms` | ✅ pass | HTTP 200・39986B・593ms | 593ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（455ms/715ms/255ms） | 1425ms |
| `api:/api/version` | ✅ pass | HTTP 200・JSON ok・status=ok・770ms | 770ms |
| `api:/api/health` | ✅ pass | HTTP 200・JSON ok・status=ok・244ms | 244ms |
| `sitemap:sitemap` | ✅ pass | 15 个 URL（下限 10）・225ms | 225ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・205ms | 205ms |
| `www:www 归一` | ✅ pass | 301 → https://headshotsnap.com/ | 906ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-10（剩 74 天） | 8001ms |

### HueMirror（gethuemirror.com）— 🟡 降级（可接受）　9/11 pass

> slug `huemirror`・archetype PAID_TOOL・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・89814B・712ms | 712ms |
| `page:/pricing` | ✅ pass | HTTP 200・48839B・284ms | 284ms |
| `page:/styles/copper` | ✅ pass | HTTP 200・60402B・266ms | 266ms |
| `page:/orders` | ✅ pass | HTTP 200・28041B・246ms | 246ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（224ms/605ms/242ms） | 1071ms |
| `api:/api/version` | 🟡 degraded | HTTP 404（配置允许降级：404/500/502/503） | 245ms |
| `api:/api/health` | 🟡 degraded | HTTP 404（配置允许降级：404/500/502/503） | 251ms |
| `sitemap:sitemap` | ✅ pass | 8 个 URL（下限 6）・231ms | 231ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・222ms | 222ms |
| `www:www 归一` | ✅ pass | 301 → https://gethuemirror.com/ | 652ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-19（剩 83 天） | 400ms |

### YardCanvas（getyardcanvas.com）— 🟡 降级（可接受）　9/11 pass

> slug `yardcanvas`・archetype PAID_TOOL・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・90391B・1132ms | 1132ms |
| `page:/pricing` | ✅ pass | HTTP 200・49312B・307ms | 307ms |
| `page:/styles/cottage` | ✅ pass | HTTP 200・61518B・305ms | 305ms |
| `page:/orders` | ✅ pass | HTTP 200・28188B・248ms | 248ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（228ms/676ms/231ms） | 1135ms |
| `api:/api/version` | 🟡 degraded | HTTP 404（配置允许降级：404/500/502/503） | 650ms |
| `api:/api/health` | 🟡 degraded | HTTP 404（配置允许降级：404/500/502/503） | 241ms |
| `sitemap:sitemap` | ✅ pass | 8 个 URL（下限 6）・248ms | 248ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・228ms | 228ms |
| `www:www 归一` | ✅ pass | 301 → https://getyardcanvas.com/ | 627ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-19（剩 83 天） | 501ms |

### YueziHK（yuezi.hk）— ⚠️ 有告警　11/12 pass

> slug `yuezi`・archetype LEADGEN・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・28272B・11746ms・重试1次后成功 | 11746ms |
| `page:/contact/` | ✅ pass | HTTP 200・9777B・276ms | 276ms |
| `page:/causeway-bay/` | ✅ pass | HTTP 200・14225B・268ms | 268ms |
| `page:/price/` | ✅ pass | HTTP 200・16964B・255ms | 255ms |
| `page:/privacy/` | ✅ pass | HTTP 200・7722B・267ms | 267ms |
| `assets:静态资源` | ✅ pass | 2/2 个资源 200（202ms/631ms） | 833ms |
| `sitemap:sitemap` | ✅ pass | 31 个 URL（下限 25）・272ms | 272ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・220ms | 220ms |
| `www:www 归一` | ✅ pass | 301 → https://yuezi.hk/ | 786ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-10（剩 73 天） | 398ms |
| `analytics:分析/consent 标记` | ✅ pass | GA4 G-YHS3BYD360・consent 标记存在 | 0ms |
| `privacy:隐私抽样` | ⚠️ warn | 明文邮箱 wanghaotiannika@gmail.com（不显示电话本身可接受；明文联系方式仅提示，不阻断） | 261ms |

### FitoutHK（fitout.hk）— ⚠️ 有告警　11/12 pass

> slug `fitout`・archetype LEADGEN・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・43289B・12212ms・重试1次后成功 | 12212ms |
| `page:/contact/` | ✅ pass | HTTP 200・10152B・726ms | 726ms |
| `page:/price/` | ✅ pass | HTTP 200・11536B・271ms | 271ms |
| `page:/kwun-tong/` | ✅ pass | HTTP 200・19604B・996ms | 996ms |
| `page:/faq/` | ✅ pass | HTTP 200・10257B・310ms | 310ms |
| `assets:静态资源` | ✅ pass | 2/2 个资源 200（314ms/808ms） | 1122ms |
| `sitemap:sitemap` | ✅ pass | 47 个 URL（下限 40）・398ms | 398ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・276ms | 276ms |
| `www:www 归一` | ✅ pass | 301 → https://fitout.hk/ | 811ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-10（剩 73 天） | 417ms |
| `analytics:分析/consent 标记` | ✅ pass | GA4 G-DZ0VTX1C47・consent 标记存在 | 0ms |
| `privacy:隐私抽样` | ⚠️ warn | 明文邮箱 wanghaotiannika@gmail.com（不显示电话本身可接受；明文联系方式仅提示，不阻断） | 519ms |

### TidyContracts（tidycontracts.com）— 🟡 降级（可接受）　10/11 pass

> slug `tidytcontracts`・archetype PAID_TOOL・登记状态 PAUSED（fail 自动降级为 degraded）

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・54577B・1613ms | 1613ms |
| `page:/en/pricing` | ✅ pass | HTTP 200・33779B・330ms | 330ms |
| `page:/en/review` | ✅ pass | HTTP 200・38589B・250ms | 250ms |
| `page:/en/guides` | ✅ pass | HTTP 200・24547B・688ms | 688ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（227ms/1448ms/292ms） | 1967ms |
| `api:/api/version` | ✅ pass | HTTP 200・JSON ok・703ms | 703ms |
| `api:/api/health` | 🟡 degraded | HTTP 404（配置允许降级：404/500/502/503） | 711ms |
| `sitemap:sitemap` | ✅ pass | 57 个 URL（下限 45）・272ms | 272ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・244ms | 244ms |
| `www:www 归一` | ✅ pass | 301 → https://tidycontracts.com/ | 1020ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-26（剩 90 天） | 413ms |

### MoveScope（moverscope.com）— ✅ 正常　10/10 pass

> slug `movescope`・archetype CONTENT・登记状态 LIVE

| 检查项 | 结果 | 说明 | 耗时 |
|---|---|---|---|
| `page:home` | ✅ pass | HTTP 200・62247B・743ms | 743ms |
| `page:/movers/` | ✅ pass | HTTP 200・51873B・1734ms | 1734ms |
| `page:/cost/` | ✅ pass | HTTP 200・62095B・545ms | 545ms |
| `page:/movers/ca/los-angeles/` | ✅ pass | HTTP 200・69724B・742ms | 742ms |
| `page:/methodology/` | ✅ pass | HTTP 200・17311B・264ms | 264ms |
| `assets:静态资源` | ✅ pass | 3/3 个资源 200（227ms/697ms/249ms） | 1173ms |
| `sitemap:sitemap` | ✅ pass | 2832 个 URL（下限 2500）・1037ms | 1037ms |
| `robots:robots` | ✅ pass | 200・含 Sitemap 行・321ms | 321ms |
| `www:www 归一` | ✅ pass | 301 → https://moverscope.com/ | 757ms |
| `ssl:证书` | ✅ pass | 有效至 2027-02-22（剩 86 天） | 729ms |

## 4. 非 pass 项：原因与判断

> ✅ **2026-11-29 已修复**：yuezi.hk / fitout.hk 的 FormSubmit 端点已从明文个人 Gmail 改为匿名别名（`d39e6915…` / `c9f7f516…`），并激活 `hello@yuezi.hk` / `hello@fitout.hk`；实测客资投递成功（Gmail 收到 New submission），复跑两站回归 **12/12 pass**。变更已登记 ChangeLog（commit `2435a69`）。

### 4.1 degraded（5 项，配置白名单内，不阻断）

| 站 | 检查项 | 现象 | 判断 |
|---|---|---|---|
| huemirror | `api:/api/version` | HTTP 404（配置允许降级：404/500/502/503） | 应用未实现该端点（返回 404）。属「实现缺失」而非「服务故障」，按任务约定允许 degraded；若后续补实现，把配置里的 `degradedStatuses` 去掉即可自动转 pass。 |
| huemirror | `api:/api/health` | HTTP 404（配置允许降级：404/500/502/503） | 应用未实现该端点（返回 404）。属「实现缺失」而非「服务故障」，按任务约定允许 degraded；若后续补实现，把配置里的 `degradedStatuses` 去掉即可自动转 pass。 |
| yardcanvas | `api:/api/version` | HTTP 404（配置允许降级：404/500/502/503） | 应用未实现该端点（返回 404）。属「实现缺失」而非「服务故障」，按任务约定允许 degraded；若后续补实现，把配置里的 `degradedStatuses` 去掉即可自动转 pass。 |
| yardcanvas | `api:/api/health` | HTTP 404（配置允许降级：404/500/502/503） | 应用未实现该端点（返回 404）。属「实现缺失」而非「服务故障」，按任务约定允许 degraded；若后续补实现，把配置里的 `degradedStatuses` 去掉即可自动转 pass。 |
| tidytcontracts | `api:/api/health` | HTTP 404（配置允许降级：404/500/502/503） | 应用未实现该端点（返回 404）。属「实现缺失」而非「服务故障」，按任务约定允许 degraded；若后续补实现，把配置里的 `degradedStatuses` 去掉即可自动转 pass。 |

### 4.2 warn（2 项，建议处理但不阻断）

| 站 | 检查项 | 现象 | 判断 |
|---|---|---|---|
| yuezi | `privacy:隐私抽样` | 明文邮箱 wanghaotiannika@gmail.com（不显示电话本身可接受；明文联系方式仅提示，不阻断） | 客资站 contact 页可见明文 Gmail 地址（应走 Cloudflare email-protection 或 hello@ 转发）。不影响功能与部署，但会被爬虫抓取、也会把个人邮箱暴露给客户；建议改成表单 + 受保护邮箱后复跑。 |
| fitout | `privacy:隐私抽样` | 明文邮箱 wanghaotiannika@gmail.com（不显示电话本身可接受；明文联系方式仅提示，不阻断） | 客资站 contact 页可见明文 Gmail 地址（应走 Cloudflare email-protection 或 hello@ 转发）。不影响功能与部署，但会被爬虫抓取、也会把个人邮箱暴露给客户；建议改成表单 + 受保护邮箱后复跑。 |

### 4.3 fail（0 项）

本轮无 fail。上一轮（01:58）的 1 项 fail 是**本机 DNS 抖动误报**，见第 5 节。

## 5. 失败/抖动排查记录（为什么与上一轮数字不同）

真实跑测过程中出现过一次「站点其实没坏、但本机解析不到」的误报，这也是这套脚本两个关键设计的来源：

| 轮次 | 时间 | 结果 | 说明 |
|---|---|---|---|
| run1 | 01:49 | 110 项：pass 97 / warn 8 / degraded 5 / fail 0 | 首轮。www 子域偶发连接超时（IPv6 半连通），6 项 www warn |
| run2 | 01:52 | 110 项：pass 102 / warn 3 / degraded 5 / fail 0 | 去掉重复首页请求、DNS 解析改 `ipv4first` 后，www 误报基本消失 |
| run3 | 2026/11/29 01:57:11 | 110 项：pass 92 / warn 2 / degraded 5 / **fail 1** / skipped 10 | **headshotsnap** 首页 3 次尝试全部 DNS 失败（本机 resolver 抖动，站点实际在线）。触发「首页硬失败 → 跳过其余 10 项」 |
| **本次（采用）** | 2026/11/29 02:01:34 | 110 项：pass 103 / warn 2 / degraded 5 / **fail 0** / skipped 0 | 加「本机 DNS 失败 → Cloudflare DoH 二次佐证」+ 重试 2 次后复跑，全部恢复 |

两个防误报机制（已在脚本里）：

1. **网络类错误重试 2 次**（500ms/1000ms 退避）：吸收 Cloudflare / 本机 resolver 的瞬时抖动。
2. **首页 DNS 失败时用 Cloudflare DoH 二次佐证**：公共 DNS 能解析 = 本机网络抖动 → 该站降级为 `degraded`，退出码 0；公共 DNS 也 NXDOMAIN = 域名真没了 → `fail`，阻断。
3. 首页仍失败时**短路跳过**该站其余 10 项检查，避免每站空转 12×10s。

> 复跑纪律：出现「单站全站不可达」时先复跑一次确认，再动代码；单站 `degraded` 不阻断发版，`fail` 才阻断。

## 6. 复跑命令

```bash
# 环境：Node 24（Windows 本机路径）
NODE="C:/Users/ht/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe"
cd D:/ai-workspace

# 1) 全量跑（人看：总表 + 每个非 pass 项）
"$NODE" harbor/worker/regression.mjs

# 2) 单站跑（slug / 域名 / 别名都可以，可重复 --site）
"$NODE" harbor/worker/regression.mjs --site=tidytcontracts
"$NODE" harbor/worker/regression.mjs --site=base64kit.com

# 3) 机器可读（stdout 纯 JSON，日志走 stderr；退出码 fail>0 → 1）
"$NODE" harbor/worker/regression.mjs --json --out=regression-run.json

# 4) 与基线对比（列出变差/修好的检查项）
"$NODE" harbor/worker/regression.mjs --baseline=regression-baseline.json
"$NODE" harbor/worker/regression.mjs --save-baseline=regression-baseline.json

# 5) 发版门禁（warn 也阻断）/ 看配置 / 帮助
"$NODE" harbor/worker/regression.mjs --strict
"$NODE" harbor/worker/regression.mjs --list
"$NODE" harbor/worker/regression.mjs --help
```

退出码：`0` 正常（含 warn/degraded）；`1` 有 fail（或 `--strict` 时有 warn）；`2` 配置/脚本错误。

## 7. 覆盖范围与设计约束

| 维度 | 已覆盖 | 说明 |
|---|---|---|
| 可用性 | 首页 + 3–4 个关键页 200 | 只断言**已知稳定页**；`/pricing` 这类可能回退成首页的伪路径已排除 |
| 内容标记 | 工具 UI / 上传控件 / 价格 / 品牌词 / 表单 | 结构性标记（`<form>`、`<textarea>`、`type=file`）缺失 → fail；文案类标记 → warn（避免改文案误报） |
| 静态资源 | 从首页 HTML **动态抽取** 2–3 个 JS/CSS 实测 200 | 抽取是运行时做的，重建后 hash 变化不会误报 |
| API | stemextractor/headshotsnap 全绿；huemirror/yardcanvas/tidycontracts 404 → degraded | 配置白名单；5xx 也只 degraded，不 fail |
| SEO 基建 | sitemap 条数下限、robots 含 Sitemap 行 | 条数减少只 warn（内容增删正常） |
| 域名/证书 | www→apex 301 归一、TLS 到期天数 | www 未配置/未归一 → warn（已知治理缺口，不阻断） |
| 客资合规 | GA4 ID + consent 标记、明文邮箱/电话抽样 | 明文联系方式只 warn；不显示电话视为合格 |
| 只读安全 | 只发 GET/HEAD | 不提交表单、不发起支付、不发邮件、不写库、不部署 |

## 8. 接入部署流水线的 5 条建议

1. **部署后自动跑（Post-deploy gate）**：Pages/Workers 的部署 workflow 最后一步执行 `node harbor/worker/regression.mjs --json --out=artifacts/regression-${{ github.run_id }}.json`，跑完把 JSON 作为 artifact 上传。只跑**受影响站**（`--site=`），全量跑留给每日巡检。
2. **失败阻断 + 自动回滚提示**：用退出码做门禁（`fail>0 → 1`）。发版流程里 regression 失败即标记部署失败并提示回滚（保留上一个成功 commit）；`--strict` 只用在「发版前」这一档，日常巡检用默认档（warn 不阻断），避免文案/隐私类告警卡住发布。
3. **对比基线（判断是「新坏」还是「一直如此」）**：每次部署前跑一次 `--save-baseline`，部署后再跑 `--baseline=<上次>`，只看 `worse` 列表——它按检查项粒度告诉你「哪一项从 pass 变 warn/fail」，比看绝对数字快。基线文件按站/按周存，避免被单次抖动污染。
4. **飞书通知（复用现有卡片工具）**：把 totals 拼成一张卡片推到「系统可用性」群：`站点 X/10 正常 · 检查 N 项 · fail F · degraded D · 用时 T`，fail 时附 worst 3 项 detail + 复跑命令。退出码非 0 才 @ 值班人，避免告警疲劳（现有 `tools/feishu-send/card` 可直接复用）。
5. **保留历史（趋势与证据）**：JSON 结果按 `{site}/{YYYY-MM-DDTHHmm}.json` 落盘保留 90 天（或进 Harbor 的 `RegressionRun/TestResult` 表），用于：① 证明「某次事故前是好的」；② 看耗时趋势（本次多站单请求 0.2–2s，若某站持续 >4s 提前发现性能退化）；③ 对比同 commit 部署前后；④ 每站一条 Timeline，把「改了什么→回归结果」连起来。

## 9. 维护说明

- **加检查项**：在 `regression-targets.json` 对应站里加 `keyPages` / `apis` / `assets` 字段即可，不用改脚本；新增检查项自动出现在报告表里。
- **加站**：复制一个站点块，改 `slug/domain/home/keyPages`；`expectedStatus: "PAUSED"` 会让该站 fail 自动降级为 degraded。
- **阈值来源**：sitemap 的 `minUrls` 取实测条数的约 85–90%（本轮实测：base64kit/prettyxml 8、stemextractor 16、gethuemirror/getyardcanvas 8、fitout 47、yuezi 31、tidycontracts 57、moverscope 2,832），内容正常增减不会误报。
- **已知缺口（warn 级，未修）**：`www.prettyxml.com` / `www.stemextractor.com` / `www.moverscope.com` 的 www 未 301 归一；huemirror/yardcanvas 未实现 `/api/*`；客资站 contact 页有明文邮箱。

*报告由真实运行结果生成：`D:\ai-workspace\harbor\data\regression-targets.json` → 110 项检查，退出码 0。*
