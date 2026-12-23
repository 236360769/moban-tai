import { rejectCrossSite } from "@/lib/csrf";
import { listRevisions, restoreRevision } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const revisions = await listRevisions(id);
  return Response.json({ revisions });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as { revisionId?: string };
    if (!body.revisionId) return Response.json({ error: "缺少修订编号" }, { status: 400 });
    const template = await restoreRevision(id, body.revisionId);
    return Response.json({ template });
  } catch (error) {
    const message = error instanceof Error ? error.message : "恢复失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
