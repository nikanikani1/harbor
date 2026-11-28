import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Dot, Section, Strip, fmtDate, timeAgo } from "@/lib/ui";

export const dynamic = "force-dynamic";

const HUMAN_SCHEDULE: Record<string, string> = {
  "0 8 * * *": "每日 08:00",
  "0 9 * * *": "每日 09:00",
  "*/5 * * * *": "每 5 分钟",
  "0 22 * * *": "每日 22:00",
  "0 12 * * 3": "周三 12:00",
  "0 21 * * 0": "周日 21:00",
  "30 7 * * *": "每日 07:30",
  "0 9 * * 1": "周一 09:00",
  "30 10 * * *": "每日 10:30",
  "*/2 * * * *": "每 2 分钟",
};

export default async function TasksPage() {
  const [tasksRaw, runs] = await Promise.all([
    prisma.task.findMany({ orderBy: { key: "asc" } }),
    prisma.taskRun.findMany({ include: { task: true }, orderBy: { startedAt: "desc" }, take: 20 }),
  ]);
  const tasks = [...tasksRaw].sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.key.localeCompare(b.key));

  const enabled = tasks.filter((t) => t.enabled).length;
  const disabled = tasks.length - enabled;

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <div className="kicker">任务 · 调度注册中心</div>
          <h1>1 个在跑，{disabled} 个待接管</h1>
          <div className="page-sub">
            这里最终接管全部 Windows 计划任务与 GitHub Actions：何时跑、跑没跑、失败怎么办、有没有重、要不要叫人。
            V0 先把状态照亮——停用的任务也要有记录，而不是「文档里以为在跑」。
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
          { num: tasks.length, small: "个", label: "登记任务" },
          { num: enabled, small: "个", label: "启用中" },
          { num: disabled, small: "个", label: "停用/待接管", tone: disabled > 0 ? "buoy" : "" },
          { num: runs.length, small: "条", label: "最近运行记录" },
          { num: runs[0] ? timeAgo(runs[0].startedAt) : "—", small: "", label: "最近一次运行" },
        ]}
      />

      <Section title="任务清单" sub="V0：只有 site_health 真正可执行" meta="失败会创建 Alert">
        <table className="ledger">
          <thead>
            <tr>
              <th>任务</th>
              <th>计划</th>
              <th>状态</th>
              <th>上次运行</th>
              <th>下次</th>
              <th>类型</th>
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
                <td className="st idle" style={{ fontSize: 11 }}>
                  {HUMAN_SCHEDULE[t.schedule] ?? t.schedule}
                  <div style={{ fontSize: 9.5, color: "var(--faint)" }}>{t.schedule}</div>
                </td>
                <td>
                  {t.enabled ? (
                    <span className="st ok">
                      <i />
                      启用
                    </span>
                  ) : (
                    <span className="st idle">
                      <i />
                      停用
                    </span>
                  )}
                </td>
                <td className="st idle" style={{ fontSize: 11 }}>
                  {t.lastRunAt ? `${fmtDate(t.lastRunAt, true)}（${timeAgo(t.lastRunAt)}）` : "从未"}
                </td>
                <td className="st idle" style={{ fontSize: 11 }}>
                  {t.nextRunAt ? fmtDate(t.nextRunAt, true) : "—"}
                </td>
                <td className="st idle" style={{ fontSize: 11 }}>
                  {t.kind}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="最近运行" sub="TaskRun 追加，不覆盖" meta="最多 20 条">
        <table className="ledger">
          <thead>
            <tr>
              <th>开始</th>
              <th>任务</th>
              <th>结果</th>
              <th className="num">耗时</th>
              <th>触发</th>
              <th>摘要</th>
            </tr>
          </thead>
          <tbody>
            {runs.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty">
                  还没有运行记录。运行 <span className="code">node worker/check.mjs</span> 生成第一条。
                </td>
              </tr>
            ) : (
              runs.map((r) => (
                <tr key={r.id}>
                  <td className="st idle" style={{ fontSize: 11 }}>
                    {fmtDate(r.startedAt, true)}
                  </td>
                  <td>{r.task.name}</td>
                  <td>
                    <Dot ok={r.status === "SUCCESS"} label={r.status} />
                  </td>
                  <td className="num">{r.durationMs != null ? `${(r.durationMs / 1000).toFixed(1)}s` : "—"}</td>
                  <td className="st idle" style={{ fontSize: 11 }}>
                    {r.trigger}
                  </td>
                  <td className="st idle" style={{ fontSize: 11 }}>
                    {r.summary ?? r.error ?? ""}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Section>

      <div className="footer">
        Harbor V0 · 任务引擎骨架 · 下一步：Windows 服务常驻 + cron 解析 + 失败飞书告警
      </div>
    </main>
  );
}
