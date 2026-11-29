/**
 * AI 上下文备份：技能 / 设计文档 / schema / seed → _backups/ai-context/<date>/
 * 不备份 .env、secrets、数据库（数据库另有 backup-db）。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const OUT = path.resolve(ROOT, "..", "_backups", "ai-context", stamp);
fs.mkdirSync(OUT, { recursive: true });

const copies = [
  ["C:/Users/ht/.dsh/skills", "dsh-skills"],
  [path.join(ROOT, "docs"), "harbor-docs"],
  [path.join(ROOT, "..", "workbench-design"), "workbench-design"],
  [path.join(ROOT, "prisma", "schema.prisma"), "schema.prisma"],
  [path.join(ROOT, "data", "seed.json"), "seed.json"],
  [path.join(ROOT, "README.md"), "README.md"],
];
let copied = 0;
for (const [src, dest] of copies) {
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(OUT, dest), { recursive: true, filter: (p) => !/node_modules|\.git/.test(p) });
  copied += 1;
}
fs.writeFileSync(
  path.join(OUT, "MANIFEST.txt"),
  `created=${new Date().toISOString()}\nsource=${ROOT}\nitems=\n${copies.map(([s, d]) => `${s} -> ${d}`).join("\n")}\n`
);
console.log(JSON.stringify({ out: OUT, copied }));
