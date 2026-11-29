import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Section, Strip, fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

const SERVICE_ORDER = ["Cloudflare", "Google", "Waffo", "Replicate", "Neon", "Cloudflare R2", "Semrush", "Dynadot", "GitHub", "Feishu", "DeepSeek"];

export default async function AssetsPage() {
  const [creds, usage, domains, codebases] = await Promise.all([
    prisma.credential.findMany({ orderBy: [{ service: "asc" }, { label: "asc" }] }),
    prisma.apiUsageSnapshot.findMany({ orderBy: { periodStart: "desc" }, take: 30 }),
    prisma.domain.findMany({ include: { site: true }, orderBy: { expiresAt: "asc" } }),
    prisma.codebase.findMany({ include: { sites: true } }),
  ]);
  const usageByCred = new Map<string, typeof usage>();
  for (const u of usage) {
    if (!usageByCred.has(u.credentialId)) usageByCred.set(u.credentialId, []);
    usageByCred.get(u.credentialId)!.push(u);
  }
  const sorted = [...creds].sort((a, b) => SERVICE_ORDER.indexOf(a.service) - SERVICE_ORDER.indexOf(b.service));
  const noExpiry = domains.filter((d) => !d.expiresAt);
  const soon = domains.filter((d) => d.expiresAt && d.expiresAt.getTime() - Date.now() < 90 * 86400000);

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">资产 · 账号 / 密钥引用 / 额度 / 域名</div>
          <h1>每个 key 配在哪、还剩多少额度</h1>
          <div className="page-sub">
            只存引用（env / vault / 浏览器登录态）与额度快照，不存明文。额度接近上限、密钥到期、域名将过期都应变成告警，而不是等出事。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/governance">
            仓库与域名治理
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: creds.length, small: "条", label: "账号/密钥引用" },
          { num: creds.filter((c) => c.status === "active").length, small: "条", label: "已验证" },
          { num: soon.length, small: "个", label: "90 天内到期域名", tone: soon.length ? "buoy" : "" },
          { num: noExpiry.length, small: "个", label: "缺到期日", tone: noExpiry.length ? "err" : "" },
          { num: codebases.length, small: "套", label: "代码资产" },
        ]}
      />

      <Section title="账号与密钥引用" sub="service + 引用位置 + 额度 + 轮换时间" meta="不含明文">
        <table className="ledger">
          <thead>
            <tr>
              <th>服务</th>
              <th>标签</th>
              <th>引用位置</th>
              <th>额度 / 用量</th>
              <th>最近验证</th>
              <th>到期</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((c) => {
              const u = usageByCred.get(c.id)?.[0];
              return (
                <tr key={c.id}>
                  <td className="tiny">{c.service}</td>
                  <td>{c.label}</td>
                  <td className="st idle" style={{ fontSize: 10 }}>{c.credentialRef ?? "—"}</td>
                  <td className="tiny">
                    {c.quotaUnit ? `${c.quotaUsed ?? "?"} / ${c.quotaLimit ?? "?"} ${c.quotaUnit}` : u ? `${u.used} / ${u.limit ?? "?"} ${u.currency ?? ""}` : "—"}
                  </td>
                  <td className="tiny">{c.lastVerifiedAt ? fmtDate(c.lastVerifiedAt) : "—"}</td>
                  <td className="tiny">{c.expiresAt ? fmtDate(c.expiresAt) : "—"}</td>
                  <td>
                    <span className={`tag ${c.status === "active" ? "" : "err"}`}>{c.status}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="额度快照" sub="按月/按次记录，用于预测撞线与成本" meta={`${usage.length} 条`}>
        <table className="ledger">
          <thead><tr><th>周期</th><th>凭证</th><th className="num">已用</th><th className="num">上限</th><th className="num">成本</th><th>备注</th></tr></thead>
          <tbody>
            {usage.map((u) => {
              const cred = creds.find((c) => c.id === u.credentialId);
              return (
                <tr key={u.id}>
                  <td className="tiny">{fmtDate(u.periodStart)} – {fmtDate(u.periodEnd)}</td>
                  <td className="tiny">{cred ? `${cred.service} · ${cred.label}` : u.credentialId}</td>
                  <td className="num">{u.used?.toLocaleString() ?? "—"}</td>
                  <td className="num">{u.limit?.toLocaleString() ?? "—"}</td>
                  <td className="num">{u.cost != null ? `${u.cost} ${u.currency ?? ""}` : "—"}</td>
                  <td className="tiny">{u.note ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="域名到期" sub="到期前 60/30/7 天应告警" meta={`${domains.length} 个`}>
        <table className="ledger">
          <thead><tr><th>域名</th><th>站点</th><th>到期</th><th className="num">剩余</th><th>自动续费</th><th>CF 账号</th></tr></thead>
          <tbody>
            {domains.map((d) => {
              const days = d.expiresAt ? Math.round((d.expiresAt.getTime() - Date.now()) / 86400000) : null;
              return (
                <tr key={d.id}>
                  <td><b>{d.fqdn}</b></td>
                  <td className="tiny">{d.site?.name ?? "—"}</td>
                  <td className="tiny">{d.expiresAt ? fmtDate(d.expiresAt) : "—"}</td>
                  <td className="num" style={{ color: days != null && days < 60 ? "var(--red)" : undefined }}>{days != null ? `${days} 天` : "—"}</td>
                  <td>{d.autoRenew ? <span className="st ok"><i />开</span> : <span className="st err"><i />未开</span>}</td>
                  <td className="tiny">{d.cfAccount ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <div className="footer">Harbor V0.5 · Credential / ApiUsageSnapshot / Domain · 额度与轮换告警待接入 MonitorRule</div>
    </main>
  );
}
