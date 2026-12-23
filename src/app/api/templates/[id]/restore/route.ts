import { rejectCrossSite } from "@/lib/csrf";
import { restoreTemplate } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const template = await restoreTemplate(id);
    return Response.json({ template });
  } catch (error) {
    const message = error instanceof Error ? error.message : "恢复失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
