import { getImage } from "@/lib/images";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const image = await getImage(id);
  if (!image) return Response.json({ error: "图片不存在" }, { status: 404 });
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "content-type": image.mime,
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}
