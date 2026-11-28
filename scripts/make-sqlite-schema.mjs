/**
 * 把设计稿里的 Postgres schema 转成 SQLite 开发版：
 * - 删除 enum 块，enum 字段 → String
 * - Decimal → Float，去掉 @db.Decimal / @db.Date
 * - provider → sqlite
 * 设计稿仍是唯一源头；本脚本可重复执行。
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const src = fs.readFileSync(path.join(root, "workbench-design", "schema.prisma"), "utf8");

const enumBlocks = [...src.matchAll(/enum\s+(\w+)\s*\{([\s\S]*?)\n\}/g)].map((m) => ({
  name: m[1],
  values: [...m[2].replace(/\/\/.*$/gm, "").matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*,?\s*$/gm)].map((v) => v[1]),
}));
const enums = enumBlocks.map((e) => e.name);
const enumSet = new Set(enums);

let out = src.replace(/enum\s+\w+\s*\{[\s\S]*?\n\}\n?/g, "");

// enum 类型字段 → String
for (const name of enums) {
  out = out.replace(new RegExp(`\\b${name}(\\??)`, "g"), (_m, opt) => `String${opt}`);
}

// enum 默认值 → 字符串字面量（如 @default(LAUNCHING) → @default("LAUNCHING")）
for (const { values } of enumBlocks) {
  for (const value of values) {
    out = out.replace(new RegExp(`@default\\(${value}\\)`, "g"), `@default("${value}")`);
  }
}

// Decimal → Float，并移除所有 Postgres 原生类型注解（SQLite 不需要）
out = out.replace(/\bDecimal\b/g, "Float");
out = out.replace(/\s*@db\.\w+(\([^)]*\))?/g, "");
out = out.replace(/datasource db \{\s*provider = "postgresql"/, 'datasource db {\n  provider = "sqlite"');

out = out.replace(
  /\/\/ =+\s*\n\/\/ 站点工作台（Harbor）数据模型草案[\s\S]*?\/\/ =+\n/,
  `// ============================================================================\n// Harbor V0 · SQLite 开发库（由 workbench-design/schema.prisma 自动生成）\n// 生产切 Postgres 时：provider 改 postgresql，String 改回 enum，Float 改回 Decimal。\n// ============================================================================\n`
);

fs.mkdirSync(path.join(root, "harbor", "prisma"), { recursive: true });
fs.writeFileSync(path.join(root, "harbor", "prisma", "schema.prisma"), out);

console.log("enums:", enums.join(", "));
console.log("wrote harbor/prisma/schema.prisma", out.length, "bytes");
