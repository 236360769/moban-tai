import { rejectCrossSite } from "@/lib/csrf";
import { publicError } from "@/lib/errors";
import { createTemplate, listTemplates } from "@/lib/store";
import { syncTemplate } from "@/lib/sync";
import type { TemplateInput } from "@/lib/types";
import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  try {
    const templates = await listTemplates(trash);
    return Response.json({ templates });
  } catch (error) {
    return Response.json({ error: publicError(error, "读取失败") }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as TemplateInput;
    const template = await createTemplate(body);
    const sync = await syncTemplate(template.id, "save");
    return Response.json({ template, sync }, { status: 201 });
  } catch (error) {
    return Response.json({ error: publicError(error, "新建失败") }, { status: 400 });
  }
}
