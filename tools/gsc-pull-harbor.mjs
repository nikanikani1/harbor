/**
 * 在 ego-browser 中运行：拉取 10 个站 GSC「搜索效果」近 7 天数据。
 * 用法：ego-browser nodejs tools/gsc-pull-harbor.mjs
 * 输出：harbor/data/gsc-pull-<YYYY-MM-DD>.json
 */
import fs from "node:fs";

const ROOT = "D:/ai-workspace/harbor";
const seed = JSON.parse(fs.readFileSync(`${ROOT}/data/seed.json`, "utf8"));
const sites = seed.sites.filter((s) => s.primaryDomain || s.domain).map((s) => ({
  slug: s.slug,
  domain: s.primaryDomain || s.domain,
}));

const task = await taskSpace("harbor-gsc-pull");
const page = await task.pages().then((p) => p[0]);
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });

const out = { at: new Date().toISOString(), sites: {} };

for (const s of sites) {
  const url = `https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3A${encodeURIComponent(s.domain)}&num_of_days=7`;
  const entry = { domain: s.domain, totals: null, queries: [], error: null };
  try {
    await page.goto(url, { timeout: 90000 });
    await page.waitForFunction(
      () => /总点击次数|暂无数据|No data|没有数据|无权访问/.test(document.body.innerText),
      undefined,
      { timeout: 30000 }
    ).catch(() => {});
    await page.waitForTimeout(1000);
    const data = await page.evaluate(() => {
      const parseN = (raw) => {
        if (raw == null) return null;
        let s = String(raw).trim().replace(/,/g, "");
        let mult = 1;
        if (/K$/i.test(s)) { mult = 1e3; s = s.slice(0, -1); }
        else if (/M$/i.test(s)) { mult = 1e6; s = s.slice(0, -1); }
        else if (/B$/i.test(s)) { mult = 1e9; s = s.slice(0, -1); }
        else if (/万$/.test(s)) { mult = 1e4; s = s.slice(0, -1); }
        else if (/亿$/.test(s)) { mult = 1e8; s = s.slice(0, -1); }
        s = s.replace(/%$/, "");
        const n = parseFloat(s);
        return Number.isFinite(n) ? n * mult : null;
      };
      const t = document.body.innerText.replace(/\s+/g, " ");
      const num = (label) => {
        const m = t.match(new RegExp(label + "\\s*([0-9.,]+(?:[KMB万]|亿)?%?)"));
        return m ? parseN(m[1]) : null;
      };
      const noData = /暂无数据|No data|没有数据/.test(t);
      const denied = /无权访问|no access|权限/i.test(t);
      const processing = /正在处理数据|正在验证|processing/i.test(t);
      const queries = [];
      const rows = [...document.querySelectorAll("tr")];
      for (const tr of rows) {
        const cells = [...tr.querySelectorAll("td")].map((td) => td.innerText.replace(/\s+/g, " ").trim());
        if (cells.length >= 2 && cells[0] && !/点击次数|展示|总点击/.test(cells[0])) {
          const clicks = parseN(cells[1]);
          const impressions = cells[2] ? parseN(cells[2]) : null;
          if (cells[0].length > 1 && Number.isFinite(clicks)) {
            queries.push({ query: cells[0], clicks, impressions: Number.isFinite(impressions) ? impressions : null });
          }
        }
      }
      return {
        noData,
        denied,
        processing,
        clicks: num("总点击次数"),
        impressions: num("总曝光次数"),
        ctr: num("平均点击率"),
        position: num("平均排名"),
        queries: queries.slice(0, 10),
      };
    });
    if (data.denied) {
      entry.error = "no_permission";
    } else if (data.noData || data.clicks == null) {
      entry.error = data.processing ? "processing" : data.noData ? "no_data" : "parse_failed";
    } else {
      entry.totals = {
        clicks: Math.round(data.clicks),
        impressions: Math.round(data.impressions ?? 0),
        ctr: data.ctr ?? null,
        avgPosition: data.position ?? null,
      };
      entry.queries = data.queries;
    }
  } catch (e) {
    entry.error = String(e).slice(0, 200);
  }
  out.sites[s.slug] = entry;
  console.log(`${s.slug} ${s.domain} -> ${entry.error ?? JSON.stringify(entry.totals)} queries=${entry.queries.length}`);
}

const stamp = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const file = `${ROOT}/data/gsc-pull-${stamp}.json`;
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log("wrote", file);
