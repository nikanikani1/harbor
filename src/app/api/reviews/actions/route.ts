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
  const back = req.headers.get("referer");
  return NextResponse.redirect(new URL(back ? "/reviews" : "/reviews", req.url), 303);
}
