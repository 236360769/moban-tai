import { rejectCrossSite } from "@/lib/csrf";
import { importTemplateFile } from "@/lib/import-file";

import { requireViewer } from "@/lib/viewer";

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "请选择要导入的文件" }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const draft = await importTemplateFile(file.name, bytes);
    if (!draft.code) draft.code = `IMP-${Date.now().toString().slice(-6)}`;
    return Response.json({ draft });
  } catch (error) {
    const message = error instanceof Error ? error.message : "导入失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
