import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fmtDate, timeAgo } from "@/lib/ui";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const [channels, rules, alerts] = await Promise.all([
    prisma.monitorChannel.findMany({ orderBy: { key: "asc" } }),
    prisma.monitorRule.findMany({ orderBy: { category: "asc" } }),
    prisma.alert.findMany({ orderBy: { createdAt: "desc" }, take: 14 }),
  ]);
  const byChannel = new Map(channels.map((c) => [c.id, c]));
  const delivered = alerts.filter((a) => a.notifiedAt).length;
  const pending = alerts.filter((a) => !a.notifiedAt).length;

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">监控 · 信号墙</div>
          <h1>出事时，消息该到哪个群</h1>
          <div className="page-sub">
            6 个渠道、8 条规则。系统故障 / 外链 / SEO / 客资 / AI 任务 / 日报各自独立；每 15 分钟按规则路由，投递成功才标记已送达。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/changes">变更台账</Link>
          <Link className="btn primary" href="/governance">仓库治理</Link>
        </div>
      </div>

      <div className="metric-cards reveal d2">
        <div className="mcard"><div className="lab">已启用渠道</div><div className="val">{channels.filter((c) => c.enabled).length}<small>/ {channels.length}</small></div></div>
        <div className="mcard"><div className="lab">监控规则</div><div className="val">{rules.length}</div></div>
        <div className="mcard"><div className="lab">已投递告警</div><div className="val">{delivered}</div></div>
        <div className="mcard"><div className="lab">待路由</div><div className="val" style={{ color: pending ? "var(--signal)" : undefined }}>{pending}</div></div>
      </div>

      <section className="section reveal d3">
        <div className="section-head">
          <h2>渠道矩阵 <span className="sub">一个渠道 = 一个群 + 一个 webhook 引用</span></h2>
          <span className="section-meta">webhook 只显示末 6 位</span>
        </div>
        <div className="chan-grid">
          {channels.map((c) => {
            const count = rules.filter((r) => r.channelId === c.id).length;
            return (
              <div className={`chan-card ${c.enabled ? "" : "off"}`} key={c.id}>
                <div className="chan-top">
                  <div>
                    <div className="chan-name">{c.name.replace("Harbor · ", "")}</div>
                    <div className="chan-purpose">{c.purpose ?? "—"}</div>
                  </div>
                  <div className="signal" aria-hidden>
                    {[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ height: `${6 + i * 2}px`, animationPlayState: c.enabled ? "running" : "paused" }} />)}
                  </div>
                </div>
                <div className="chan-foot">
                  <span className="channel-key">{(c.webhookRef ?? "—").replace("FEISHU_WEBHOOK_", "")}{c.webhookMask ? ` · …${c.webhookMask}` : ""}</span>
                  <span>{c.enabled ? `${count} 条规则` : "待接"}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section reveal d3">
        <div className="section-head">
          <h2>规则路由 <span className="sub">类别 → 严重级别 → 渠道</span></h2>
          <span className="section-meta">{rules.length} 条</span>
        </div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <table className="ledger">
            <thead><tr><th>监控项</th><th>类别</th><th>严重级别</th><th>渠道</th><th>触发条件</th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="tiny">{r.name}</td>
                  <td className="tiny">{r.category}</td>
                  <td><span className={`tag ${r.severity === "critical" ? "err" : r.severity === "warning" ? "buoy" : ""}`}>{r.severity}</span></td>
                  <td className="tiny">{byChannel.get(r.channelId)?.name.replace("Harbor · ", "") ?? "—"}</td>
                  <td className="tiny">{r.condition ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section reveal d4">
        <div className="section-head">
          <h2>最近投递 <span className="sub">Alert.channel / notifiedAt</span></h2>
          <span className="section-meta">{alerts.length} 条</span>
        </div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <ul className="feed">
            {alerts.length === 0 ? <div className="empty">还没有告警。</div> : alerts.map((a) => (
              <li key={a.id}>
                <span className={`feed-dot ${a.severity === "CRITICAL" ? "err" : a.notifiedAt ? "" : "warn"}`} />
                <div>
                  <div className="feed-title">{a.title}</div>
                  <div className="feed-meta">
                    {fmtDate(a.createdAt, true)} · {a.source} · 渠道 {a.channel ?? "—"} · {a.notifiedAt ? "已投递" : "待路由"}
                    <form method="post" action="/api/alerts" style={{display:"inline",marginLeft:8}}><input type="hidden" name="id" value={a.id}/><input type="hidden" name="op" value="ack"/><button className="btn" type="submit">ack</button></form>
                    <form method="post" action="/api/alerts" style={{display:"inline",marginLeft:4}}><input type="hidden" name="id" value={a.id}/><input type="hidden" name="op" value="resolve"/><button className="btn" type="submit">resolve</button></form>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="footer">Harbor Control · MonitorChannel / MonitorRule / Alert · daemon 每 15 分钟路由</div>
    </main>
  );
}
