import { rejectCrossSite } from "@/lib/csrf";
import { publicError } from "@/lib/errors";
import { restoreTemplate } from "@/lib/store";
import { syncTemplate } from "@/lib/sync";
import { requireViewer } from "@/lib/viewer";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const template = await restoreTemplate(id);
    const sync = await syncTemplate(template.id, "restore");
    return Response.json({ template, sync });
  } catch (error) {
    return Response.json({ error: publicError(error, "恢复失败") }, { status: 400 });
  }
}
