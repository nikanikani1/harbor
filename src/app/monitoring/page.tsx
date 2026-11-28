import { prisma } from "@/lib/prisma";
import { Section, Strip, fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const [channels, rules, alerts] = await Promise.all([
    prisma.monitorChannel.findMany({ orderBy: { key: "asc" } }),
    prisma.monitorRule.findMany({ orderBy: { category: "asc" } }),
    prisma.alert.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  const byChannel = new Map(channels.map((c) => [c.id, c]));

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">监控 · 系统与功能</div>
          <h1>告警分渠道，不混在一个群</h1>
          <div className="page-sub">
            每个监控项只属于一个渠道；渠道 = 飞书群 + webhook 引用（只存 env 变量名，不存明文）。系统故障、部署回归、SEO、客资、日报各自独立。
          </div>
        </div>
      </div>

      <Strip
        items={[
          { num: channels.length, small: "个", label: "告警渠道" },
          { num: channels.filter((c) => c.enabled).length, small: "个", label: "已启用" },
          { num: rules.length, small: "条", label: "监控规则" },
          { num: rules.filter((r) => r.severity === "critical").length, small: "条", label: "严重级规则", tone: "err" },
        ]}
      />

      <Section title="渠道" sub="群 / webhook / 用途边界" meta="webhook 只显示末 6 位">
        <table className="ledger">
          <thead>
            <tr>
              <th>渠道</th>
              <th>用途边界</th>
              <th>webhook 引用</th>
              <th>严重级别下限</th>
              <th>规则数</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="site-cell">
                    <b>{c.name}</b>
                    <span>{c.key}</span>
                  </div>
                </td>
                <td className="tiny" style={{ maxWidth: 300 }}>
                  {c.purpose ?? "—"}
                </td>
                <td className="st idle" style={{ fontSize: 10.5 }}>
                  {c.webhookRef ?? "—"}
                  {c.webhookMask ? ` · …${c.webhookMask}` : ""}
                </td>
                <td className="tiny">{c.severityMin}</td>
                <td className="num">{rules.filter((r) => r.channelId === c.id).length}</td>
                <td>
                  {c.enabled ? (
                    <span className="st ok">
                      <i />
                      启用
                    </span>
                  ) : (
                    <span className="st idle">
                      <i />
                      待建群
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="监控项 → 渠道映射" sub="一个监控项只路由到一个渠道">
        <table className="ledger">
          <thead>
            <tr>
              <th>监控项</th>
              <th>类别</th>
              <th>站点</th>
              <th>严重级别</th>
              <th>渠道</th>
              <th>触发条件</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id}>
                <td>
                  <div className="site-cell">
                    <b>{r.name}</b>
                    <span>{r.key}</span>
                  </div>
                </td>
                <td className="tiny">{r.category}</td>
                <td className="tiny">{r.siteId ?? "全部"}</td>
                <td>
                  <span className={`tag ${r.severity === "critical" ? "err" : r.severity === "warning" ? "buoy" : ""}`}>{r.severity}</span>
                </td>
                <td className="tiny">{byChannel.get(r.channelId)?.name ?? "—"}</td>
                <td className="tiny" style={{ maxWidth: 260 }}>
                  {r.condition ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="最近告警投递" sub="Alert 是否已按规则送到对应群" meta={`${alerts.length} 条`}>
        <table className="ledger">
          <thead>
            <tr>
              <th>时间</th>
              <th>级别</th>
              <th>告警</th>
              <th>渠道</th>
              <th>投递</th>
            </tr>
          </thead>
          <tbody>
            {alerts.length === 0 ? (
              <tr><td colSpan={5} className="empty">还没有告警。</td></tr>
            ) : alerts.map((a) => (
              <tr key={a.id}>
                <td className="st idle" style={{ fontSize: 10.5 }}>{fmtDate(a.createdAt, true)}</td>
                <td><span className={`tag ${a.severity === "CRITICAL" ? "err" : a.severity === "WARNING" ? "buoy" : ""}`}>{a.severity}</span></td>
                <td className="tiny">{a.title}</td>
                <td className="tiny">{a.channel ?? "—"}</td>
                <td>
                  {a.notifiedAt ? (
                    <span className="st ok"><i />已投递</span>
                  ) : (
                    <span className="st warn"><i />待路由</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <div className="footer">Harbor V0.5 · MonitorChannel / MonitorRule / Alert · 告警由 daemon 每 15 分钟按规则路由；未配置 webhook 的渠道回退到系统群</div>
    </main>
  );
}
