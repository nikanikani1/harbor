import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

export default async function BacklinksPage() {
  const [targets, placements, sites] = await Promise.all([
    prisma.backlinkTarget.findMany({
      include: { placements: { include: { site: true } } },
      orderBy: [{ status: "asc" }, { dr: "desc" }],
      take: 200,
    }),
    prisma.backlinkPlacement.findMany({ include: { site: true, target: true }, orderBy: { submittedAt: "desc" } }),
    prisma.site.findMany({ orderBy: { slug: "asc" } }),
  ]);
  const byStatus = new Map<string, number>();
  for (const p of placements) byStatus.set(p.status, (byStatus.get(p.status) ?? 0) + 1);
  const submitted = placements.filter((p) => p.submittedAt).length;
  const failed = placements.filter((p) => p.status === "FAILED").length;
  const queued = placements.filter((p) => p.status === "QUEUED").length;
  const live = placements.filter((p) => p.status === "LIVE" || p.status === "VERIFIED").length;

  const dayMap = new Map<string, { total: number; failed: number }>();
  for (const p of placements) {
    if (!p.submittedAt) continue;
    const d = p.submittedAt.toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
    const cur = dayMap.get(d) ?? { total: 0, failed: 0 };
    cur.total += 1;
    if (p.status === "FAILED") cur.failed += 1;
    dayMap.set(d, cur);
  }
  const days = [...dayMap.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 10);

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">外链资产 · 渠道库 / 投递状态</div>
          <h1>外链不是一次性的，是资产</h1>
          <div className="page-sub">
            124 条渠道库（DR/类型/是否 dofollow/准入门槛）+ 每条渠道在哪些站投过、成功还是失败。后续挖到新渠道直接进库，投递历史留痕。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/assets">资产总览</Link>
          <Link className="btn primary" href="/keywords">词库</Link>
        </div>
      </div>

      <div className="metric-cards reveal d2">
        <div className="mcard"><div className="lab">渠道库</div><div className="val">{targets.length}<small>条</small></div></div>
        <div className="mcard"><div className="lab">投递记录</div><div className="val">{placements.length}<small>条</small></div></div>
        <div className="mcard"><div className="lab">已尝试</div><div className="val">{submitted}<small>条</small></div></div>
        <div className="mcard"><div className="lab">失败 / 待投</div><div className="val" style={{ color: failed ? "var(--signal)" : undefined }}>{failed}<small>/ {queued}</small></div></div>
      </div>

      <section className="section reveal d3">
        <div className="section-head"><h2>每站投递覆盖 <span className="sub">哪些站已投 / 失败 / 待投</span></h2></div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <table className="ledger">
            <thead><tr><th>站点</th><th className="num">已投递</th><th className="num">失败</th><th className="num">待投</th><th className="num">LIVE</th></tr></thead>
            <tbody>
              {sites.map((s) => {
                const ps = placements.filter((p) => p.siteId === s.id);
                return (
                  <tr key={s.id}>
                    <td className="tiny">{s.name}</td>
                    <td className="num">{ps.filter((p) => p.submittedAt).length}</td>
                    <td className="num">{ps.filter((p) => p.status === "FAILED").length}</td>
                    <td className="num">{ps.filter((p) => p.status === "QUEUED").length}</td>
                    <td className="num">{ps.filter((p) => p.status === "LIVE" || p.status === "VERIFIED").length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="empty" style={{ marginTop: 8 }}>
            数据已同步「普通工具站」会话的每日台账（backlink-posted-log.csv，1319 行）；每日 13:00 自动再同步。外链平台历史成功记录如另有导出，可继续导入。
          </div>
        </div>
      </section>

      <div className="grid-2 reveal d3">
        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-head"><h2>按日期投递进度</h2></div>
          <div className="panel pad">
            <div className="gscbars">
              {days.length === 0 ? <div className="empty">暂无带日期的投递。</div> : days.map(([d, v]) => (
                <div className="gscrow" key={d}>
                  <span className="name">{d}</span>
                  <div className="gsctrack"><span style={{ width: `${Math.max(4, (v.total / Math.max(...days.map(([, x]) => x.total))) * 100)}%` }} /></div>
                  <span className="num">{v.total}</span>
                  <span className="pos" style={{ color: v.failed ? "var(--red)" : undefined }}>{v.failed ? `${v.failed} 失败` : "OK"}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-head"><h2>渠道类型分布</h2></div>
          <div className="panel pad">
            {[...new Set(targets.map((t) => t.type ?? "other"))].map((type) => (
              <div className="channel-row" key={type}>
                <span className="channel-name">{type}</span>
                <span className="channel-key">{targets.filter((t) => (t.type ?? "other") === type).length} 条</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="section reveal d4">
        <div className="section-head"><h2>渠道库 <span className="sub">按 DR 排序</span></h2><span className="section-meta">最多 200 条</span></div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <table className="ledger">
            <thead><tr><th>渠道</th><th>类型</th><th className="num">DR</th><th>dofollow</th><th>状态</th><th>投过</th></tr></thead>
            <tbody>
              {targets.map((t) => (
                <tr key={t.id}>
                  <td><div className="site-cell"><b>{t.name ?? t.domain}</b><span>{t.domain}</span></div></td>
                  <td className="tiny">{t.type ?? "—"}</td>
                  <td className="num">{t.dr ?? "—"}</td>
                  <td className="tiny">{t.dofollow == null ? "?" : t.dofollow ? "是" : "否"}</td>
                  <td><span className={`tag ${t.status === "BLOCKED" ? "err" : t.status === "SKIPPED" ? "buoy" : ""}`}>{t.status}</span></td>
                  <td className="tiny">{t.placements.length ? t.placements.map((p) => p.site?.name).slice(0, 3).join("、") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="footer">Harbor Control · BacklinkTarget / BacklinkPlacement · 数据源 sites/_ops/backlinks/channels-2026-11-12.csv</div>
    </main>
  );
}
