import { rejectCrossSite } from "@/lib/csrf";
import { createClause, listClauses } from "@/lib/clauses";
import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  try {
    return Response.json({ clauses: await listClauses() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "条款读取失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const clause = await createClause(await request.json());
    return Response.json({ clause }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "条款保存失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
