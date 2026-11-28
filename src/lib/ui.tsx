import Link from "next/link";
import type { ReactNode } from "react";

export const ARCHETYPE_LABEL: Record<string, string> = {
  LEADGEN: "客资站",
  PAID_TOOL: "付费工具",
  TOOL: "免费工具",
  CONTENT: "内容站",
  GAME: "游戏站",
};

export const ARCHETYPE_ORDER = ["LEADGEN", "PAID_TOOL", "TOOL", "CONTENT", "GAME"];

export function fmtDate(d: Date | null | undefined, withTime = false) {
  if (!d) return "—";
  const opts: Intl.DateTimeFormatOptions = withTime
    ? { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Shanghai" }
    : { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" };
  return new Intl.DateTimeFormat("zh-CN", opts).format(d);
}

export function timeAgo(d: Date | null | undefined) {
  if (!d) return "从未";
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} 小时前`;
  return `${Math.round(h / 24)} 天前`;
}

export function Dot({ ok, label }: { ok: boolean | null; label?: string }) {
  if (ok === null) return <span className="st idle"><i />—{label ? ` ${label}` : ""}</span>;
  return (
    <span className={ok ? "st ok" : "st err"}>
      <i />
      {label ?? (ok ? "通过" : "失败")}
    </span>
  );
}

export function HealthBar({ value }: { value: number | null }) {
  if (value === null) return <span className="st idle"><i />未巡检</span>;
  const tone = value < 60 ? "err" : value < 90 ? "buoy" : "";
  return (
    <div className="score">
      <b>{value}</b>
      <div className={`bar ${tone}`}>
        <span style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export function Strip({ items }: { items: { num: ReactNode; small?: string; label: string; tone?: string }[] }) {
  return (
    <div className="strip">
      {items.map((i, idx) => (
        <div className="strip-item" key={idx}>
          <div className={`strip-num ${i.tone ?? ""}`}>
            {i.num}
            {i.small ? <small>{i.small}</small> : null}
          </div>
          <div className="strip-label">{i.label}</div>
        </div>
      ))}
    </div>
  );
}

export function Section({
  title,
  sub,
  meta,
  children,
}: {
  title: string;
  sub?: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="section">
      <div className="section-head">
        <h2>
          {title}
          {sub ? <span className="sub">{sub}</span> : null}
        </h2>
        {meta ? <div className="section-meta">{meta}</div> : null}
      </div>
      <div className="section-body">{children}</div>
    </div>
  );
}

export function SiteLink({ slug, name, sub }: { slug: string; name: string; sub: string }) {
  return (
    <Link className="row-link" href={`/sites/${slug}`}>
      <div className="site-cell">
        <b>{name}</b>
        <span>{sub}</span>
      </div>
    </Link>
  );
}
