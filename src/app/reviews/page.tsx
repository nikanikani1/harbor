import Link from "next/link";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { Section, Strip, fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

async function setActionStatus(formData: FormData, status: "APPROVED" | "DROPPED") {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await prisma.reviewAction.update({ where: { id }, data: { status } });
    revalidatePath("/reviews");
  }
}

async function approveAction(formData: FormData) {
  "use server";
  await setActionStatus(formData, "APPROVED");
}

async function dropAction(formData: FormData) {
  "use server";
  await setActionStatus(formData, "DROPPED");
}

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

      <Section title="复盘周期" sub="每周三自动生成：数据包 → 诊断 → 最多 2 个动作" meta={`${cycles.length} 个`}>
        {cycles.length === 0 ? (
          <div className="empty">还没有 ReviewCycle；运行 <span className="code">node worker/review-pack.mjs</span> 或等周三 12:00。</div>
        ) : (
          <table className="ledger">
            <thead><tr><th>周</th><th>站点</th><th>诊断</th><th>本周决策</th><th className="num">动作</th><th>验证日</th></tr></thead>
            <tbody>
              {cycles.map((c) => (
                <tr key={c.id}>
                  <td className="tiny">{fmtDate(c.weekStart)}</td>
                  <td className="tiny">{c.site?.name}</td>
                  <td className="tiny" style={{ maxWidth: 240 }}>{c.diagnosis ?? "—"}</td>
                  <td className="tiny" style={{ maxWidth: 300 }}>{c.decision ?? "—"}</td>
                  <td className="num">{c.actions.length}</td>
                  <td className="tiny">{c.nextCheckAt ? fmtDate(c.nextCheckAt) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="本周动作（AI 建议，待执行）" sub="PROPOSED：先批准再改站；改完登记 ChangeLog" meta={`${cycles.reduce((n, c) => n + c.actions.length, 0)} 条`}>
        <table className="ledger">
          <thead><tr><th>站点</th><th>动作</th><th>类型</th><th>假设 / 验证指标</th><th>验证日</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {cycles.flatMap((c) =>
              c.actions.map((a) => (
                <tr key={a.id}>
                  <td className="tiny">{c.site?.name}</td>
                  <td className="tiny">{a.title}</td>
                  <td className="tiny">{a.kind}</td>
                  <td className="tiny" style={{ maxWidth: 320 }}>{a.hypothesis ?? ""}{a.expectedMetric ? ` · ${a.expectedMetric}` : ""}</td>
                  <td className="tiny">{a.verifyOn ? fmtDate(a.verifyOn) : "—"}</td>
                  <td><span className={`tag ${a.status === "APPROVED" ? "" : a.status === "DROPPED" ? "err" : ""}`}>{a.status}</span></td>
                  <td>
                    {a.status === "PROPOSED" ? (
                      <span style={{ display: "inline-flex", gap: 6 }}>
                        <form action={approveAction}>
                          <input type="hidden" name="id" value={a.id} />
                          <button className="btn" type="submit">批准</button>
                        </form>
                        <form action={dropAction}>
                          <input type="hidden" name="id" value={a.id} />
                          <button className="btn" type="submit">废除</button>
                        </form>
                      </span>
                    ) : (
                      <span className="tiny">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Section>

      <div className="footer">Harbor V0.5 · ReviewEffect / ReviewCycle / ReviewAction · 周期由 daemon 每周三 12:00 生成；动作需人工批准</div>
    </main>
  );
}
