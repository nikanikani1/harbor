/**
 * Harbor 常驻 worker：调度 + 心跳 + 失败通知。
 * - 每 30s 心跳写入 Runner 表
 * - 每 20s 检查 Task.nextRunAt，到点执行对应 runner
 * - 任务失败 → 飞书通知
 * 用法：node worker/daemon.mjs
 */
import fs from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { sendFeishu } from "./notify.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* 可选 */
}

const prisma = new PrismaClient();
const TICK_MS = 20000;
const HEARTBEAT_MS = 30000;
const RUNNERS = {
  http_check: { file: "worker/check.mjs", args: [], selfRecorded: true },
  regression: { file: "worker/regression-task.mjs", args: [], selfRecorded: false },
  gsc_pull: { file: "worker/gsc-task.mjs", args: [], selfRecorded: false },
  standards_check: { file: "worker/standards-check.mjs", args: [], selfRecorded: false },
  alert_dispatch: { file: "worker/alert-router.mjs", args: [], selfRecorded: false },
  review_pack: { file: "worker/review-pack.mjs", args: [], selfRecorded: false },
  db_backup: { file: "worker/backup-db.mjs", args: [], selfRecorded: false },
  harbor_selftest: { file: "worker/harbor-check.mjs", args: [], selfRecorded: false },
  context_backup: { file: "worker/backup-context.mjs", args: [], selfRecorded: false },
  backlink_sync: { file: "worker/sync-backlinks.mjs", args: [], selfRecorded: false },
  review_dispatch: { file: "worker/review-dispatch.mjs", args: [], selfRecorded: false },
  daily_audit: { file: "worker/daily-audit.mjs", args: [], selfRecorded: false },
  backup_verify: { file: "worker/backup-verify.mjs", args: [], selfRecorded: false },
  channel_probe: { file: "worker/channel-probe.mjs", args: [], selfRecorded: false },
};

let running = false;
let stopping = false;

function log(...args) {
  const line = `${new Date().toISOString()} ${args.join(" ")}`;
  console.log(line);
  try {
    const dir = path.join(ROOT, "logs");
    fs.mkdirSync(dir, { recursive: true });
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
    fs.appendFileSync(path.join(dir, `daemon-${day}.log`), line + "\n");
  } catch {}
}

async function heartbeat() {
  const name = process.env.RUNNER_NAME || "windows-main";
  await prisma.runner.upsert({
    where: { name },
    update: { status: "online", lastHeartbeatAt: new Date(), host: process.env.COMPUTERNAME || null, version: "0.1.0", capabilities: "http,shell,git,deploy" },
    create: { name, status: "online", lastHeartbeatAt: new Date(), host: process.env.COMPUTERNAME || null, version: "0.1.0", capabilities: "http,shell,git,deploy" },
  });
}

function runScript(file, args = [], timeoutMs = 600000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, file), ...args], {
      cwd: ROOT,
      env: process.env,
      windowsHide: true,
    });
    let output = "";
    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, output });
    };
    const timer = setTimeout(() => {
      output += `\n[timeout ${Math.round(timeoutMs / 1000)}s]`;
      child.kill("SIGKILL");
      finish(-2);
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      const s = d.toString();
      output += s;
      process.stdout.write(s);
    });
    child.stderr.on("data", (d) => process.stdout.write(d.toString()));
    child.on("close", (code) => finish(code));
    child.on("error", (e) => {
      output += String(e);
      finish(-1);
    });
  });
}

function nextRunFromCron(cron) {
  // 极简 cron：支持 * , */n , a-b , 数字；字段 minute hour dom month dow
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const ranges = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 6],
  ];
  function match(field, value, [min, max]) {
    for (const part of field.split(",")) {
      if (part === "*") return true;
      const step = part.match(/^\*\/(\d+)$/);
      if (step) return (value - min) % Number(step[1]) === 0;
      const range = part.match(/^(\d+)-(\d+)$/);
      if (range) return value >= Number(range[1]) && value <= Number(range[2]);
      if (/^\d+$/.test(part) && Number(part) === value) return true;
    }
    return false;
  }
  const start = new Date();
  start.setSeconds(0, 0);
  for (let i = 1; i <= 60 * 24 * 14; i += 1) {
    const t = new Date(start.getTime() + i * 60000);
    const values = [t.getMinutes(), t.getHours(), t.getDate(), t.getMonth() + 1, t.getDay()];
    if (fields.every((f, idx) => match(f, values[idx], ranges[idx]))) return t;
  }
  return null;
}

