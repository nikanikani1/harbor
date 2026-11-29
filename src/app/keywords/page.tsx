import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function KeywordsPage({ searchParams }: { searchParams: Promise<{ type?: string; status?: string }> }) {
  const sp = await searchParams;
  const type = sp.type;
  const status = sp.status;
  const [rows, all] = await Promise.all([
    prisma.keywordIdea.findMany({
      where: { ...(type ? { type } : {}), ...(status ? { status } : {}) },
      orderBy: [{ volume: "desc" }],
      take: 300,
    }),
    prisma.keywordIdea.findMany(),
  ]);
  const types = [...new Set(all.map((k) => k.type))];
  const statuses = [...new Set(all.map((k) => k.status))];
  const totalVol = all.reduce((n, k) => n + (k.volume ?? 0), 0);

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">词库资产 · 下一站的素材池</div>
          <h1>先有词，再有站</h1>
          <div className="page-sub">
            从 Semrush / GSC / 全网挖到的词先入库，按「可做类型」分类（工具站 / 本地服务 / 内容 / 目录 / AI 工具），再决定做哪个站。
            当前来源为已有 Semrush 导出；后续挖词会持续追加。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/backlinks">外链库</Link>
          <Link className="btn primary" href="/assets">账号与额度</Link>
        </div>
      </div>

      <div className="metric-cards reveal d2">
        <div className="mcard"><div className="lab">词条</div><div className="val">{all.length}</div></div>
        <div className="mcard"><div className="lab">月搜索量合计</div><div className="val">{totalVol.toLocaleString()}</div></div>
        <div className="mcard"><div className="lab">可做类型</div><div className="val">{types.length}</div></div>
        <div className="mcard"><div className="lab">已立项</div><div className="val">{all.filter((k) => k.status !== "IDEA").length}</div></div>
      </div>

      <div className="filters reveal d2">
        <Link className={`filter ${!type ? "on" : ""}`} href="/keywords">全部类型</Link>
        {types.map((t) => (
          <Link key={t} className={`filter ${type === t ? "on" : ""}`} href={`/keywords?type=${t}`}>{t}</Link>
        ))}
      </div>
      <div className="filters reveal d2">
        <Link className={`filter ${!status ? "on" : ""}`} href="/keywords">全部状态</Link>
        {statuses.map((s) => (
          <Link key={s} className={`filter ${status === s ? "on" : ""}`} href={`/keywords?status=${s}`}>{s}</Link>
        ))}
      </div>

      <section className="section reveal d3">
        <div className="section-head"><h2>词表 <span className="sub">按搜索量排序</span></h2><span className="section-meta">最多 300 条</span></div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <table className="ledger">
            <thead><tr><th>关键词</th><th className="num">月搜索量</th><th className="num">KD</th><th>意图</th><th>类型</th><th>状态</th><th>来源</th></tr></thead>
            <tbody>
              {rows.length === 0 ? <tr><td colSpan={7} className="empty">还没有词。</td></tr> : rows.map((k) => (
                <tr key={k.id}>
                  <td className="tiny"><b>{k.phrase}</b></td>
                  <td className="num">{k.volume?.toLocaleString() ?? "—"}</td>
                  <td className="num">{k.kd ?? "—"}</td>
                  <td className="tiny">{k.intent ?? "—"}</td>
                  <td><span className="tag">{k.type}</span></td>
                  <td><span className={`tag ${k.status === "BUILT" ? "" : k.status === "DROPPED" ? "err" : "buoy"}`}>{k.status}</span></td>
                  <td className="tiny">{k.source ?? "—"}{k.account ? ` · ${k.account}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="footer">Harbor Control · KeywordIdea · 导入工具 worker/import-assets.mjs · 下一步：Semrush 全站挖词 + 分类</div>
    </main>
  );
}
