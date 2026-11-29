import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ARCHETYPE_LABEL, Dot, fmtDate, timeAgo } from "@/lib/ui";

export const dynamic = "force-dynamic";

const CHECK_ORDER = ["home", "robots", "sitemap", "www_redirect", "ssl", "dns"] as const;

const BLIPS = [
  [30, 30], [48, 22], [66, 30], [74, 46], [66, 62],
  [48, 70], [30, 62], [22, 46], [38, 38], [60, 38],
];

export default async function DashboardPage() {
  const [sites, healthTask, openAlerts, openAlertCount, tasks, changes, channels, rules, metrics, regression] = await Promise.all([
    prisma.site.findMany({
      include: { properties: true, domains: true, codebase: true, profile: true },
      orderBy: { slug: "asc" },
    }),
    prisma.task.findUnique({ where: { key: "site_health" } }),
    prisma.alert.findMany({
      where: { status: "OPEN" },
      include: { site: true },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    prisma.alert.count({ where: { status: "OPEN" } }),
    prisma.task.findMany({ where: { enabled: true }, orderBy: { nextRunAt: "asc" }, take: 7 }),
    prisma.changeLog.findMany({ include: { site: true }, orderBy: { occurredAt: "desc" }, take: 8 }),
    prisma.monitorChannel.findMany({ orderBy: { key: "asc" } }),
    prisma.monitorRule.findMany(),
    prisma.siteMetricDaily.findMany({ orderBy: { date: "desc" }, take: 40 }),
    prisma.regressionRun.findFirst({ orderBy: { startedAt: "desc" } }),
  ]);

  const latestRun = healthTask
    ? await prisma.taskRun.findFirst({ where: { taskId: healthTask.id }, orderBy: { startedAt: "desc" } })
    : null;
  const checks = latestRun
    ? await prisma.healthCheck.findMany({ where: { taskRunId: latestRun.id }, orderBy: { target: "asc" } })
    : [];

  const bySite = new Map<string, Map<string, boolean>>();
  for (const c of checks) {
    if (!bySite.has(c.siteId)) bySite.set(c.siteId, new Map());
    bySite.get(c.siteId)!.set(c.target, c.ok);
  }

  const metricBySite = new Map<string, (typeof metrics)[number]>();
  for (const m of metrics) if (!metricBySite.has(m.siteId)) metricBySite.set(m.siteId, m);
  const maxImpressions = Math.max(1, ...metrics.map((m) => m.impressions ?? 0));
  const gscImpressions = [...metricBySite.values()].reduce((n, m) => n + (m.impressions ?? 0), 0);
  const gscClicks = [...metricBySite.values()].reduce((n, m) => n + (m.clicks ?? 0), 0);

  const rows = sites.map((site) => {
    const flags = bySite.get(site.id) ?? new Map<string, boolean>();
    const total = flags.size;
    const passed = [...flags.values()].filter(Boolean).length;
    const score = total ? Math.round((passed / total) * 100) : null;
    return { site, flags, total, passed, score, metric: metricBySite.get(site.id) ?? null };
  });
  const inspected = rows.filter((r) => r.total > 0).length;
  const allGreen = rows.filter((r) => r.total > 0 && r.passed === r.total).length;
  const paused = rows.filter((r) => r.site.status === "PAUSED").length;
  const activeSites = sites.length - paused;
  const thisWeek = changes.filter((c) => c.occurredAt.getTime() > Date.now() - 7 * 86400000).length;
  const rulesByChannel = new Map<string, number>();
  for (const r of rules) rulesByChannel.set(r.channelId, (rulesByChannel.get(r.channelId) ?? 0) + 1);
  const channelsOn = channels.filter((c) => c.enabled).length;
  const sparkValues = [...metricBySite.values()]
    .map((m) => m.impressions ?? 0)
    .sort((a, b) => a - b)
    .slice(-8);

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">Harbor Control · 站点舰队 · {fmtDate(new Date(), true)}</div>
          <h1>今天，船队在哪？</h1>
          <div className="page-sub">
            {activeSites} 个站点在航，{allGreen}/{inspected} 全绿；GSC 近 7 天 {gscImpressions.toLocaleString()} 次曝光、
            {gscClicks} 次点击。这里只回答三个问题：有没有坏、有没有变化、下一步该做什么。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/changes">变更台账</Link>
          <Link className="btn primary" href="/sites">全部站点</Link>
        </div>
      </div>

      <div className="deck">
        <section className="panel hero reveal d2">
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <span className="dot" />
              LIVE · 巡检 {latestRun ? timeAgo(latestRun.startedAt) : "未跑"}
            </div>
            <h2 className="hero-title">
              10 个站点，<em>{allGreen} 个全绿</em>
            </h2>
            <div className="hero-sub">
              {openAlertCount > 0
                ? `${openAlertCount} 条告警待处理；先看信号面板，再决定是否动船。`
                : "没有未处理告警。GSC、变更、任务都在各自航道里。"}
            </div>
            <div className="hero-stats">
              <div className="hero-stat">
                <b className={allGreen < inspected ? "bad" : "good"}>{allGreen}<span style={{ fontSize: 14, color: "var(--faint)" }}>/{inspected}</span></b>
                <span>全绿站点</span>
              </div>
              <div className="hero-stat">
                <b className={openAlertCount ? "bad" : "good"}>{openAlertCount}</b>
                <span>未处理告警</span>
              </div>
              <div className="hero-stat">
                <b>{regression?.status === "fail" ? "✕" : regression ? "✓" : "—"}</b>
                <span>最近回归 {regression ? timeAgo(regression.startedAt) : ""}</span>
              </div>
            </div>
          </div>
          <div className="radar-wrap">
            <div className="radar-ring" />
            <div className="radar-ring small" />
            <div className="radar-sweep" />
            {rows.map((r, i) => {
              const pos = BLIPS[i % BLIPS.length];
              const cls = r.total === 0 ? "warn" : r.passed === r.total ? "" : "err";
              return <span key={r.site.id} className={`blip ${cls}`} style={{ left: `${pos[0]}%`, top: `${pos[1]}%` }} title={`${r.site.name} ${r.score ?? "?"}`} />;
            })}
            <div className="radar-count">SIGNAL · {inspected}/{sites.length}</div>
            <div className="radar-label">Port sweep · 6 checks / site</div>
          </div>
        </section>

        <section className="panel pad reveal d3">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">信号 / Signals</div>
              <h3 className="panel-title">现在需要看的东西</h3>
            </div>
            <span className="panel-meta">{openAlerts.length} 条</span>
          </div>
          {openAlerts.length === 0 ? (
            <div className="empty">没有未处理告警。巡检、回归、GSC 都在正常航道。</div>
          ) : (
            <ul className="feed">
              {openAlerts.map((a) => (
                <li key={a.id}>
                  <span className={`feed-dot ${a.severity === "CRITICAL" ? "err" : "warn"}`} />
                  <div>
                    <div className="feed-title">{a.title}</div>
                    <div className="feed-meta">{a.site?.name ?? "全站"} · {a.source} · {timeAgo(a.createdAt)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="channel-row" style={{ marginTop: 10 }}>
            <span className="channel-name">监控渠道 <b>{channelsOn}/{channels.length}</b></span>
            <span className="channel-key">{rules.length} rules</span>
          </div>
          <div className="channel-row">
            <span className="channel-name">最近变更</span>
            <span className="channel-key">{changes[0] ? `${changes[0].type} · ${timeAgo(changes[0].occurredAt)}` : "—"}</span>
          </div>
        </section>
      </div>

      <div className="kpi-grid reveal d3">
        <div className="kpi good">
          <div className="kpi-label">GSC 曝光 · 7d</div>
          <div className="kpi-value">{gscImpressions.toLocaleString()}</div>
          <div className="kpi-foot">{gscClicks} 次点击 · {metricBySite.size}/{sites.length} 站有数据</div>
          <div className="spark">{sparkValues.map((v, i) => <i key={i} style={{ height: `${Math.max(8, (v / Math.max(1, Math.max(...sparkValues))) * 22)}px`, animationDelay: `${i * 0.04}s` }} />)}</div>
        </div>
        <div className={`kpi ${openAlertCount ? "err" : "good"}`}>
          <div className="kpi-label">未处理告警</div>
          <div className="kpi-value">{openAlertCount}</div>
          <div className="kpi-foot">{openAlertCount ? "需要人看" : "全部已处理"}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">本周变更</div>
          <div className="kpi-value">{thisWeek}</div>
          <div className="kpi-foot">最近：{changes[0]?.title?.slice(0, 22) ?? "—"}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">启用任务</div>
          <div className="kpi-value">{tasks.length}</div>
          <div className="kpi-foot">巡检 / 回归 / GSC / 标准 / 复盘</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">在航站点</div>
          <div className="kpi-value">{activeSites}<small>/ {sites.length}</small></div>
          <div className="kpi-foot">{paused} 个暂停</div>
        </div>
      </div>

      <section className="section reveal d4">
        <div className="section-head">
          <h2>船队状态 <span className="sub">健康分 = 巡检通过项 / 6；条形 = GSC 曝光相对值</span></h2>
          <span className="section-meta">{latestRun ? `最近巡检 ${fmtDate(latestRun.startedAt, true)}` : "未巡检"}</span>
        </div>
        <div className="fleet">
          {rows.map((r) => {
            const score = r.score ?? 0;
            const impr = r.metric?.impressions ?? 0;
            return (
              <Link key={r.site.id} href={`/sites/${r.site.slug}`} className="site-card" style={{ textDecoration: "none" }}>
                <div className="site-card-top">
                  <div>
                    <div className="site-card-name">{r.site.name}</div>
                    <div className="site-card-domain">{r.site.primaryDomain ?? "无域名"}</div>
                  </div>
                  <div className="ring" style={{ ["--p" as string]: score }}><span>{r.score ?? "—"}</span></div>
                </div>
                <div className="site-card-bar"><span style={{ width: `${Math.max(4, (impr / maxImpressions) * 100)}%` }} /></div>
                <div className="site-card-foot">
                  <span>{ARCHETYPE_LABEL[r.site.archetype] ?? r.site.archetype}</span>
                  <span>{impr.toLocaleString()} 曝光</span>
                </div>
                <div className="site-card-badges">
                  <span className={`tag ${r.site.status === "PAUSED" ? "err" : ""}`}>{r.site.status === "PAUSED" ? "暂停" : "在线"}</span>
                  {r.total === 0 ? <span className="tag buoy">未巡检</span> : r.passed === r.total ? null : <span className="tag err">{r.total - r.passed} 项异常</span>}
                  {r.site.profile?.revenuePath ? <span className="tag">{r.site.profile.revenuePath.slice(0, 10)}</span> : null}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="bottom-grid reveal d5">
        <section className="panel pad">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">变更流</div>
              <h3 className="panel-title">最近发生了什么</h3>
            </div>
            <Link className="panel-meta" href="/changes">全部 →</Link>
          </div>
          <ul className="feed">
            {changes.map((c) => (
              <li key={c.id}>
                <span className={`feed-dot ${c.severity === "major" ? "warn" : ""}`} />
                <div>
                  <div className="feed-title">{c.title}</div>
                  <div className="feed-meta">{c.site?.name ?? "全站"} · {c.type} · {timeAgo(c.occurredAt)}</div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel pad">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">任务潮汐</div>
              <h3 className="panel-title">接下来自动做什么</h3>
            </div>
            <Link className="panel-meta" href="/tasks">全部 →</Link>
          </div>
          <ul className="tide">
            {tasks.map((t) => (
              <li key={t.id}>
                <div>
                  <div className="tide-name">{t.name}</div>
                  <div className="tide-meta">{t.schedule} · {t.nextRunAt ? fmtDate(t.nextRunAt, true) : "待排程"}</div>
                </div>
                <div className="tide-bar"><span style={{ width: `${t.progress ?? 0}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel pad">
          <div className="panel-head">
            <div>
              <div className="panel-kicker">渠道矩阵</div>
              <h3 className="panel-title">告警发到哪</h3>
            </div>
            <Link className="panel-meta" href="/monitoring">全部 →</Link>
          </div>
          {channels.map((c) => (
            <div className="channel-row" key={c.id}>
              <span className="channel-name"><Dot ok={c.enabled} /> {c.name.replace("Harbor · ", "")}</span>
              <span className="channel-key">{c.enabled ? `${rulesByChannel.get(c.id) ?? 0} 条规则` : "待接"}</span>
            </div>
          ))}
        </section>
      </div>

      <div className="footer">Harbor Control · 数据：本地 SQLite（prisma/dev.db）· 页面只读 · 任务由本机 daemon 执行</div>
    </main>
  );
}
