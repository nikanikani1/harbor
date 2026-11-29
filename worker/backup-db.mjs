/**
 * SQLite 在线备份：VACUUM INTO（不锁库、生成一致快照），保留最近 30 份。
 * 用法：node worker/backup-db.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.resolve(ROOT, "..", "_backups", "harbor-db");
fs.mkdirSync(DIR, { recursive: true });

const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" }).replace(/[: ]/g, "-").slice(0, 19);
const target = path.join(DIR, `dev-${stamp}.db`);
if (fs.existsSync(target)) fs.unlinkSync(target);

const prisma = new PrismaClient();
await prisma.$executeRawUnsafe(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
await prisma.$disconnect();

const size = fs.statSync(target).size;
const files = fs
  .readdirSync(DIR)
  .filter((f) => /^dev-.*\.db$/.test(f))
  .sort()
  .reverse();
for (const old of files.slice(30)) fs.unlinkSync(path.join(DIR, old));

console.log(JSON.stringify({ target, sizeMB: Math.round((size / 1024 / 1024) * 10) / 10, kept: Math.min(30, files.length) }));
