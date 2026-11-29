import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const METRIC_LABEL: Record<string, string> = {
  impressions: "曝光",
  clicks: "点击",
  position: "平均排名",
  leads: "客资",
  revenue: "收入",
  conversion: "转化率",
  ctr: "点击率",
};

const KANBAN: { status: string; label: string }[] = [
  { status: "PROPOSED", label: "建议" },
  { status: "APPROVED", label: "已批准" },
  { status: "QUEUED", label: "待执行" },
  { status: "RUNNING", label: "执行中" },
  { status: "REVIEW", label: "待验收" },
  { status: "EXECUTED", label: "已执行" },
  { status: "VERIFIED", label: "已验证" },
  { status: "DROPPED", label: "已废除" },
];

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ site?: string; updated?: string }> }) {
  const sp = await searchParams;
  const site = sp.site;
  const justUpdated = sp.updated === "1";
  const [effects, cycles, sites, metrics] = await Promise.all([
    prisma.reviewEffect.findMany({
      where: site ? { site: { slug: site } } : {},
      include: { site: true },
      orderBy: { observedAt: "desc" },
      take: 30,
    }),
    prisma.reviewCycle.findMany({
      include: { site: true, actions: true },
      orderBy: { weekStart: "desc" },
      take: 30,
    }),
    prisma.site.findMany({ orderBy: { slug: "asc" } }),
    prisma.siteMetricDaily.findMany({ include: { site: true }, orderBy: { date: "desc" }, take: 60 }),
  ]);

  const latest = new Map<string, (typeof metrics)[number]>();
  for (const m of metrics) if (!latest.has(m.siteId)) latest.set(m.siteId, m);
  const maxImpr = Math.max(1, ...[...latest.values()].map((m) => m.impressions ?? 0));
  const totalImpr = [...latest.values()].reduce((n, m) => n + (m.impressions ?? 0), 0);
  const totalClicks = [...latest.values()].reduce((n, m) => n + (m.clicks ?? 0), 0);
  const actions = cycles.flatMap((c) => c.actions.map((a) => ({ ...a, cycle: c, site: c.site })));
  const pending = actions.filter((a) => a.status === "PROPOSED").length;
  const verified = actions.filter((a) => a.status === "VERIFIED").length;

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">复盘 · 数据 → 诊断 → 动作 → 效果</div>
          <h1>改了有没有用，数据说了算</h1>
          <div className="page-sub">
            GSC 快照、周复盘周期、AI 建议动作与效果验证都在这一页。动作需要人批准，改完登记变更，两周后回填效果。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/changes">变更台账</Link>
          <Link className="btn primary" href="/monitoring">监控渠道</Link>
        </div>
      </div>

      {justUpdated ? <div className="alert warn" style={{ marginTop: 12 }}><div className="t">已更新</div><div className="d">动作状态已刷新；批准后会先进入「已批准」，15 分钟内由调度任务移到「待执行」。</div></div> : null}

      <div className="metric-cards reveal d2">
        <div className="mcard"><div className="lab">GSC 曝光 · 7d</div><div className="val">{totalImpr.toLocaleString()}</div></div>
        <div className="mcard"><div className="lab">GSC 点击 · 7d</div><div className="val">{totalClicks}</div></div>
        <div className="mcard"><div className="lab">待批准动作</div><div className="val" style={{ color: pending ? "var(--signal)" : undefined }}>{pending}</div></div>
        <div className="mcard"><div className="lab">已验证效果</div><div className="val">{verified}<small>/ {actions.length}</small></div></div>
      </div>

      <div className="filters reveal d2">
        <Link className={`filter ${!site ? "on" : ""}`} href="/reviews">全部站点</Link>
        {sites.map((s) => (
          <Link key={s.id} className={`filter ${site === s.slug ? "on" : ""}`} href={`/reviews?site=${s.slug}`}>{s.name}</Link>
        ))}
      </div>

      <section className="section reveal d3">
        <div className="section-head">
          <h2>GSC 快照 <span className="sub">每站最近一次 · 条形按曝光相对宽度</span></h2>
          <span className="section-meta">{latest.size}/{sites.length} 站有数据</span>
        </div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <div className="gscbars">
            {sites.map((s) => {
              const m = latest.get(s.id);
              return (
                <div className="gscrow" key={s.id}>
                  <span className="name">{s.name}</span>
                  <div className="gsctrack"><span style={{ width: `${Math.max(2, ((m?.impressions ?? 0) / maxImpr) * 100)}%` }} /></div>
                  <span className="num">{(m?.impressions ?? 0).toLocaleString()} 曝光</span>
                  <span className="pos">{m?.clicks ?? 0} 点击</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section reveal d3">
        <div className="section-head">
          <h2>动作看板 <span className="sub">批准 → 执行（写 ChangeLog）→ 两周后验证</span></h2>
          <span className="section-meta">CLI: tools/review-action.mjs</span>
        </div>
        <div className="kanban">
          {KANBAN.map((col) => {
            const items = actions.filter((a) => a.status === col.status);
            return (
              <div className="kcol" key={col.status}>
                <div className="kcol-head">{col.label}<span>{items.length}</span></div>
                {items.map((a) => (
                  <div className="acard" key={a.id}>
                    <div className="t">{a.title}</div>
                    <div className="m">{a.site?.name} · <span className="kind">{a.kind}</span>{a.expectedMetric ? ` · ${a.expectedMetric}` : ""}</div>
                    {a.verifyOn ? <div className="m">验证 {fmtDate(a.verifyOn)}</div> : null}
                    {a.status === "PROPOSED" ? (
                      <div className="ops">
                        <form method="post" action="/api/reviews/actions">
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="op" value="approve" />
                          <button className="btn" type="submit">批准</button>
                        </form>
                        <form method="post" action="/api/reviews/actions">
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="op" value="drop" />
                          <button className="btn" type="submit">废除</button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                ))}
                {items.length === 0 ? <div className="empty" style={{ padding: "10px 0" }}>空</div> : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="section reveal d4">
        <div className="section-head">
          <h2>改动效果 <span className="sub">观察日回填；负向也保留</span></h2>
          <span className="section-meta">{effects.length} 条</span>
        </div>
        <div className="effect-grid">
          {effects.length === 0 ? <div className="empty">还没有效果记录。</div> : effects.map((e) => {
            const up = (e.deltaPct ?? 0) >= 0;
            return (
              <div className="effect" key={e.id}>
                <div className="site">{e.site?.name} · {fmtDate(e.observedAt)}</div>
                <div className="metric">{METRIC_LABEL[e.metric] ?? e.metric} · {e.verdict}</div>
                <div className={`delta ${up ? "up" : "down"}`}>{up ? "+" : ""}{e.deltaPct ?? 0}%</div>
                <div className="note">{e.note ?? `${e.baseline ?? "—"} → ${e.after ?? "—"}`}</div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="footer">Harbor Control · ReviewCycle / ReviewAction / ReviewEffect · 周三 12:00 自动生成周期</div>
    </main>
  );
}
