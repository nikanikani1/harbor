import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const TYPE: Record<string, { label: string; tone: string }> = {
  deploy: { label: "部署", tone: "info" },
  content: { label: "内容", tone: "" },
  tech_stack: { label: "技术栈", tone: "warn" },
  secret: { label: "密钥", tone: "err" },
  task: { label: "任务", tone: "info" },
  config: { label: "配置", tone: "warn" },
  review: { label: "复盘", tone: "" },
  incident: { label: "故障", tone: "err" },
  launch: { label: "上线", tone: "" },
  decision: { label: "决策", tone: "" },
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
      take: 120,
    }),
    prisma.site.findMany({ orderBy: { slug: "asc" } }),
    prisma.changeLog.count(),
  ]);
  const thisWeek = await prisma.changeLog.count({
    where: { occurredAt: { gte: new Date(Date.now() - 7 * 86400000) } },
  });

  const days: { key: string; label: string; items: typeof rows }[] = [];
  for (const c of rows) {
    const key = c.occurredAt.toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
    const label = c.occurredAt.toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Shanghai" });
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(c);
    else days.push({ key, label, items: [c] });
  }

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">变更台账 · 人与 AI 的同一份事实</div>
          <h1>每一次改动，都有来路</h1>
          <div className="page-sub">
            为什么改、改前/改后、谁改的、影响了什么。没有登记的改动视为没完成；AI 通过 tools/log-change.mjs 写入。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/monitoring">监控渠道</Link>
          <Link className="btn primary" href="/reviews">复盘效果</Link>
        </div>
      </div>

      <div className="metric-cards reveal d2">
        <div className="mcard"><div className="lab">全部变更</div><div className="val">{total}<small>条</small></div></div>
        <div className="mcard"><div className="lab">本周</div><div className="val">{thisWeek}<small>条</small></div></div>
        <div className="mcard"><div className="lab">AI 操作</div><div className="val">{rows.filter((r) => r.operator?.startsWith("ai")).length}<small>条</small></div></div>
        <div className="mcard"><div className="lab">重大变更</div><div className="val">{rows.filter((r) => r.severity === "major").length}<small>条</small></div></div>
      </div>

      <div className="filters reveal d2">
        <Link className={`filter ${!type ? "on" : ""}`} href={`/changes${site ? `?site=${site}` : ""}`}>全部类型</Link>
        {Object.entries(TYPE).map(([k, v]) => (
          <Link key={k} className={`filter ${type === k ? "on" : ""}`} href={`/changes?${site ? `site=${site}&` : ""}type=${k}`}>{v.label}</Link>
        ))}
      </div>
      <div className="filters reveal d2">
        <Link className={`filter ${!site ? "on" : ""}`} href={`/changes${type ? `?type=${type}` : ""}`}>全部站点</Link>
        {sites.map((s) => (
          <Link key={s.id} className={`filter ${site === s.slug ? "on" : ""}`} href={`/changes?site=${s.slug}${type ? `&type=${type}` : ""}`}>{s.name}</Link>
        ))}
      </div>

      <div className="tl reveal d3">
        {rows.length === 0 ? (
          <div className="empty">没有符合条件的记录。</div>
        ) : (
          days.map((d) => (
            <div key={d.key}>
              <div className="tl-day">{d.label} · {d.items.length} 条</div>
              {d.items.map((c) => (
                <div key={c.id} className={`tl-item ${c.severity === "major" ? "major" : ""}`}>
                  <div className="tl-card">
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <div className="tl-title">{c.title}</div>
                      <span className={`tag ${TYPE[c.type]?.tone ?? ""}`}>{TYPE[c.type]?.label ?? c.type}</span>
                    </div>
                    <div className="tl-meta">
                      <span>{c.site?.name ?? "全站"}</span>
                      <span>·</span>
                      <span>{fmtDate(c.occurredAt, true)}</span>
                      <span>·</span>
                      <span>{c.operator}</span>
                      {c.tags ? <span className="tag">{c.tags}</span> : null}
                    </div>
                    {c.why ? <div className="tl-why">{c.why}</div> : null}
                    {(c.before || c.after) && (
                      <div className="tl-ba">
                        <span><b>改前</b> {c.before ?? "—"}</span>
                        <span>→</span>
                        <span><b>改后</b> {c.after ?? "—"}</span>
                      </div>
                    )}
                    {c.impact ? <div className="tl-meta" style={{ marginTop: 6 }}>影响：{c.impact}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      <div className="footer">Harbor Control · ChangeLog · POST /api/changes · CLI tools/log-change.mjs</div>
    </main>
  );
}
