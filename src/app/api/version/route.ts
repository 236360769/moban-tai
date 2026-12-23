import { publicError } from "@/lib/errors";
import { checkVersion } from "@/lib/version";
import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  try {
    return Response.json(await checkVersion());
  } catch (error) {
    return Response.json({ error: publicError(error, "版本检查失败") }, { status: 500 });
  }
}
