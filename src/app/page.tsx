import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  ARCHETYPE_LABEL,
  ARCHETYPE_ORDER,
  Dot,
  HealthBar,
  Section,
  SiteLink,
  Strip,
  fmtDate,
  timeAgo,
} from "@/lib/ui";

export const dynamic = "force-dynamic";

const CHECK_ORDER = [
  { key: "home", label: "HOME" },
  { key: "robots", label: "ROBOTS" },
  { key: "sitemap", label: "SITEMAP" },
  { key: "www_redirect", label: "WWW" },
  { key: "ssl", label: "SSL" },
  { key: "dns", label: "DNS" },
];

export default async function DashboardPage() {
  const [sites, healthTask, openAlerts, taskCount, enabledTaskCount, missingDomains] = await Promise.all([
    prisma.site.findMany({
      include: { properties: true, domains: true, codebase: true },
      orderBy: { slug: "asc" },
    }),
    prisma.task.findUnique({ where: { key: "site_health" } }),
    prisma.alert.findMany({
      where: { status: "OPEN" },
      include: { site: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.task.count(),
    prisma.task.count({ where: { enabled: true } }),
    prisma.domain.count({ where: { expiresAt: null } }),
  ]);

  const latestRun = healthTask
    ? await prisma.taskRun.findFirst({ where: { taskId: healthTask.id }, orderBy: { startedAt: "desc" } })
    : null;
  const checks = latestRun
    ? await prisma.healthCheck.findMany({ where: { taskRunId: latestRun.id }, orderBy: { target: "asc" } })
    : [];
  const openAlertCount = await prisma.alert.count({ where: { status: "OPEN" } });

  const bySite = new Map<string, Map<string, boolean>>();
  for (const c of checks) {
    if (!bySite.has(c.siteId)) bySite.set(c.siteId, new Map());
    bySite.get(c.siteId)!.set(c.target, c.ok);
  }

  const rows = sites
    .map((s) => {
      const flags = bySite.get(s.id) ?? new Map<string, boolean>();
      const total = flags.size;
      const passed = [...flags.values()].filter(Boolean).length;
      const score = total > 0 ? Math.round((passed / total) * 100) : null;
      return { site: s, flags, total, passed, score };
    })
    .sort((a, b) => {
      const ao = ARCHETYPE_ORDER.indexOf(a.site.archetype);
      const bo = ARCHETYPE_ORDER.indexOf(b.site.archetype);
      if (ao !== bo) return ao - bo;
      return (b.score ?? -1) - (a.score ?? -1);
    });

  const allGreen = rows.filter((r) => r.total > 0 && r.passed === r.total).length;
  const inspected = rows.filter((r) => r.total > 0).length;

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">V0 控制塔 · 全站巡检</div>
          <h1>10 个站，今天谁 OK？</h1>
          <div className="page-sub">
            一次巡检 6 项检查（DNS / 首页 / robots / sitemap / www 归一 / 证书），结果落库并生成告警。
            这是工作台「看得见」的第一步；复盘、外链、客资在 V1 接入。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/tasks">
            查看任务
          </Link>
          <Link className="btn primary" href="/sites">
            站点清单
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: sites.length, small: "个", label: "站点" },
          { num: `${allGreen}`, small: `/ ${inspected} 已巡检`, label: "全绿站点", tone: allGreen < inspected ? "buoy" : "" },
          { num: openAlertCount, small: "条", label: "未处理告警", tone: openAlertCount > 0 ? "err" : "" },
          { num: enabledTaskCount, small: `/ ${taskCount}`, label: "启用任务" },
          { num: missingDomains, small: "个", label: "域名缺到期记录", tone: missingDomains > 0 ? "err" : "" },
          { num: latestRun ? timeAgo(latestRun.startedAt) : "未跑", small: "", label: "最近巡检" },
        ]}
      />

      {!latestRun ? (
        <div className="alert warn" style={{ marginTop: 18 }}>
          <div className="t">还没有巡检数据</div>
          <div className="d">
            先运行 <span className="code">pnpm check</span>（或 <span className="code">node worker/check.mjs</span>）跑一次全站巡检，结果会写入 SQLite 并显示在这里。
          </div>
        </div>
      ) : null}

      <Section
        title="站点健康矩阵"
        sub="6 项检查 · 自动写入 TaskRun"
        meta={latestRun ? `最近一次 ${fmtDate(latestRun.startedAt, true)} · ${latestRun.summary ?? ""}` : "等待第一次巡检"}
      >
        <table className="ledger">
          <thead>
            <tr>
              <th>站点</th>
              <th>站型</th>
              <th>状态</th>
              <th>检查</th>
              <th className="num">通过</th>
              <th>健康分</th>
              <th>最近</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ site, flags, total, passed, score }) => (
              <tr key={site.id}>
                <td>
                  <SiteLink slug={site.slug} name={site.name} sub={site.primaryDomain ?? "无域名"} />
                </td>
                <td className="st info" style={{ color: "var(--ink-2)" }}>
                  {ARCHETYPE_LABEL[site.archetype] ?? site.archetype}
                </td>
                <td>
                  {site.status === "PAUSED" ? (
                    <span className="st idle">
                      <i />
                      已暂停
                    </span>
                  ) : (
                    <span className="st ok">
                      <i />
                      在线
                    </span>
                  )}
                </td>
                <td>
                  <div className="checks">
                    {CHECK_ORDER.map((c) => {
                      const v = flags.get(c.key);
                      return (
                        <span key={c.key} className={`chk ${v === true ? "ok" : v === false ? "err" : ""}`}>
                          {c.label}
                        </span>
                      );
                    })}
                  </div>
                </td>
                <td className="num">
                  {total ? `${passed}/${total}` : "—"}
                </td>
                <td>
                  <HealthBar value={score} />
                </td>
                <td className="st idle" style={{ fontSize: 10.5 }}>
                  {latestRun ? timeAgo(latestRun.startedAt) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.some((r) => r.total === 0) ? (
          <div className="empty">
            注意：部分站点没有巡检结果——这本身就是问题（10 站里只有 2 站以前有巡检）。
          </div>
        ) : null}
      </Section>

      <div className="grid-2">
        <Section title="未处理告警" sub="失败自动生成，恢复后自动关闭" meta={`${openAlertCount} 条`}>
          {openAlerts.length === 0 ? (
            <div className="empty">没有未处理告警。</div>
          ) : (
            openAlerts.map((a) => (
              <div key={a.id} className={`alert ${a.severity === "CRITICAL" ? "" : "warn"}`}>
                <div className="t">{a.title}</div>
                <div className="d">{a.body ?? ""}</div>
                <div className="m">
                  {a.site ? `${a.site.name} · ` : ""}
                  {a.source} · {timeAgo(a.createdAt)}
                </div>
              </div>
            ))
          )}
        </Section>

        <Section title="接下来该补什么" sub="V0 范围内">
          <ul className="plain" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            <li className="kv">
              <span className="k">域名到期记录</span>
              <span className="v">
                {missingDomains > 0 ? <span className="tag err">{missingDomains} 个缺失</span> : <span className="tag">完整</span>}
              </span>
            </li>
            <li className="kv">
              <span className="k">停用的计划任务</span>
              <span className="v">
                <span className="tag buoy">{taskCount - enabledTaskCount} 个</span>
              </span>
            </li>
            <li className="kv">
              <span className="k">GSC / GA4 缺口</span>
              <span className="v">
                <Link href="/sites">在站点详情里查看</Link>
              </span>
            </li>
            <li className="kv">
              <span className="k">下一次自动巡检</span>
              <span className="v">每日 08:00（需接入 worker 常驻）</span>
            </li>
          </ul>
          <div className="empty" style={{ marginTop: 10 }}>
            下一步：把 worker 注册为 Windows 服务，失败时推飞书；再把 GSC/Semrush 数据接进来做周复盘。
          </div>
        </Section>
      </div>

      <div className="footer">
        Harbor V0 · 数据源：SQLite（{sites.length} 站 / {checks.length} 条检查记录）· 巡检结果真实写入；原型 UI 见 workbench-design/mockup
      </div>
    </main>
  );
}
