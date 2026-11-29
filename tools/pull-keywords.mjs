/**
 * 在 ego-browser 中运行：Semrush 关键词魔法工具，按种子抓词表。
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
  try {
    await page.goto(`https://sem.3ue.co/analytics/keywordmagic/?q=${encodeURIComponent(seed.q)}&db=us`, { timeout: 90000 });
    await page.waitForTimeout(13000);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll("tr")]
        .map((tr) => tr.innerText.replace(/\s+/g, " ").trim())
        .filter((t) => /^[^\s].*\s[INCT]\s+[\d,]+\s+\d{1,3}\s+[\d.]+/.test(t))
        .slice(0, 30)
    );
    for (const r of rows) {
      const m = r.match(/^(.+?)\s+([INCT])\s+([\d,]+)\s+(\d{1,3})\s+([\d.]+)/);
      if (!m) continue;
      out.items.push({
        phrase: m[1].replace(/\s+\S+$/, (x) => (/^[a-z0-9]+$/i.test(x.trim()) ? "" : x)).trim(),
        intent: { I: "informational", N: "navigational", C: "commercial", T: "transactional" }[m[2]],
        volume: parseInt(m[3].replace(/,/g, ""), 10),
        kd: parseInt(m[4], 10),
        cpc: parseFloat(m[5]),
        type: seed.type,
        seed: seed.q,
      });
    }
    console.log(seed.q, "rows", rows.length);
  } catch (e) {
    console.log(seed.q, "ERR", String(e).slice(0, 100));
  }
}
const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const file = `${ROOT}/data/keywords-batch-${stamp}.json`;
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log("wrote", file, "items", out.items.length);