async function dueTasks() {
  const now = new Date();
  return prisma.task.findMany({
    where: { enabled: true, OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }] },
  });
}

async function execute(task) {
  const runner = RUNNERS[task.kind];
  if (!runner) {
    log(`[skip] ${task.key}: 暂无执行器（kind=${task.kind}）`);
    await prisma.task.update({ where: { id: task.id }, data: { nextRunAt: nextRunFromCron(task.schedule) } });
    return;
  }

  log(`[run] ${task.key} (${task.kind})`);
  const startedAt = new Date();
  const self = runner.selfRecorded !== false;
  let ownRunId = null;
  await prisma.task.update({
    where: { id: task.id },
    data: { progress: 10, progressNote: `${new Date().toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai" })} 执行中` },
  });
  if (!self) {
    const ownRun = await prisma.taskRun.create({
      data: { taskId: task.id, status: "RUNNING", trigger: "MANUAL", startedAt },
    });
    ownRunId = ownRun.id;
  }
  const attempts = Math.max(1, (task.maxRetries ?? 1) + 1);
  const timeoutMs = Math.max(30, task.timeoutSec ?? 300) * 1000;
  let code = -1;
  let output = "";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const r = await runScript(runner.file, runner.args, timeoutMs);
    code = r.code;
    output = r.output;
    if (code === 0) break;
    log(`[retry ${attempt}/${attempts - 1}] ${task.key} exit=${code}`);
  }
  const nextRunAt = nextRunFromCron(task.schedule);
  await prisma.task.update({
    where: { id: task.id },
    data: {
      progress: 100,
      progressNote: code === 0 ? "上次成功" : `上次失败 (exit ${code})`,
    },
  });

  if (!self && ownRunId) {
    const tail = output.trim().split("\n").slice(-3).join(" ").slice(0, 900);
    await prisma.taskRun.update({
      where: { id: ownRunId },
      data: {
        status: code === 0 ? "SUCCESS" : "FAILED",
        finishedAt: new Date(),
        durationMs: Date.now() - startedAt.getTime(),
        exitCode: code,
        summary: tail,
      },
    });
  }

  const latestRun = await prisma.taskRun.findFirst({
    where: { taskId: task.id },
    orderBy: { startedAt: "desc" },
  });

  await prisma.task.update({
    where: { id: task.id },
    data: { lastRunAt: startedAt, nextRunAt },
  });

  if (code !== 0) {
    const text = [
      `⚠️ Harbor 任务失败：${task.name}`,
      `站点巡检发现异常（exit=${code}）`,
      latestRun?.summary ? `摘要：${latestRun.summary}` : "",
      `时间：${startedAt.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}`,
      "打开工作台查看告警：http://127.0.0.1:4400",
    ]
      .filter(Boolean)
      .join("\n");
    await sendFeishu(text);
  } else {
    log(`[ok] ${task.key} ${latestRun?.summary ?? ""}`);
  }
}

async function tick() {
  if (running || stopping) return;
  running = true;
  try {
    const tasks = await dueTasks();
    for (const task of tasks) {
      if (stopping) break;
      await execute(task);
    }
  } catch (e) {
    log("[error]", e.message);
  } finally {
    running = false;
  }
}

async function main() {
  log("Harbor worker daemon starting…");
  const stale = await prisma.taskRun.updateMany({
    where: { status: "RUNNING", startedAt: { lt: new Date(Date.now() - 30 * 60000) } },
    data: { status: "FAILED", finishedAt: new Date(), summary: "stale RUNNING cleaned on daemon startup" },
  });
  if (stale.count) log(`cleaned ${stale.count} stale RUNNING task runs`);
  try {
    const dir = path.join(ROOT, "logs");
    const cutoff = new Date(Date.now() - 8 * 86400000);
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (!/^daemon-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
        const p = path.join(dir, f);
        if (fs.statSync(p).mtime < cutoff) fs.unlinkSync(p);
      }
    }
  } catch {}
  await heartbeat();
  setInterval(() => heartbeat().catch((e) => log("heartbeat error", e.message)), HEARTBEAT_MS);
  setInterval(tick, TICK_MS);
  await tick();
  log("daemon ready; Ctrl+C to stop");
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    stopping = true;
    log("stopping…");
    await prisma.runner.updateMany({ where: { name: process.env.RUNNER_NAME || "windows-main" }, data: { status: "offline" } });
    await prisma.$disconnect();
    process.exit(0);
  });
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
