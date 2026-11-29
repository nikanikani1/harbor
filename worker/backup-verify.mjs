/**
 * 备份完整性校验：用 Node 内置 sqlite 打开最新备份，做 integrity_check + 表数量。
 * 用法：node worker/backup-verify.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(import.meta.dirname, "..");
const dir = path.resolve(ROOT, "..", "_backups", "harbor-db");
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".db")).sort() : [];
if (!files.length) {
  console.error("no backup");
  process.exit(1);
}
const latest = path.join(dir, files[files.length - 1]);
const db = new DatabaseSync(latest, { readOnly: true });
const integrity = db.prepare("PRAGMA integrity_check").get();
const tables = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table'").get();
db.close();
const ok = Object.values(integrity)[0] === "ok" && Number(tables.n) > 30;
console.log(JSON.stringify({ file: latest, integrity: Object.values(integrity)[0], tables: tables.n, ok }));
process.exit(ok ? 0 : 1);
