import { rejectCrossSite } from "@/lib/csrf";
import { confirmTemplate } from "@/lib/store";
import { syncTemplate } from "@/lib/sync";
import { requireViewer, viewerLabel } from "@/lib/viewer";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const result = await confirmTemplate(id, await viewerLabel(request));
    const sync = await syncTemplate(result.template.id, "save");
    for (const demotedId of result.demotedIds) await syncTemplate(demotedId, "save");
    return Response.json({ template: result.template, demotedIds: result.demotedIds, sync });
  } catch (error) {
    const message = error instanceof Error ? error.message : "确认失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
