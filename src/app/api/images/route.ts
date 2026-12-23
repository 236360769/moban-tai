import { rejectCrossSite } from "@/lib/csrf";
import { publicError } from "@/lib/errors";
import { purgeUnusedImages, saveImage } from "@/lib/images";
import { requireViewer } from "@/lib/viewer";

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "请选择图片" }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const id = await saveImage(file.type, bytes);
    return Response.json({ id, src: `/api/images/${id}` }, { status: 201 });
  } catch (error) {
    return Response.json({ error: publicError(error, "图片上传失败") }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const removed = await purgeUnusedImages();
    return Response.json({ ok: true, removed });
  } catch (error) {
    return Response.json({ error: publicError(error, "清理图片失败") }, { status: 400 });
  }
}
