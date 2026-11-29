/**
 * 在 ego-browser 中运行：Semrush 关键词魔法工具（多行表格解析），按种子抓词表。
 * 输出 harbor/data/keywords-batch-<date>.json
 */
import fs from "node:fs";
const SEEDS = [
  { q: "base64", type: "tool" },
  { q: "xml formatter", type: "tool" },
  { q: "image compressor", type: "tool" },
  { q: "background remover", type: "ai" },
  { q: "ai headshot", type: "ai" },
];
const ROOT = "D:/ai-workspace/harbor";
const task = await taskSpace("harbor-keyword-pull");
const page = (await task.pages())[0];
const out = { at: new Date().toISOString(), items: [] };
for (const seed of SEEDS) {
  await page.goto(`https://sem.3ue.co/analytics/keywordmagic/?q=${encodeURIComponent(seed.q)}&db=us`, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(13000);
  const lines = await page.evaluate(() => document.body.innerText.split("\n").map((s) => s.trim()).filter(Boolean));
  let n = 0;
  for (let i = 0; i < lines.length - 5; i++) {
    if (!/^[INCT]$/.test(lines[i + 2])) continue;
    if (!/^[\d,]+$/.test(lines[i + 3]) || !/^\d{1,3}$/.test(lines[i + 4]) || !/^[\d.]+$/.test(lines[i + 5])) continue;
    const kw = lines[i].replace(/\u200b/g, "");
    if (out.items.some((x) => x.phrase === kw && x.seed === seed.q)) continue;
    out.items.push({ phrase: kw, intent: { I: "informational", N: "navigational", C: "commercial", T: "transactional" }[lines[i + 2]], volume: parseInt(lines[i + 3].replace(/,/g, ""), 10), kd: parseInt(lines[i + 4], 10), cpc: parseFloat(lines[i + 5]), type: seed.type, seed: seed.q });
    n++;
  }
  console.log(seed.q, "rows", n);
}
const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const file = `${ROOT}/data/keywords-batch-${stamp}.json`;
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log("wrote", file, "items", out.items.length);
