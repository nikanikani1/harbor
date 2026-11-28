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
      profile: true,
      techStacks: { orderBy: [{ layer: "asc" }, { name: "asc" }] },
      changes: { orderBy: { occurredAt: "desc" }, take: 15 },
      reviewEffects: { orderBy: { observedAt: "desc" }, take: 10 },
      timeline: { orderBy: { at: "desc" }, take: 12 },
    },
  });
  if (!site) notFound();

  const [credentials, tasks, latestMetric, topQueries, deployments] = await Promise.all([
    prisma.credential.findMany({
      where: { OR: [{ siteId: site.id }, { siteId: null }] },
      orderBy: [{ service: "asc" }, { label: "asc" }],
    }),
    prisma.task.findMany({
      where: { OR: [{ siteId: site.id }, { visibility: "shared" }] },
      orderBy: { key: "asc" },
    }),
    prisma.siteMetricDaily.findFirst({
      where: { siteId: site.id },
      orderBy: { date: "desc" },
    }),
    prisma.gscQueryDaily.findMany({
      where: { siteId: site.id },
      orderBy: [{ impressions: "desc" }],
      take: 5,
    }),
    prisma.deployment.findMany({
      where: { siteId: site.id },
      orderBy: { deployedAt: "desc" },
      take: 8,
    }),
  ]);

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
        <Section title="站点档案" meta="最初的想法 / 营收 / 退出">
          {!site.profile ? (
            <div className="empty">还没有档案。</div>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              <li className="kv">
                <span className="k">想法</span>
                <span className="v" style={{ maxWidth: 300, textAlign: "left" }}>{site.profile.idea ?? "—"}</span>
              </li>
              <li className="kv">
                <span className="k">受众</span>
                <span className="v">{site.profile.audience ?? "—"}</span>
              </li>
              <li className="kv">
                <span className="k">营收路径</span>
                <span className="v" style={{ maxWidth: 300, textAlign: "left" }}>{site.profile.revenuePath ?? "—"}</span>
              </li>
              <li className="kv">
                <span className="k">退出</span>
                <span className="v" style={{ maxWidth: 300, textAlign: "left" }}>{site.profile.exitPlan ?? "—"}</span>
              </li>
              <li className="kv">
                <span className="k">当前阶段</span>
                <span className="v" style={{ maxWidth: 300, textAlign: "left" }}>{site.profile.currentStage ?? "—"}</span>
              </li>
            </ul>
          )}
        </Section>

        <Section title="账号与密钥引用" meta={`${credentials.length} 条（只存引用）`}>
          <table className="ledger">
            <thead>
              <tr>
                <th>服务</th>
                <th>引用</th>
                <th>额度</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {credentials.map((c) => (
                <tr key={c.id}>
                  <td className="tiny">{c.service} · {c.label}</td>
                  <td className="st idle" style={{ fontSize: 10 }}>
                    {c.credentialRef ?? "—"}
                  </td>
                  <td className="tiny">{c.quotaUnit ? `${c.quotaLimit ?? "—"} ${c.quotaUnit}` : "—"}</td>
                  <td>
                    <span className={`tag ${c.status === "active" ? "" : "err"}`}>{c.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section title="GSC 近 7 天" sub="真实 GSC 数据（浏览器会话拉取，快照日）" meta={latestMetric ? `${fmtDate(latestMetric.date)} · ${latestMetric.source}` : "尚未同步"}>
        {!latestMetric ? (
          <div className="empty">
            还没有 GSC 数据。运行 <span className="code">ego-browser nodejs &lt; tools/gsc-pull-harbor.mjs</span> 后执行
            <span className="code">node worker/gsc-ingest.mjs</span>。
          </div>
        ) : (
          <>
            <div className="grid-2" style={{ marginBottom: 10 }}>
              <div className="kv"><span className="k">曝光</span><span className="v">{latestMetric.impressions?.toLocaleString() ?? "—"}</span></div>
              <div className="kv"><span className="k">点击</span><span className="v">{latestMetric.clicks?.toLocaleString() ?? "—"}</span></div>
              <div className="kv"><span className="k">点击率</span><span className="v">{latestMetric.ctr != null ? `${latestMetric.ctr}%` : "—"}</span></div>
              <div className="kv"><span className="k">平均排名</span><span className="v">{latestMetric.avgPosition ?? "—"}</span></div>
            </div>
            {topQueries.length > 0 ? (
              <table className="ledger">
                <thead><tr><th>查询</th><th className="num">点击</th><th className="num">曝光</th></tr></thead>
                <tbody>
                  {topQueries.map((q) => (
                    <tr key={q.id}>
                      <td className="tiny">{q.query}</td>
                      <td className="num">{q.clicks}</td>
                      <td className="num">{q.impressions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </>
        )}
      </Section>

      <Section title="技术栈" sub="分层次；换栈保留历史" meta={`${site.techStacks.length} 项`}>
        <table className="ledger">
          <thead>
            <tr>
              <th>层</th>
              <th>技术</th>
              <th>版本</th>
              <th>状态</th>
              <th>自</th>
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            {site.techStacks.map((t) => (
              <tr key={t.id}>
                <td className="tiny">{t.layer}</td>
                <td>{t.name}</td>
                <td className="tiny">{t.version ?? "—"}</td>
                <td>
                  <span className={`tag ${t.status === "active" ? "" : t.status === "deprecated" ? "err" : "buoy"}`}>{t.status}</span>
                </td>
                <td className="tiny">{t.since ? fmtDate(t.since) : "—"}</td>
                <td className="tiny">{t.notes ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="变更时间线" sub="为什么改 / 改前改后" meta={`最近 ${site.changes.length} 条 · 全量见 /changes`}>
        {site.changes.length === 0 ? (
          <div className="empty">还没有变更记录。AI 改完站要执行 tools/log-change.mjs。</div>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {site.changes.map((c) => (
              <li key={c.id} className="kv" style={{ display: "block" }}>
                <div style={{ fontWeight: 600 }}>
                  <span className="tag">{c.type}</span> {c.title}
                </div>
                <div className="st idle" style={{ fontSize: 10.5 }}>
                  {fmtDate(c.occurredAt, true)} · {c.operator} · {c.why ?? ""}
                </div>
                {(c.before || c.after) && (
                  <div className="tiny">
                    {c.before ?? "—"} → {c.after ?? "—"} {c.impact ? `· ${c.impact}` : ""}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="部署记录" sub="最近 8 次；commit 可回滚" meta={`${deployments.length} 条`}>
        {deployments.length === 0 ? (
          <div className="empty">还没有部署记录。</div>
        ) : (
          <table className="ledger">
            <thead><tr><th>时间</th><th>Commit</th><th>状态</th><th>说明</th></tr></thead>
            <tbody>
              {deployments.map((d) => (
                <tr key={d.id}>
                  <td className="st idle" style={{ fontSize: 10.5 }}>{fmtDate(d.deployedAt, true)}</td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>{d.commit?.slice(0, 10) ?? "—"}</td>
                  <td><span className={`tag ${d.status === "success" ? "" : "err"}`}>{d.status}</span></td>
                  <td className="tiny" style={{ maxWidth: 360 }}>{d.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="复盘效果" sub="改动 → 观察日 → 数据变化" meta={`${site.reviewEffects.length} 条`}>
        {site.reviewEffects.length === 0 ? (
          <div className="empty">还没有复盘效果记录；复盘页 /reviews 统一查看。</div>
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th>观察日</th>
                <th>指标</th>
                <th className="num">基线</th>
                <th className="num">之后</th>
                <th className="num">变化</th>
                <th>结论</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {site.reviewEffects.map((e) => (
                <tr key={e.id}>
                  <td className="tiny">{fmtDate(e.observedAt)}</td>
                  <td>{e.metric}</td>
                  <td className="num">{e.baseline?.toLocaleString() ?? "—"}</td>
                  <td className="num">{e.after?.toLocaleString() ?? "—"}</td>
                  <td className="num" style={{ color: (e.deltaPct ?? 0) >= 0 ? "var(--green)" : "var(--red)" }}>
                    {e.deltaPct != null ? `${e.deltaPct > 0 ? "+" : ""}${e.deltaPct}%` : "—"}
                  </td>
                  <td className="tiny">{e.verdict}</td>
                  <td className="tiny" style={{ maxWidth: 240 }}>{e.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="任务（公用 + 私有）" sub="公用任务全站共享；私有任务只属于本站" meta={`${tasks.length} 个`}>
        <table className="ledger">
          <thead>
            <tr>
              <th>任务</th>
              <th>可见性</th>
              <th>计划</th>
              <th>进度</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id}>
                <td>
                  <div className="site-cell">
                    <b>{t.name}</b>
                    <span>{t.key}</span>
                  </div>
                </td>
                <td>
                  <span className={`tag ${t.visibility === "shared" ? "" : "buoy"}`}>{t.visibility}</span>
                </td>
                <td className="tiny">{t.schedule}</td>
                <td>
                  <div className="score">
                    <b>{t.progress}%</b>
                    <div className={`bar ${t.progress > 0 && t.progress < 100 ? "buoy" : ""}`}>
                      <span style={{ width: `${t.progress}%` }} />
                    </div>
                  </div>
                </td>
                <td>{t.enabled ? <span className="st ok"><i />启用</span> : <span className="st idle"><i />停用</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
