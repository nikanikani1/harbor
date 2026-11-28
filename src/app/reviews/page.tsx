import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Section, Strip, fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const METRIC_LABEL: Record<string, string> = {
  impressions: "曝光",
  clicks: "点击",
  position: "平均排名",
  leads: "客资",
  revenue: "收入",
  conversion: "转化率",
};

const VERDICT_TONE: Record<string, string> = {
  positive: "ok",
  negative: "err",
  neutral: "idle",
  pending: "warn",
};

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const sp = await searchParams;
  const site = sp.site;
  const [effects, cycles, sites, metrics] = await Promise.all([
    prisma.reviewEffect.findMany({
      where: site ? { site: { slug: site } } : {},
      include: { site: true },
      orderBy: { observedAt: "desc" },
      take: 100,
    }),
    prisma.reviewCycle.findMany({
      include: { site: true, actions: true },
      orderBy: { weekStart: "desc" },
      take: 20,
    }),
    prisma.site.findMany({ orderBy: { slug: "asc" } }),
    prisma.siteMetricDaily.findMany({
      include: { site: true },
      orderBy: { date: "desc" },
      take: 40,
    }),
  ]);
  const latestMetrics = new Map<string, (typeof metrics)[number]>();
  for (const m of metrics) {
    if (!latestMetrics.has(m.siteId)) latestMetrics.set(m.siteId, m);
  }

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">复盘 · 改动 → 数据 → 结论</div>
          <h1>改了有没有用，用数据回答</h1>
          <div className="page-sub">
            每次内容/外链/技术改动都挂一条变更记录；复盘在观察日回填指标（GSC 曝光/点击/排名、客资、收入），形成「改动 → 效果」闭环。效果为负也要记录，不能只留成功的。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/changes">
            变更台账
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: effects.length, small: "条", label: "复盘效果" },
          { num: effects.filter((e) => e.verdict === "positive").length, small: "条", label: "正向", tone: "" },
          { num: effects.filter((e) => e.verdict === "negative").length, small: "条", label: "负向", tone: "err" },
          { num: cycles.length, small: "个", label: "复盘周期" },
        ]}
      />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0 4px", fontSize: 11 }}>
        <Link className="tag" href="/reviews">全部</Link>
        {sites.map((s) => (
          <Link key={s.id} className={`tag ${site === s.slug ? "buoy" : ""}`} href={`/reviews?site=${s.slug}`}>
            {s.name}
          </Link>
        ))}
      </div>

      <Section title="改动 → 效果" sub="观察日回填；两周内只判断方向" meta="最近 100 条">
        <table className="ledger">
          <thead>
            <tr>
              <th>观察日</th>
              <th>站点</th>
              <th>指标</th>
              <th className="num">基线</th>
              <th className="num">之后</th>
              <th className="num">变化</th>
              <th>结论</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            {effects.length === 0 ? (
              <tr><td colSpan={8} className="empty">还没有复盘效果记录。</td></tr>
            ) : effects.map((e) => (
              <tr key={e.id}>
                <td className="st idle" style={{ fontSize: 10.5 }}>{fmtDate(e.observedAt)}</td>
                <td className="tiny">{e.site?.name ?? "—"}</td>
                <td>{METRIC_LABEL[e.metric] ?? e.metric}</td>
                <td className="num">{e.baseline?.toLocaleString() ?? "—"}</td>
                <td className="num">{e.after?.toLocaleString() ?? "—"}</td>
                <td className="num" style={{ color: (e.deltaPct ?? 0) >= 0 ? "var(--green)" : "var(--red)" }}>
                  {e.deltaPct != null ? `${e.deltaPct > 0 ? "+" : ""}${e.deltaPct}%` : "—"}
                </td>
                <td><span className={`st ${VERDICT_TONE[e.verdict] ?? ""}`}><i />{e.verdict}</span></td>
                <td className="tiny" style={{ maxWidth: 320 }}>{e.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="GSC 快照（每站最近一次）" sub="真实 GSC 近 7 天：曝光 / 点击 / 点击率 / 均排" meta={`${latestMetrics.size} 站`}>
        <table className="ledger">
          <thead>
            <tr>
              <th>站点</th>
              <th>快照日</th>
              <th className="num">曝光</th>
              <th className="num">点击</th>
              <th className="num">点击率</th>
              <th className="num">均排</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => {
              const m = latestMetrics.get(s.id);
              return (
                <tr key={s.id}>
                  <td className="tiny">{s.name}</td>
                  <td className="tiny">{m ? fmtDate(m.date) : "—"}</td>
                  <td className="num">{m?.impressions?.toLocaleString() ?? "—"}</td>
                  <td className="num">{m?.clicks?.toLocaleString() ?? "—"}</td>
                  <td className="num">{m?.ctr != null ? `${m.ctr}%` : "—"}</td>
                  <td className="num">{m?.avgPosition ?? "—"}</td>
                  <td className="tiny">{m?.source ?? "未同步"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="复盘周期" sub="每周三数据包 → 诊断 → 最多 3 个改动" meta={`${cycles.length} 个`}>
        {cycles.length === 0 ? (
          <div className="empty">
            还没有 ReviewCycle 记录（种子数据只有效果，未导入历史周次）。下一步接 GSC API 后自动生成周三周期。
          </div>
        ) : (
          <table className="ledger">
            <thead><tr><th>周</th><th>站点</th><th>状态</th><th>行动</th><th>决策</th></tr></thead>
            <tbody>
              {cycles.map((c) => (
                <tr key={c.id}>
                  <td className="tiny">{fmtDate(c.weekStart)}</td>
                  <td className="tiny">{c.site?.name}</td>
                  <td className="tiny">{c.status}</td>
                  <td className="num">{c.actions.length}</td>
                  <td className="tiny">{c.decision ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <div className="footer">Harbor V0.5 · ReviewEffect / ReviewCycle · 数据来源：GSC 周报与人工回填；GSC API 接入后自动同步</div>
    </main>
  );
}
