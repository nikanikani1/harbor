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
      visibility: t.visibility ?? "shared",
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

  // ---- V2：站点档案 / 技术栈 / 变更 / 决策 / 复盘效果 / 密钥 / 监控 ----
  for (const prof of data.profiles ?? []) {
    const siteId = sites[prof.site];
    if (!siteId) continue;
    const payload = {
      idea: prof.idea ?? null,
      audience: prof.audience ?? null,
      problem: prof.problem ?? null,
      revenuePath: prof.revenuePath ?? null,
      exitPlan: prof.exitPlan ?? null,
      principles: prof.principles ?? null,
      currentStage: prof.currentStage ?? null,
    };
    await prisma.siteProfile.upsert({ where: { siteId }, update: payload, create: { siteId, ...payload } });
  }

  for (const st of data.techStacks ?? []) {
    const siteId = sites[st.site];
    if (!siteId) continue;
    const payload = {
      version: st.version ?? null,
      status: st.status ?? "active",
      since: dt(st.since),
      notes: st.notes ?? null,
    };
    await prisma.techStack.upsert({
      where: { siteId_layer_name: { siteId, layer: st.layer, name: st.name } },
      update: payload,
      create: { siteId, layer: st.layer, name: st.name, ...payload },
    });
  }

  if ((await prisma.changeLog.count()) === 0) {
    for (const c of data.changes ?? []) {
      await prisma.changeLog.create({
        data: {
          siteId: c.site ? sites[c.site] : null,
          type: c.type,
          title: c.title,
          why: c.why ?? null,
          before: c.before ?? null,
          after: c.after ?? null,
          impact: c.impact ?? null,
          evidenceUrl: c.evidenceUrl ?? null,
          operator: c.operator ?? "ai:dsh",
          severity: c.severity ?? "normal",
          tags: c.tags ?? null,
          occurredAt: new Date(c.occurredAt ?? Date.now()),
        },
      });
    }
  }

  if ((await prisma.decisionLog.count()) === 0) {
    for (const x of data.decisions ?? []) {
      await prisma.decisionLog.create({
        data: {
          siteId: x.site ? sites[x.site] : null,
          title: x.title,
          context: x.context ?? null,
          options: x.options ?? null,
          decision: x.decision,
          rationale: x.rationale ?? null,
          decidedBy: x.decidedBy ?? "ai+human",
          decidedAt: new Date(x.decidedAt ?? Date.now()),
        },
      });
    }
  }

  if ((await prisma.reviewEffect.count()) === 0) {
    for (const e of data.reviewEffects ?? []) {
      const siteId = sites[e.site];
      if (!siteId) continue;
      let changeLogId = null;
      if (e.changeTitle) {
        const c = await prisma.changeLog.findFirst({ where: { siteId, title: e.changeTitle } });
        changeLogId = c?.id ?? null;
      }
      await prisma.reviewEffect.create({
        data: {
          siteId,
          changeLogId,
          metric: e.metric,
          baseline: e.baseline ?? null,
          after: e.after ?? null,
          deltaPct: e.deltaPct ?? null,
          observedAt: new Date(e.observedAt ?? Date.now()),
          verdict: e.verdict ?? "pending",
          note: e.note ?? null,
        },
      });
    }
  }

  const credMap = new Map();
  for (const cr of data.credentials ?? []) {
    const payload = {
      account: cr.account ?? null,
      credentialRef: cr.credentialRef ?? null,
      status: cr.status ?? "active",
      quotaLimit: cr.quotaLimit ?? null,
      quotaUsed: cr.quotaUsed ?? null,
      quotaUnit: cr.quotaUnit ?? null,
      quotaResetAt: dt(cr.quotaResetAt),
      lastVerifiedAt: dt(cr.lastVerifiedAt),
      rotateAt: dt(cr.rotateAt),
      notes: cr.notes ?? null,
    };
    const row = await prisma.credential.upsert({
      where: { service_label: { service: cr.service, label: cr.label } },
      update: payload,
      create: { service: cr.service, label: cr.label, siteId: cr.site ? sites[cr.site] : null, ...payload },
    });
    credMap.set(`${cr.service}|${cr.label}`, row.id);
  }

  const channelMap = new Map();
  for (const ch of data.monitorChannels ?? []) {
    const payload = {
      name: ch.name,
      purpose: ch.purpose ?? null,
      webhookRef: ch.webhookRef ?? null,
      webhookMask: ch.webhookMask ?? null,
      severityMin: ch.severityMin ?? "warning",
      enabled: Boolean(ch.enabled),
      notes: ch.notes ?? null,
    };
    const row = await prisma.monitorChannel.upsert({
      where: { key: ch.key },
      update: payload,
      create: { key: ch.key, ...payload },
    });
    channelMap.set(ch.key, row.id);
  }

  for (const r of data.monitorRules ?? []) {
    const channelId = channelMap.get(r.channel);
    if (!channelId) continue;
    const payload = {
      name: r.name,
      category: r.category,
      siteId: r.site ? sites[r.site] : null,
      severity: r.severity ?? "warning",
      channelId,
      condition: r.condition ?? null,
      enabled: Boolean(r.enabled),
      notes: r.notes ?? null,
    };
    await prisma.monitorRule.upsert({
      where: { key: r.key },
      update: payload,
      create: { key: r.key, ...payload },
    });
  }

  if ((await prisma.apiUsageSnapshot.count()) === 0) {
    for (const u of data.apiUsage ?? []) {
      const credentialId = credMap.get(u.credential.join("|"));
      if (!credentialId) continue;
      await prisma.apiUsageSnapshot.create({
        data: {
          credentialId,
          periodStart: new Date(u.periodStart),
          periodEnd: new Date(u.periodEnd),
          used: u.used ?? 0,
          limit: u.limit ?? null,
          cost: u.cost ?? null,
          currency: u.currency ?? "USD",
          note: u.note ?? null,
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
    profiles: await prisma.siteProfile.count(),
    techStacks: await prisma.techStack.count(),
    changes: await prisma.changeLog.count(),
    credentials: await prisma.credential.count(),
    channels: await prisma.monitorChannel.count(),
    rules: await prisma.monitorRule.count(),
  };
  console.log("seed done:", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
