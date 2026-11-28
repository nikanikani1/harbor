import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ARCHETYPE_LABEL, Section, Strip, fmtDate } from "@/lib/ui";

export const dynamic = "force-dynamic";

export default async function GovernancePage() {
  const sites = await prisma.site.findMany({
    include: { codebase: true, domains: true },
    orderBy: { slug: "asc" },
  });
  const codebases = await prisma.codebase.findMany({ orderBy: { slug: "asc" } });
  const domains = await prisma.domain.findMany();
  const [standardChecks, repoStandards] = await Promise.all([
    prisma.standardCheck.findMany({ orderBy: { checkedAt: "desc" }, take: 300 }),
    prisma.repoStandard.findMany({ where: { enabled: true } }),
  ]);
  const latestChecks = new Map<string, (typeof standardChecks)[number]>();
  for (const c of standardChecks) {
    const k = `${c.repo}|${c.standardKey}`;
    if (!latestChecks.has(k)) latestChecks.set(k, c);
  }
  const stdRows = [...latestChecks.values()];
  const stdTotals = stdRows.reduce(
    (a, c) => {
      a[c.status] = (a[c.status] ?? 0) + 1;
      return a;
    },
    { pass: 0, warn: 0, fail: 0 } as Record<string, number>
  );
  const stdAt = standardChecks[0]?.checkedAt ?? null;
  const stdName = new Map(repoStandards.map((s) => [s.key, s.name]));
  const stdRepos = ["sites-static", "paid-tools", "contract-site", "movers"].filter((r) => stdRows.some((c) => c.repo === r));

  const noRemote = codebases.filter((c) => !c.remoteUrl);
  const otherCf = domains.filter((d) => d.cfAccount === "other");
  const missingExpiry = domains.filter((d) => !d.expiresAt);
  const noAutoRenew = domains.filter((d) => !d.autoRenew);
  const sitesByCodebase = new Map<string, number>();
  for (const s of sites) {
    if (s.codebaseId) sitesByCodebase.set(s.codebaseId, (sitesByCodebase.get(s.codebaseId) ?? 0) + 1);
  }

  const gaps: { title: string; detail: string; tone: "err" | "warn" | "info" }[] = [];
  for (const c of noRemote) gaps.push({ title: `仓库无 remote：${c.name}`, detail: `${c.repoPath} 没有异地备份，机器坏了就没了`, tone: "err" });
  for (const d of otherCf) gaps.push({ title: `Cloudflare 账号不一致：${d.fqdn}`, detail: "zone 在另一个 Cloudflare 账号（状态 moved），当前账号只能看不能改；域名本身仍在 Cloudflare 后面", tone: "warn" });
  if (missingExpiry.length) gaps.push({ title: `${missingExpiry.length} 个域名缺到期记录`, detail: missingExpiry.map((d) => d.fqdn).join(", "), tone: "warn" });
  if (noAutoRenew.length) gaps.push({ title: `${noAutoRenew.length} 个域名自动续费未开启`, detail: "到期前忘续费 = 站点直接归零；建议在 Dynadot 全部开启 auto-renew + 到期前 60 天提醒", tone: "warn" });
  const contract = codebases.find((c) => c.slug === "contract-site");
  if (contract && contract.remoteUrl?.includes("station-sites")) {
    gaps.push({ title: "仓库命名不一致：contract-site → station-sites", detail: "本地目录叫 contract-site，remote 指向 nikanikani1/station-sites；建议统一命名或加说明", tone: "info" });
  }

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">治理 · 仓库 / 托管 / DNS</div>
          <h1>10 个站，4 套代码，10 个 Cloudflare 域名</h1>
          <div className="page-sub">
            一个站一个仓库不是目标——可维护才是。这一页回答：每个站从哪份代码来、部署到哪、DNS 在哪个账号、哪里没有备份。
          </div>
        </div>
        <div className="head-actions">
          <Link className="btn" href="/sites">
            站点清单
          </Link>
        </div>
      </div>

      <Strip
        items={[
          { num: sites.length, small: "个", label: "站点" },
          { num: codebases.length, small: "套", label: "代码仓库" },
          { num: domains.length, small: "个", label: "域名" },
          { num: otherCf.length, small: "个", label: "其他 CF 账号", tone: otherCf.length ? "buoy" : "" },
          { num: noRemote.length, small: "个", label: "无异地备份", tone: noRemote.length ? "err" : "" },
          { num: missingExpiry.length, small: "个", label: "缺到期记录", tone: missingExpiry.length ? "err" : "" },
        ]}
      />

      <Section title="代码仓库" sub="一个仓库可承载多个站" meta={`${codebases.length} 套`}>
        <table className="ledger">
          <thead>
            <tr>
              <th>仓库</th>
              <th>本地路径</th>
              <th>remote / 分支</th>
              <th>承载站点</th>
              <th>部署方式</th>
              <th>备份</th>
            </tr>
          </thead>
          <tbody>
            {codebases.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="site-cell">
                    <b>{c.name}</b>
                    <span>{c.slug}</span>
                  </div>
                </td>
                <td className="st idle" style={{ fontSize: 10.5 }}>
                  {c.repoPath}
                </td>
                <td className="st idle" style={{ fontSize: 10.5 }}>
                  {c.remoteUrl ?? "无 remote"} {c.branch ? `· ${c.branch}` : ""}
                </td>
                <td className="num">{sitesByCodebase.get(c.id) ?? 0}</td>
                <td className="st idle" style={{ fontSize: 10.5 }}>
                  {c.deployMethod ?? "—"}
                </td>
                <td>{c.remoteUrl ? <span className="st ok"><i />有</span> : <span className="st err"><i />无</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="站点 → 仓库 → 域名映射" meta="治理主表">
        <table className="ledger">
          <thead>
            <tr>
              <th>站点</th>
              <th>站型</th>
              <th>代码仓库</th>
              <th>托管 / 部署</th>
              <th>域名</th>
              <th>CF 账号</th>
              <th>到期</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => {
              const d = s.domains[0];
              return (
                <tr key={s.id}>
                  <td>
                    <div className="site-cell">
                      <b>{s.name}</b>
                      <span>{s.slug}</span>
                    </div>
                  </td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {ARCHETYPE_LABEL[s.archetype] ?? s.archetype}
                  </td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {s.codebase?.slug ?? "—"}
                  </td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {s.hosting ?? "—"} / {s.codebase?.deployMethod ?? "—"}
                  </td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {d?.fqdn ?? s.primaryDomain ?? "—"}
                  </td>
                  <td>
                    {d?.cfAccount === "current" ? (
                      <span className="st ok"><i />当前账号</span>
                    ) : d?.cfAccount === "other" ? (
                      <span className="st warn"><i />其他账号</span>
                    ) : (
                      <span className="st idle"><i />未登记</span>
                    )}
                  </td>
                  <td className="st idle" style={{ fontSize: 10.5 }}>
                    {d?.expiresAt ? fmtDate(d.expiresAt) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="治理缺口" sub="按优先级" meta={`${gaps.length} 项`}>
        {gaps.length === 0 ? (
          <div className="empty">没有发现缺口。</div>
        ) : (
          gaps.map((g, i) => (
            <div key={i} className={`alert ${g.tone === "err" ? "" : g.tone === "warn" ? "warn" : "info"}`}>
              <div className="t">{g.title}</div>
              <div className="d">{g.detail}</div>
            </div>
          ))
        )}
        <div className="empty" style={{ marginTop: 10 }}>
          规则：一个仓库可以承载多个站；但每个站必须有「仓库 + 部署方式 + DNS 账号 + 到期日」四项登记。新增站先登记再上线。
        </div>
      </Section>

      <Section
        title="仓库标准检查"
        sub="warn-only：只暴露，不阻断 push/部署；每次运行写入 StandardCheck"
        meta={stdRows.length ? `${stdTotals.pass} pass / ${stdTotals.warn} warn / ${stdTotals.fail} fail · ${stdAt ? fmtDate(stdAt, true) : ""}` : "未运行"}
      >
        {stdRows.length === 0 ? (
          <div className="empty">
            还没跑过检查。运行 <span className="code">node worker/standards-check.mjs</span>，或等每日 11:00 任务。
          </div>
        ) : (
          <>
            <table className="ledger">
              <thead>
                <tr>
                  <th>仓库</th>
                  <th>规则</th>
                  <th>结果</th>
                  <th>详情</th>
                </tr>
              </thead>
              <tbody>
                {stdRepos.map((repo) =>
                  stdRows
                    .filter((c) => c.repo === repo)
                    .map((c, i) => (
                      <tr key={c.id}>
                        <td className="tiny">{i === 0 ? repo : ""}</td>
                        <td className="tiny">{stdName.get(c.standardKey) ?? c.standardKey}</td>
                        <td>
                          <span className={`tag ${c.status === "fail" ? "err" : c.status === "warn" ? "buoy" : ""}`}>{c.status}</span>
                        </td>
                        <td className="tiny" style={{ maxWidth: 360 }}>{c.detail ?? ""}</td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
            <div className="empty" style={{ marginTop: 10 }}>
              规则来源：PIPELINE.md 的 Definition of Done。当前 {stdTotals.fail} fail；warn 项作为改进清单，不阻断。
            </div>
          </>
        )}
      </Section>

      <div className="footer">Harbor V0 · 治理视图 · 数据来自 Site / Codebase / Domain / RepoStandard / StandardCheck</div>
    </main>
  );
}
