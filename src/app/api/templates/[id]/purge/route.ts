import { rejectCrossSite } from "@/lib/csrf";
import { publicError } from "@/lib/errors";
import { purgeTemplate } from "@/lib/store";
import { requireViewer } from "@/lib/viewer";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    await purgeTemplate(id);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: publicError(error, "彻底删除失败") }, { status: 400 });
  }
}
