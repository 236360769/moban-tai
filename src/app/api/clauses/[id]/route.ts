import { rejectCrossSite } from "@/lib/csrf";
import { deleteClause, updateClause } from "@/lib/clauses";

import { requireViewer } from "@/lib/viewer";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const clause = await updateClause(id, await request.json());
    return Response.json({ clause });
  } catch (error) {
    const message = error instanceof Error ? error.message : "条款保存失败";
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
    await deleteClause(id);
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "条款删除失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
