/**
 * Harbor V0 seed：把 10 个站、4 套代码资产、域名/属性、任务清单、买家与客资导入 SQLite。
 * 幂等：站点/域名/属性/任务/买家按自然键 upsert；客资只在空表时导入，避免重复。
 * 用法：node prisma/seed.mjs
 */
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const data = JSON.parse(fs.readFileSync(new URL("../data/seed.json", import.meta.url), "utf8"));
const dt = (s) => (s ? new Date(s) : null);

async function main() {
  const codebases = {};
  for (const c of data.codebases) {
    const payload = {
      name: c.name,
      repoPath: c.repoPath,
      remoteUrl: c.remoteUrl ?? null,
      branch: c.branch ?? null,
      deployMethod: c.deployMethod ?? null,
      buildCmd: c.buildCmd ?? null,
      hosting: c.hosting ?? null,
      notes: c.notes ?? null,
    };
    const row = await prisma.codebase.upsert({
      where: { slug: c.slug },
      update: payload,
      create: { slug: c.slug, ...payload },
    });
    codebases[c.slug] = row.id;
  }

  const sites = {};
  for (const s of data.sites) {
    const payload = {
      name: s.name,
      nameZh: s.nameZh ?? null,
      archetype: s.archetype,
      status: s.status,
      primaryDomain: s.primaryDomain ?? null,
      codebaseId: codebases[s.codebase] ?? null,
      repoPath: s.repoPath ?? null,
      hosting: s.hosting ?? null,
      language: s.language ?? null,
      monetization: s.monetization ?? null,
      launchDate: dt(s.launchDate),
      businessGoal: s.businessGoal ?? null,
      notes: s.notes ?? null,
    };
    const row = await prisma.site.upsert({
      where: { slug: s.slug },
      update: payload,
      create: { slug: s.slug, ...payload },
    });
    sites[s.slug] = row.id;
    for (const alias of s.aliases ?? []) {
      await prisma.siteAlias.upsert({
        where: { siteId_alias: { siteId: row.id, alias } },
        update: {},
        create: { siteId: row.id, alias, kind: "alias" },
      });
    }
  }

  for (const d of data.domains) {
    const payload = {
      siteId: d.site ? sites[d.site] : null,
      registrar: d.registrar ?? null,
      registeredAt: dt(d.registeredAt),
      expiresAt: dt(d.expiresAt),
      autoRenew: Boolean(d.autoRenew),
      transferLock: Boolean(d.transferLock),
      nameservers: d.nameservers ?? null,
      cfZoneId: d.cfZoneId ?? null,
      cfAccount: d.cfAccount ?? null,
      dnsProvider: d.dnsProvider ?? null,
    };
    await prisma.domain.upsert({
      where: { fqdn: d.fqdn },
      update: payload,
      create: { fqdn: d.fqdn, ...payload },
    });
  }

  for (const p of data.properties) {
    const siteId = sites[p.site];
    if (!siteId) continue;
    const payload = {
      externalId: p.externalId ?? null,
      status: p.status ?? "active",
      notes: p.notes ?? null,
      verifiedAt: p.status === "active" ? new Date("2026-11-14T00:00:00+08:00") : null,
    };
    await prisma.siteProperty.upsert({
      where: { siteId_kind: { siteId, kind: p.kind } },
      update: payload,
      create: { siteId, kind: p.kind, ...payload },
    });
  }

  for (const t of data.tasks) {
    const payload = {
      name: t.name,
      kind: t.kind,
      schedule: t.schedule,
      enabled: Boolean(t.enabled),
      timeoutSec: t.timeoutSec ?? 300,
      maxRetries: t.maxRetries ?? 1,
      notifyPolicy: t.notifyPolicy ?? "on_failure",
      paramsJson: t.params ?? "{}",
    };
    await prisma.task.upsert({
      where: { key: t.key },
      update: payload,
      create: { key: t.key, ...payload },
    });
  }

  for (const b of data.buyers) {
    const payload = {
      name: b.name,
      type: b.type ?? null,
      districts: b.districts ?? null,
      website: b.website ?? null,
      email: b.email ?? null,
      whatsapp: b.whatsapp ?? null,
      minBudget: b.minBudget ?? null,
      priceModel: b.priceModel ?? null,
      price: b.price ?? null,
      exclusivity: b.exclusivity ?? null,
      status: b.status ?? "prospect",
      priority: b.priority ?? null,
      notes: b.notes ?? null,
    };
    await prisma.buyer.upsert({
      where: { slug: b.slug },
      update: payload,
      create: { slug: b.slug, ...payload },
    });
  }

  const leadCount = await prisma.lead.count();
  if (leadCount === 0) {
    for (const l of data.leads) {
      const receivedAt = new Date(l.receivedAt);
      await prisma.lead.create({
        data: {
          siteId: sites[l.site],
          receivedAt,
          name: l.name ?? null,
          phone: l.phone ?? null,
          district: l.district ?? null,
          need: l.need ?? null,
          budget: l.budget ?? null,
          timeline: l.timeline ?? null,
          grade: l.grade ?? null,
          status: l.status ?? "NEW",
          sourcePage: l.sourcePage ?? null,
          consent: Boolean(l.consent),
          consentAt: dt(l.consentAt),
          slaDueAt: new Date(receivedAt.getTime() + 5 * 60 * 1000),
          notes: l.notes ?? null,
        },
      });
    }
  }

  const counts = {
    sites: await prisma.site.count(),
    codebases: await prisma.codebase.count(),
    domains: await prisma.domain.count(),
    properties: await prisma.siteProperty.count(),
    tasks: await prisma.task.count(),
    buyers: await prisma.buyer.count(),
    leads: await prisma.lead.count(),
  };
  console.log("seed done:", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
