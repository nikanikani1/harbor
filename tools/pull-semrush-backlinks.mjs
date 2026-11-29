/**
 * 在 ego-browser 中运行：拉 10 站 Semrush 反链概览（引荐域名/反链/AS）。
 * 输出：harbor/data/semrush-backlinks-<date>.json
 */
import fs from "node:fs";

const ROOT = "D:/ai-workspace/harbor";
const seed = JSON.parse(fs.readFileSync(`${ROOT}/data/seed.json`, "utf8"));
const sites = seed.sites.filter((s) => s.primaryDomain).map((s) => ({ slug: s.slug, domain: s.primaryDomain }));

const task = await taskSpace("harbor-semrush-backlinks");
const page = (await task.pages())[0];
const out = { at: new Date().toISOString(), sites: {} };

for (const s of sites) {
  const entry = { domain: s.domain, referringDomains: null, backlinks: null, authorityScore: null, error: null };
  try {
    await page.goto(`https://sem.3ue.co/analytics/backlinks/?q=${s.domain}`, { timeout: 90000 });
    await page.waitForTimeout(14000);
    const data = await page.evaluate(() => {
      const t = document.body.innerText.replace(/\s+/g, " ");
      const num = (label) => {
        const m = t.match(new RegExp(label + "\\s*([0-9,]+)"));
        return m ? parseInt(m[1].replace(/,/g, ""), 10) : null;
      };
      const asMatch = t.match(/Authority Score\s*([0-9]{1,3})/);
      return {
        referringDomains: num("引荐域名"),
        backlinks: num("反向链接"),
        authorityScore: asMatch ? parseInt(asMatch[1], 10) : null,
        noData: /没有匹配的结果|没有数据|无数据/.test(t),
      };
    });
    if (data.noData || data.referringDomains == null) entry.error = "no_data";
    else Object.assign(entry, { referringDomains: data.referringDomains, backlinks: data.backlinks, authorityScore: data.authorityScore });
  } catch (e) {
    entry.error = String(e).slice(0, 120);
  }
  out.sites[s.slug] = entry;
  console.log(s.slug, s.domain, entry.error ?? `${entry.referringDomains} RD / ${entry.backlinks} links / AS ${entry.authorityScore}`);
}

const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const file = `${ROOT}/data/semrush-backlinks-${stamp}.json`;
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log("wrote", file);
