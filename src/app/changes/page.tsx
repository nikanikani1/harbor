import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Section, Strip, fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = {
  deploy: "部署",
  content: "内容",
  tech_stack: "技术栈",
  secret: "密钥",
  task: "任务",
  config: "配置",
  review: "复盘",
  incident: "故障",
  launch: "上线",
  decision: "决策",
};

const TYPE_TONE: Record<string, string> = {
  deploy: "info",
  content: "",
  tech_stack: "warn",
  secret: "err",
  task: "info",
  config: "warn",
  review: "",
  incident: "err",
  launch: "teal",
  decision: "",
};

export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ site?: string; type?: string }> }) {
  const sp = await searchParams;
  const site = sp.site;
  const type = sp.type;
  const [rows, sites, total] = await Promise.all([
    prisma.changeLog.findMany({
      where: { ...(site ? { site: { slug: site } } : {}), ...(type ? { type } : {}) },
      include: { site: true },
      orderBy: { occurredAt: "desc" },
      take: 100,
    }),
    prisma.site.findMany({ orderBy: { slug: "asc" } }),
    prisma.changeLog.count(),
  ]);

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">变更台账 · 人与 AI 共享的改动记录</div>
          <h1>每次改站，都要留一条记录</h1>
          <div className="page-sub">
            改了哪、为什么改、改前/改后、谁改的（人还是 AI）、影响哪些功能。没有登记的改动视为没完成；AI 通过
            <span className="code">tools/log-change.mjs</span> 写入。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/monitoring">
            监控渠道
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: total, small: "条", label: "变更记录" },
          { num: rows.filter((r) => r.type === "deploy").length, small: "条", label: "本次部署类" },
          { num: rows.filter((r) => r.operator?.startsWith("ai")).length, small: "条", label: "AI 操作" },
          { num: rows.filter((r) => r.severity === "major").length, small: "条", label: "重大变更" },
        ]}
      />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0 4px", fontSize: 11 }}>
        <Link className="tag" href="/changes">
          全部
        </Link>
        {sites.map((s) => (
          <Link key={s.id} className={`tag ${site === s.slug ? "buoy" : ""}`} href={`/changes?site=${s.slug}`}>
            {s.name}
          </Link>
        ))}
      </div>

      <Section title="时间线" sub="按发生时间倒序" meta={`最多 100 条`}>
        <table className="ledger">
          <thead>
            <tr>
              <th>时间</th>
              <th>站点</th>
              <th>类型</th>
              <th>变更</th>
              <th>为什么</th>
              <th>改前 → 改后</th>
              <th>操作者</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="empty">
                  还没有记录。
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <tr key={c.id}>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {fmtDate(c.occurredAt, true)}
                  </td>
                  <td className="st idle" style={{ fontSize: 11 }}>
                    {c.site?.name ?? "—"}
                  </td>
                  <td>
                    <span className={`tag ${TYPE_TONE[c.type] ?? ""}`}>{TYPE_LABEL[c.type] ?? c.type}</span>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <b>{c.title}</b>
                    {c.impact ? <div className="tiny">影响：{c.impact}</div> : null}
                  </td>
                  <td className="tiny" style={{ maxWidth: 260 }}>
                    {c.why ?? "—"}
                  </td>
                  <td className="tiny" style={{ maxWidth: 240 }}>
                    {c.before ?? "—"} → {c.after ?? "—"}
                  </td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {c.operator}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Section>

      <div className="footer">Harbor V0.5 · ChangeLog · POST /api/changes（需 x-harbor-token）· CLI tools/log-change.mjs</div>
    </main>
  );
}
