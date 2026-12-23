import { rejectCrossSite } from "@/lib/csrf";
import { getTemplate, softDelete, updateTemplate } from "@/lib/store";
import { syncTemplate } from "@/lib/sync";
import type { TemplateInput } from "@/lib/types";
import { requireViewer, viewerLabel } from "@/lib/viewer";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const { id } = await context.params;
  const template = await getTemplate(id);
  if (!template) return Response.json({ error: "模板不存在" }, { status: 404 });
  const { listClauseUses, missingMandatory } = await import("@/lib/clauses");
  const [clauseUses, missingClauses] = await Promise.all([listClauseUses(id), missingMandatory(id, template.specialty)]);
  return Response.json({ template, clauseUses, missingClauses });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as TemplateInput & { note?: string };
    if (body.status === "现行") body.confirmedBy = (await viewerLabel(request)) || body.confirmedBy;
    const template = await updateTemplate(id, body, body.note || "保存修改");
    const sync = await syncTemplate(template.id, "save");
    return Response.json({ template, sync });
  } catch (error) {
    const message = error instanceof Error ? error.message : "保存失败";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    await softDelete(id);
    const sync = await syncTemplate(id, "delete");
    return Response.json({ ok: true, sync });
  } catch (error) {
    const message = error instanceof Error ? error.message : "删除失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
