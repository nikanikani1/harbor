/**
 * 定时任务包装：GSC 拉取（ego-browser）→ 入库（gsc-ingest）。
 * 供 daemon 以 kind=gsc_pull 调用；也可手动 node worker/gsc-task.mjs。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const pullScript = fs.readFileSync(path.join(ROOT, "tools", "gsc-pull-harbor.mjs"), "utf8");
const egoCmd = "C:\\Users\\ht\\bin\\ego-browser.cmd";

const pull = spawnSync("C:\\Windows\\System32\\cmd.exe", ["/d", "/s", "/c", `${egoCmd} nodejs`], {
  cwd: ROOT,
  input: pullScript,
  encoding: "utf8",
  timeout: 600000,
  maxBuffer: 8 * 1024 * 1024,
});
if (pull.stdout) console.log(pull.stdout.trim());
if (pull.stderr) console.error(pull.stderr.trim());
if (pull.status !== 0) {
  console.error(`[gsc-task] pull failed exit=${pull.status}`);
  process.exit(1);
}

const ingest = spawnSync(process.execPath, [path.join(ROOT, "worker", "gsc-ingest.mjs")], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: 180000,
});
if (ingest.stdout) console.log(ingest.stdout.trim());
if (ingest.stderr) console.error(ingest.stderr.trim());
process.exit(ingest.status ?? 1);
