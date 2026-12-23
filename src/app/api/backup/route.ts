import { rejectCrossSite } from "@/lib/csrf";
import { exportBackup, restoreBackup } from "@/lib/backup";
import { publicError } from "@/lib/errors";
import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  try {
    const backup = await exportBackup();
    const body = JSON.stringify(backup);
    return new Response(body, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent("模板台整库备份.json")}`,
      },
    });
  } catch (error) {
    return Response.json({ error: publicError(error, "备份导出失败") }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const raw = await request.text();
    const result = await restoreBackup(raw);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ error: publicError(error, "备份恢复失败") }, { status: 400 });
  }
}
