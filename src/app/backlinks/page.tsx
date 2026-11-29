import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const STATUS_COLOR: Record<string, string> = {
  SUBMITTED: "#0b6e6e",
  QUEUED: "#e7b549",
  FAILED: "#b23a2e",
  BLOCKED: "#8a6414",
  PENDING_REVIEW: "#2b5d86",
  LIVE: "#1f7a55",
  VERIFIED: "#1f7a55",
};

export default async function BacklinksPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1) || 1);
  const [targets, totalTargets, placements, sites, snapshots] = await Promise.all([
    prisma.backlinkTarget.findMany({
      include: { placements: { include: { site: true } } },
      orderBy: [{ status: "asc" }, { dr: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.backlinkTarget.count(),
    prisma.backlinkPlacement.findMany({ include: { site: true, target: true }, orderBy: { submittedAt: "desc" } }),
    prisma.site.findMany({ orderBy: { slug: "asc" } }),
    prisma.backlinkSnapshot.findMany({ include: { site: true }, orderBy: { date: "desc" }, take: 30 }),
  ]);
  const pages = Math.max(1, Math.ceil(totalTargets / PAGE_SIZE));
  const byStatus = new Map<string, number>();
  for (const p of placements) byStatus.set(p.status, (byStatus.get(p.status) ?? 0) + 1);
  const submitted = placements.filter((p) => p.submittedAt).length;
  const failed = placements.filter((p) => p.status === "FAILED").length;
  const queued = placements.filter((p) => p.status === "QUEUED").length;
  const live = placements.filter((p) => p.status === "LIVE" || p.status === "VERIFIED").length;

  const entries = [...byStatus.entries()].sort((a, b) => b[1] - a[1]);
  const totalStatus = entries.reduce((n, [, v]) => n + v, 0) || 1;
  let acc = 0;
  const donut = entries.map(([s, v]) => {
    const start = (acc / totalStatus) * 360;
    acc += v;
    const end = (acc / totalStatus) * 360;
    return `${STATUS_COLOR[s] ?? "#93a8ac"} ${start}deg ${end}deg`;
  }).join(", ");

  const dayMap = new Map<string, number>();
  for (const p of placements) {
    if (!p.submittedAt) continue;
    const d = p.submittedAt.toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
    dayMap.set(d, (dayMap.get(d) ?? 0) + 1);
  }
  const days = [...dayMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-14);
  const maxDay = Math.max(1, ...days.map(([, v]) => v));
  const linePoints = days.map(([, v], i) => `${10 + (i / Math.max(1, days.length - 1)) * 580},${110 - (v / maxDay) * 90}`).join(" ");
  const latestSnap = new Map<string, (typeof snapshots)[number]>();
  for (const s of snapshots) if (!latestSnap.has(s.siteId)) latestSnap.set(s.siteId, s);

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">外链资产 · 渠道库 / 投递 / Semrush 验证</div>
          <h1>外链不是一次性的，是资产</h1>
          <div className="page-sub">
            每日台账已同步（backlink-posted-log.csv）；Semrush 反链快照用来验证“投了到底有没有带来引荐域名”。LIVE 只统计**已验证在线**的链接，SUBMITTED 是已提交但未验证。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/assets">资产总览</Link>
          <Link className="btn primary" href="/keywords">词库</Link>
        </div>
      </div>

      <div className="metric-cards reveal d2">
        <div className="mcard"><div className="lab">渠道库</div><div className="val">{totalTargets}<small>条</small></div></div>
        <div className="mcard"><div className="lab">投递记录</div><div className="val">{placements.length}<small>条</small></div></div>
        <div className="mcard"><div className="lab">已提交</div><div className="val">{submitted}<small>条</small></div></div>
        <div className="mcard"><div className="lab">已验证在线</div><div className="val">{live}<small>条</small></div></div>
      </div>

      <div className="grid-2 reveal d3">
        <section className="section" style={{ marginTop: 18 }}>
          <div className="section-head"><h2>投递状态分布</h2><span className="section-meta">{placements.length} 条</span></div>
          <div className="panel pad" style={{ display: "flex", gap: 18, alignItems: "center" }}>
            <div style={{ width: 132, height: 132, borderRadius: "50%", background: `conic-gradient(${donut})`, position: "relative", flex: "none" }}>
              <div style={{ position: "absolute", inset: 26, borderRadius: "50%", background: "#fff", display: "grid", placeItems: "center" }}>
                <div style={{ textAlign: "center" }}><b style={{ fontFamily: "var(--font-num)", fontSize: 20 }}>{submitted}</b><div style={{ fontSize: 9, color: "var(--faint)" }}>已提交</div></div>
              </div>
            </div>
            <div style={{ flex: 1 }}>
              {entries.map(([s, v]) => (
                <div className="channel-row" key={s}>
                  <span className="channel-name"><i style={{ width: 9, height: 9, borderRadius: 2, background: STATUS_COLOR[s] ?? "#93a8ac", display: "inline-block" }} /> {s}</span>
                  <span className="channel-key">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section" style={{ marginTop: 18 }}>
          <div className="section-head"><h2>每日投递 <span className="sub">最近 14 天</span></h2></div>
          <div className="panel pad">
            <svg viewBox="0 0 600 130" style={{ width: "100%", height: 150 }} role="img" aria-label="每日投递折线图">
              <line x1="10" y1="110" x2="590" y2="110" stroke="var(--line)" />
              <polyline points={linePoints} fill="none" stroke="var(--teal)" strokeWidth="2.5" strokeLinejoin="round" />
              {days.map(([d, v], i) => {
                const x = 10 + (i / Math.max(1, days.length - 1)) * 580;
                const y = 110 - (v / maxDay) * 90;
                return <circle key={d} cx={x} cy={y} r="3" fill="#fff" stroke="var(--teal)" strokeWidth="2"><title>{d}: {v}</title></circle>;
              })}
            </svg>
            <div className="site-card-foot"><span>{days[0]?.[0] ?? "—"}</span><span>{days[days.length - 1]?.[0] ?? "—"}</span></div>
          </div>
        </section>
      </div>

      <section className="section reveal d3">
        <div className="section-head"><h2>Semrush 反链验证 <span className="sub">引荐域名 / 反链 / Authority Score</span></h2><span className="section-meta">{latestSnap.size} 站</span></div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <table className="ledger">
            <thead><tr><th>站点</th><th>快照日</th><th className="num">引荐域名</th><th className="num">反链</th><th className="num">AS</th></tr></thead>
            <tbody>
              {sites.map((s) => {
                const snap = latestSnap.get(s.id);
                return (
                  <tr key={s.id}>
                    <td className="tiny">{s.name}</td>
                    <td className="tiny">{snap ? fmtDate(snap.date) : "—"}</td>
                    <td className="num">{snap?.referringDomains?.toLocaleString() ?? "—"}</td>
                    <td className="num">{snap?.backlinks?.toLocaleString() ?? "—"}</td>
                    <td className="num">{snap?.authorityScore ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="empty" style={{ marginTop: 8 }}>Semrush 只有 6 站有反链数据；新站（Hue/Yard/MoveScope）暂无引荐域名，Yuezi 暂无结果。</div>
        </div>
      </section>

      <section className="section reveal d4">
        <div className="section-head"><h2>渠道库 <span className="sub">按状态 + DR 排序</span></h2><span className="section-meta">第 {page} / {pages} 页</span></div>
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
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
            {page > 1 ? <Link className="btn" href={`/backlinks?page=${page - 1}`}>上一页</Link> : <span />}
            <span className="tiny">共 {totalTargets} 条</span>
            {page < pages ? <Link className="btn" href={`/backlinks?page=${page + 1}`}>下一页</Link> : <span />}
          </div>
        </div>
      </section>

      <div className="footer">Harbor Control · BacklinkTarget / Placement / Snapshot · 台账每日 13:00 同步；Semrush 手工/浏览器验证</div>
    </main>
  );
}
