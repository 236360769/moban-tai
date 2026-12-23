import { rejectCrossSite } from "@/lib/csrf";
import { listRevisions, restoreRevision } from "@/lib/store";
import { syncTemplate } from "@/lib/sync";

import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const { id } = await context.params;
  const revisions = await listRevisions(id);
  return Response.json({ revisions });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as { revisionId?: string };
    if (!body.revisionId) return Response.json({ error: "缺少修订编号" }, { status: 400 });
    const template = await restoreRevision(id, body.revisionId);
    const sync = await syncTemplate(template.id, "save");
    return Response.json({ template, sync });
  } catch (error) {
    const message = error instanceof Error ? error.message : "恢复失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
