import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";

export const metadata: Metadata = {
  title: "Harbor · 站点工作台",
  description: "10 个站 + 一支 AI 船队的个人运营控制台（V0 控制塔）",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark">H</span>
            <span className="brand-name">HARBOR</span>
            <span className="brand-sub">站点工作台 · 10 站 / 1 人 / 一支 AI 船队</span>
          </div>
          <div className="top-meta">
            <span>V0 控制塔 · SQLite</span>
            <span className="badge">本机 Runner 未连接</span>
          </div>
        </header>
        <div className="navbar">
          <div className="nav-inner">
            <Nav />
          </div>
        </div>
        {children}
      </body>
    </html>
  );
}
