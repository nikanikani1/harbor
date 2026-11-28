import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ARCHETYPE_LABEL, ARCHETYPE_ORDER, Section, SiteLink, Strip } from "@/lib/ui";

export const dynamic = "force-dynamic";

export default async function SitesPage() {
  const sites = await prisma.site.findMany({
    include: { codebase: true, domains: true, properties: true, aliases: true },
    orderBy: { slug: "asc" },
  });
  const domains = await prisma.domain.findMany();
  const missing = domains.filter((d) => !d.expiresAt).length;

  const groups = ARCHETYPE_ORDER.map((a) => ({
    archetype: a,
    label: ARCHETYPE_LABEL[a] ?? a,
    items: sites.filter((s) => s.archetype === a),
  })).filter((g) => g.items.length > 0);

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">站点 · 主档</div>
          <h1>10 个站，4 套代码资产</h1>
          <div className="page-sub">
            站名、域名、仓库、别名、GSC/GA4/支付属性都要能对上。这一页是后续所有运营对象的归属维度：复盘、外链、客资、上线都挂在这里。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/">
            返回驾驶舱
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: sites.length, small: "个", label: "站点" },
          { num: new Set(sites.map((s) => s.codebaseId)).size, small: "套", label: "代码资产" },
          { num: domains.length, small: "个", label: "域名", tone: missing > 0 ? "err" : "" },
          { num: missing, small: "个", label: "缺到期记录", tone: missing > 0 ? "err" : "" },
          { num: sites.filter((s) => s.status === "PAUSED").length, small: "个", label: "暂停中" },
        ]}
      />

      {groups.map((g) => (
        <Section key={g.archetype} title={g.label} sub={`${g.items.length} 站`} meta="点击站名进入详情">
          <table className="ledger">
            <thead>
              <tr>
                <th>站点</th>
                <th>域名</th>
                <th>代码资产</th>
                <th>变现</th>
                <th>GSC / GA4</th>
                <th>域名到期</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {g.items.map((s) => {
                const gsc = s.properties.find((p) => p.kind === "GSC");
                const ga4 = s.properties.find((p) => p.kind === "GA4");
                const domain = s.domains[0];
                return (
                  <tr key={s.id}>
                    <td>
                      <SiteLink slug={s.slug} name={s.name} sub={s.nameZh ?? s.slug} />
                    </td>
                    <td className="st idle" style={{ fontSize: 11 }}>
                      {s.primaryDomain ?? "—"}
                    </td>
                    <td style={{ fontSize: 11 }}>
                      {s.codebase ? (
                        <>
                          {s.codebase.name}
                          <div className="st idle" style={{ fontSize: 10 }}>
                            {s.codebase.hosting}
                          </div>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={{ fontSize: 11 }}>{s.monetization ?? "—"}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        <span className={`tag ${gsc?.status === "active" ? "" : "err"}`}>GSC</span>
                        <span className={`tag ${ga4?.status === "active" ? "" : ga4?.status === "missing" ? "err" : "buoy"}`}>
                          {ga4?.status === "missing" ? "GA4 缺" : ga4?.status === "degraded" ? "GA4 降级" : "GA4"}
                        </span>
                      </div>
                    </td>
                    <td className="st idle" style={{ fontSize: 11 }}>
                      {domain?.expiresAt ? `${domain.expiresAt.toISOString().slice(0, 10)}` : <span className="tag err">未登记</span>}
                    </td>
                    <td>
                      {s.status === "PAUSED" ? (
                        <span className="st idle">
                          <i />
                          已暂停
                        </span>
                      ) : (
                        <span className="st ok">
                          <i />
                          在线
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
      ))}

      <div className="footer">Harbor V0 · 站点主档（SQLite）· 数据来自 data/seed.json，可重复 upsert</div>
    </main>
  );
}
