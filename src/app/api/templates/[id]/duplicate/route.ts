import { rejectCrossSite } from "@/lib/csrf";
import { duplicateTemplate } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const template = await duplicateTemplate(id);
    return Response.json({ template }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "复制失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
