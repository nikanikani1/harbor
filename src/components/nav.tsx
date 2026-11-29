"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "驾驶舱" },
  { href: "/sites", label: "站点" },
  { href: "/changes", label: "变更" },
  { href: "/backlinks", label: "外链" },
  { href: "/keywords", label: "词库" },
  { href: "/reviews", label: "复盘" },
  { href: "/monitoring", label: "监控" },
  { href: "/governance", label: "治理" },
  { href: "/assets", label: "资产" },
  { href: "/tasks", label: "任务" },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <>
      {items.map((i) => {
        const active = i.href === "/" ? pathname === "/" : pathname.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`nav-link ${active ? "active" : ""}`}>
            {i.label}
          </Link>
        );
      })}
    </>
  );
}
