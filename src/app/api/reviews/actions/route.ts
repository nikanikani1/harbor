import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const id = form ? String(form.get("id") ?? "") : "";
  const op = form ? String(form.get("op") ?? "") : "";
  if (!id || !["approve", "drop"].includes(op)) {
    return NextResponse.json({ ok: false, error: "id/op required" }, { status: 400 });
  }
  await prisma.reviewAction.update({
    where: { id },
    data: { status: op === "approve" ? "APPROVED" : "DROPPED" },
  });
  // 必须用相对 Location：应用在 Basic Auth 反向代理和 Tunnel 后面，
  // req.url 是内部 localhost:4400，绝对跳转会把人带到用户自己的 localhost。
  return new NextResponse(null, { status: 303, headers: { Location: "/reviews?updated=1" } });
}
