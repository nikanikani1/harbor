import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return new NextResponse("bad form", { status: 400 });
  const idea = String(form.get("idea") ?? "").trim();
  if (!idea) return new NextResponse("idea required", { status: 400 });
  await prisma.siteIntake.create({
    data: {
      idea,
      audience: String(form.get("audience") ?? "").trim() || null,
      problem: String(form.get("problem") ?? "").trim() || null,
      revenuePath: String(form.get("revenuePath") ?? "").trim() || null,
      exitPlan: String(form.get("exitPlan") ?? "").trim() || null,
      suggestedDomains: String(form.get("suggestedDomains") ?? "").trim() || null,
      status: "DOMAIN_PENDING",
    },
  });
  // 相对 Location：应用在 Basic Auth 代理/Tunnel 后面
  return new NextResponse(null, { status: 303, headers: { Location: "/sites/new?created=1" } });
}
