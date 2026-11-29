import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  IDEA: "立项",
  DOMAIN_PENDING: "待买域名",
  DOMAIN_READY: "域名已给",
  BUILDING: "建站中",
  LIVE: "已上线",
};

export default async function NewSitePage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const sp = await searchParams;
  const [intakes, sites] = await Promise.all([
    prisma.siteIntake.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.site.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const bySite = new Map(sites.map((s) => [s.id, s]));

  return (
    <main className="container">
      <div className="page-head reveal d1">
        <div>
          <div className="kicker">新建站 · 立项 → 域名 → 建站 → 验收</div>
          <h1>你只需要给一个想法</h1>
          <div className="page-sub">
            立项由你口述；域名由我建议、你购买后把域名给我；之后仓库、技术栈、DNS、页面、表单/支付、GSC、监控、回归与验收都由 AI 执行，结果全部回写 Harbor。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/sites">站点清单</Link>
          <Link className="btn primary" href="/reviews">复盘</Link>
        </div>
      </div>

      {sp.created ? <div className="alert warn" style={{ marginTop: 14 }}><div className="t">立项已登记</div><div className="d">下一步：AI 会给出域名建议；你购买后把域名发给 AI，即可进入建站流水线。</div></div> : null}

      <div className="grid-2 reveal d2">
        <section className="section" style={{ marginTop: 20 }}>
          <div className="section-head"><h2>立项表 <span className="sub">一次只填你能回答的</span></h2></div>
          <form method="post" action="/api/intake" className="panel pad" style={{ display: "grid", gap: 10, marginTop: 10 }}>
            <label className="tiny">想法（必填）<input name="idea" required placeholder="例如：AI 简历检查工具，帮求职者找致命错误" className="code" style={{ display: "block", width: "100%", padding: 8, marginTop: 4, fontFamily: "var(--font-sans)" }} /></label>
            <label className="tiny">目标用户<input name="audience" placeholder="求职者 / 应届生 / 转行" className="code" style={{ display: "block", width: "100%", padding: 8, marginTop: 4, fontFamily: "var(--font-sans)" }} /></label>
            <label className="tiny">解决什么问题<input name="problem" placeholder="简历被筛掉却不知道原因" className="code" style={{ display: "block", width: "100%", padding: 8, marginTop: 4, fontFamily: "var(--font-sans)" }} /></label>
            <label className="tiny">怎么赚钱<input name="revenuePath" placeholder="按次付费 / 订阅 / 广告 / 客资转介" className="code" style={{ display: "block", width: "100%", padding: 8, marginTop: 4, fontFamily: "var(--font-sans)" }} /></label>
            <label className="tiny">最后卖给谁 / 怎么退出<input name="exitPlan" placeholder="卖给招聘平台 / 并入工具矩阵" className="code" style={{ display: "block", width: "100%", padding: 8, marginTop: 4, fontFamily: "var(--font-sans)" }} /></label>
            <label className="tiny">已有备选域名（可不填）<input name="suggestedDomains" placeholder="resumefix.com, cvcheck.io" className="code" style={{ display: "block", width: "100%", padding: 8, marginTop: 4, fontFamily: "var(--font-sans)" }} /></label>
            <button className="btn primary" type="submit" style={{ justifySelf: "start", marginTop: 4 }}>提交立项</button>
          </form>
        </section>

        <section className="section" style={{ marginTop: 20 }}>
          <div className="section-head"><h2>流程</h2></div>
          <div className="panel pad">
            <div className="channel-row"><span className="channel-name">1 · 立项</span><span className="channel-key">你口述 / 填表</span></div>
            <div className="channel-row"><span className="channel-name">2 · 域名建议</span><span className="channel-key">AI 查可用性 + 价格</span></div>
            <div className="channel-row"><span className="channel-name">3 · 你购买域名</span><span className="channel-key">把域名发给 AI</span></div>
            <div className="channel-row"><span className="channel-name">4 · 建站</span><span className="channel-key">仓库/栈/页面/表单/支付</span></div>
            <div className="channel-row"><span className="channel-name">5 · 验收</span><span className="channel-key">前端/后端/SEO/监控全流程</span></div>
            <div className="empty" style={{ marginTop: 10 }}>
              域名给到后，AI 用 <span className="code">node tools/onboard-site.mjs --intake=&lt;id&gt; --domain=...</span> 建站并自动挂巡检/回归/GSC/复盘。
            </div>
          </div>
        </section>
      </div>

      <section className="section reveal d3">
        <div className="section-head"><h2>立项队列</h2><span className="section-meta">{intakes.length} 条</span></div>
        <div className="panel pad" style={{ marginTop: 10 }}>
          <table className="ledger">
            <thead><tr><th>想法</th><th>状态</th><th>域名</th><th>创建</th><th>站点</th></tr></thead>
            <tbody>
              {intakes.length === 0 ? <tr><td colSpan={5} className="empty">还没有立项。</td></tr> : intakes.map((x) => (
                <tr key={x.id}>
                  <td className="tiny"><b>{x.idea}</b><div className="tiny">{x.revenuePath ?? ""}</div></td>
                  <td><span className="tag buoy">{STATUS_LABEL[x.status] ?? x.status}</span></td>
                  <td className="tiny">{x.chosenDomain ?? x.suggestedDomains ?? "—"}</td>
                  <td className="tiny">{fmtDate(x.createdAt)}</td>
                  <td className="tiny">{x.siteId ? <Link href={`/sites/${bySite.get(x.siteId)?.slug ?? ""}`}>{bySite.get(x.siteId)?.name ?? "查看"}</Link> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="footer">Harbor Control · SiteIntake · 立项后 AI 负责域名建议与全流程建设/验收</div>
    </main>
  );
}
