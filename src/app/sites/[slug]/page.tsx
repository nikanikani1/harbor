import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ARCHETYPE_LABEL, Dot, Section, Strip, fmtDate, timeAgo } from "@/lib/ui";

export const dynamic = "force-dynamic";

const MONETIZATION_LABEL: Record<string, string> = {
  lead_brokerage: "客资转介",
  waffo: "Waffo 按次/订阅",
  adsense_pending: "广告（未接）",
  affiliate_pending: "联盟（待定）",
};

export default async function SiteDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const site = await prisma.site.findUnique({
    where: { slug },
    include: {
      codebase: true,
      domains: true,
      properties: true,
      aliases: true,
      timeline: { orderBy: { at: "desc" }, take: 12 },
    },
  });
  if (!site) notFound();

  const latestRun = await prisma.taskRun.findFirst({
    where: { task: { key: "site_health" } },
    orderBy: { startedAt: "desc" },
  });
  const checks = latestRun
    ? await prisma.healthCheck.findMany({
        where: { siteId: site.id, taskRunId: latestRun.id },
        orderBy: { target: "asc" },
      })
    : [];
  const leads = await prisma.lead.findMany({ where: { siteId: site.id }, orderBy: { receivedAt: "desc" }, take: 5 });

  const passed = checks.filter((c) => c.ok).length;
  const score = checks.length ? Math.round((passed / checks.length) * 100) : null;

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">
            <Link href="/sites">站点</Link> / {site.slug}
          </div>
          <h1>{site.name}</h1>
          <div className="page-sub">
            {site.nameZh ?? ""} · {site.primaryDomain ?? "无域名"} ·{" "}
            {site.codebase ? `${site.codebase.name}（${site.codebase.hosting}）` : "无代码资产"}
          </div>
        </div>
        <div className="head-actions">
          {site.primaryDomain ? (
            <a className="btn" href={`https://${site.primaryDomain}`} target="_blank" rel="noreferrer">
              打开站点
            </a>
          ) : null}
          <Link className="btn primary" href="/">
            返回驾驶舱
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: ARCHETYPE_LABEL[site.archetype] ?? site.archetype, small: "", label: "站型" },
          { num: score ?? "—", small: score !== null ? "/ 100" : "未巡检", label: "健康分", tone: score !== null && score < 60 ? "err" : "" },
          { num: checks.length, small: "项", label: "本次检查" },
          { num: site.status === "PAUSED" ? "暂停" : "在线", small: "", label: "状态" },
          { num: site.aliases.length, small: "个", label: "别名" },
        ]}
      />

      <div className="grid-2">
        <Section title="站点档案" meta="主档字段">
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            <li className="kv">
              <span className="k">域名</span>
              <span className="v">{site.primaryDomain ?? "—"}</span>
            </li>
            <li className="kv">
              <span className="k">代码资产</span>
              <span className="v">{site.repoPath ?? site.codebase?.repoPath ?? "—"}</span>
            </li>
            <li className="kv">
              <span className="k">托管</span>
              <span className="v">{site.hosting ?? "—"}</span>
            </li>
            <li className="kv">
              <span className="k">语言 / 变现</span>
              <span className="v">
                {site.language ?? "—"} · {MONETIZATION_LABEL[site.monetization ?? ""] ?? site.monetization ?? "—"}
              </span>
            </li>
            <li className="kv">
              <span className="k">上线日期</span>
              <span className="v">{fmtDate(site.launchDate)}</span>
            </li>
            <li className="kv">
              <span className="k">别名</span>
              <span className="v">{site.aliases.map((a) => a.alias).join(" / ") || "—"}</span>
            </li>
          </ul>
          {site.notes ? <div className="empty">{site.notes}</div> : null}
        </Section>

        <Section title="域名与属性" meta="GSC / GA4 / 支付 / 表单">
          <table className="ledger">
            <thead>
              <tr>
                <th>类型</th>
                <th>ID</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {site.properties.map((p) => (
                <tr key={p.id}>
                  <td>{p.kind}</td>
                  <td className="st idle" style={{ fontSize: 11 }}>
                    {p.externalId ?? "—"}
                  </td>
                  <td>
                    <Dot ok={p.status === "active"} label={p.status} />
                  </td>
                </tr>
              ))}
              {site.domains.map((d) => (
                <tr key={d.id}>
                  <td>DOMAIN</td>
                  <td className="st idle" style={{ fontSize: 11 }}>
                    {d.fqdn}
                  </td>
                  <td>
                    <span className="tag">{d.expiresAt ? `${d.expiresAt.toISOString().slice(0, 10)} 到期` : "到期未登记"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section
        title="本次巡检"
        sub={latestRun ? `${fmtDate(latestRun.startedAt, true)} · ${timeAgo(latestRun.startedAt)}` : "尚未巡检"}
        meta={latestRun?.summary ?? ""}
      >
        {checks.length === 0 ? (
          <div className="empty">
            没有检查记录。运行 <span className="code">node worker/check.mjs --site={site.slug}</span> 生成。
          </div>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th>检查</th>
                <th>URL</th>
                <th>结果</th>
                <th className="num">耗时</th>
                <th>详情</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.id}>
                  <td>{c.target}</td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {c.url}
                  </td>
                  <td>
                    <Dot ok={c.ok} />
                  </td>
                  <td className="num">{c.latencyMs != null ? `${c.latencyMs}ms` : "—"}</td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {c.detail ?? ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <div className="grid-2">
        <Section title="最近客资" meta={`${leads.length} 条`}>
          {leads.length === 0 ? (
            <div className="empty">暂无客资记录（客资接入在 V1）。</div>
          ) : (
            leads.map((l) => (
              <div key={l.id} className="kv" style={{ display: "block" }}>
                <div style={{ fontWeight: 600 }}>
                  {l.name ?? "匿名"} · {l.status} {l.grade ? `· ${l.grade}` : ""}
                </div>
                <div className="st idle" style={{ fontSize: 11 }}>
                  {l.need ?? ""} {l.district ? `· ${l.district}` : ""} · {fmtDate(l.receivedAt, true)}
                </div>
              </div>
            ))
          )}
        </Section>

        <Section title="时间线" meta="最近 12 条">
          {site.timeline.length === 0 ? (
            <div className="empty">还没有事件；巡检会自动写入。</div>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {site.timeline.map((t) => (
                <li key={t.id} className="kv" style={{ display: "block" }}>
                  <div style={{ fontWeight: 600 }}>{t.title}</div>
                  <div className="st idle" style={{ fontSize: 10.5 }}>
                    {fmtDate(t.at, true)} · {t.summary ?? ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="footer">
        Harbor V0 · 站点详情 · 站型 {site.archetype} · {site.status}
      </div>
    </main>
  );
}
