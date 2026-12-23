import { getImage } from "@/lib/images";
import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const { id } = await context.params;
  const image = await getImage(id);
  if (!image) return Response.json({ error: "图片不存在" }, { status: 404 });
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "content-type": image.mime,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}
