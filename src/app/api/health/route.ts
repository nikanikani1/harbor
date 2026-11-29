import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const checks: Record<string, { ok: boolean; detail: string }> = {};
  try {
    const [sites, changes, tasks] = await Promise.all([prisma.site.count(), prisma.changeLog.count(), prisma.task.count()]);
    checks.db = { ok: sites === 10, detail: `sites=${sites} changes=${changes} tasks=${tasks}` };
  } catch (e) {
    checks.db = { ok: false, detail: String(e).slice(0, 120) };
  }
  try {
    const runner = await prisma.runner.findFirst({ orderBy: { lastHeartbeatAt: "desc" } });
    const age = runner?.lastHeartbeatAt ? Date.now() - runner.lastHeartbeatAt.getTime() : Infinity;
    checks.daemon = { ok: age < 180000, detail: runner ? `${Math.round(age / 1000)}s ago` : "no heartbeat" };
  } catch (e) {
    checks.daemon = { ok: false, detail: String(e).slice(0, 120) };
  }
  try {
    const dir = path.resolve(process.cwd(), "..", "_backups", "harbor-db");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".db")).sort();
    const latest = files[files.length - 1];
    const age = latest ? Date.now() - fs.statSync(path.join(dir, latest)).mtimeMs : Infinity;
    checks.backup = { ok: age < 26 * 3600000, detail: latest ? `${latest} (${Math.round(age / 3600000)}h)` : "none" };
  } catch (e) {
    checks.backup = { ok: false, detail: String(e).slice(0, 120) };
  }
  try {
    const p = path.resolve(process.cwd(), "data", "selftest-report.json");
    if (fs.existsSync(p)) {
      const r = JSON.parse(fs.readFileSync(p, "utf8"));
      checks.selftest = { ok: r.failed === 0, detail: `${r.passed} pass / ${r.failed} fail` };
    } else {
      checks.selftest = { ok: false, detail: "no report" };
    }
  } catch (e) {
    checks.selftest = { ok: false, detail: String(e).slice(0, 120) };
  }
  const ok = Object.values(checks).every((c) => c.ok);
  return NextResponse.json({ ok, at: new Date().toISOString(), checks }, { status: ok ? 200 : 503 });
}
