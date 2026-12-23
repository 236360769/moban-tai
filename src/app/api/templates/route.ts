import { rejectCrossSite } from "@/lib/csrf";
import { createTemplate, listTemplates } from "@/lib/store";
import { syncTemplate } from "@/lib/sync";
import type { TemplateInput } from "@/lib/types";
import { requireViewer, viewerLabel } from "@/lib/viewer";

export async function GET(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  try {
    const templates = await listTemplates(trash);
    return Response.json({ templates });
  } catch (error) {
    const message = error instanceof Error ? error.message : "读取失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as TemplateInput;
    if (body.status === "现行") body.confirmedBy = await viewerLabel(request);
    const template = await createTemplate(body);
    const sync = await syncTemplate(template.id, "save");
    return Response.json({ template, sync }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "新建失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
