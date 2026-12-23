import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";

const ALLOWED = new Set(["image/png", "image/jpeg"]);
const MAX_BYTES = 2_000_000;
const MAX_IMAGES = 400;
const MAX_STORED_CHARS = 80_000_000;

export type StoredImage = {
  id: string;
  mime: string;
  bytes: Buffer;
};

export async function saveImage(mime: string, bytes: Buffer): Promise<string> {
  if (!ALLOWED.has(mime)) throw new Error("图片只支持 PNG 或 JPEG");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new Error("图片不能为空，且不超过 2 MB");
  if (!looksLikeImage(mime, bytes)) throw new Error("文件不是有效的图片");
  const size = imageSize(bytes, mime);
  if (size.width < 1 || size.height < 1 || size.width > 10000 || size.height > 10000) {
    throw new Error("图片尺寸无法识别，或超过 10000 像素");
  }
  const stored = await sql<{ n: number; chars: string | number }>(
    "select count(*)::int as n, coalesce(sum(length(data)), 0) as chars from body_images",
  );
  const count = stored[0]?.n ?? 0;
  const chars = Number(stored[0]?.chars ?? 0);
  if (count >= MAX_IMAGES || chars + Math.ceil(bytes.length * 4 / 3) > MAX_STORED_CHARS) {
    throw new Error("图片总量已到上限，请先删掉不再使用的图片");
  }
  const id = randomUUID();
  await sql("insert into body_images (id, mime, data) values ($1, $2, $3)", [id, mime, bytes.toString("base64")]);
  return id;
}

export async function restoreImage(id: string, mime: string, bytes: Buffer): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("备份里的图片编号不正确");
  if (!ALLOWED.has(mime)) throw new Error("图片只支持 PNG 或 JPEG");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new Error("图片不能为空，且不超过 2 MB");
  if (!looksLikeImage(mime, bytes)) throw new Error("文件不是有效的图片");
  const size = imageSize(bytes, mime);
  if (size.width < 1 || size.height < 1 || size.width > 10000 || size.height > 10000) {
    throw new Error("图片尺寸无法识别，或超过 10000 像素");
  }
  await sql(
    `insert into body_images (id, mime, data) values ($1, $2, $3)
     on conflict (id) do update set mime = excluded.mime, data = excluded.data`,
    [id, mime, bytes.toString("base64")],
  );
}

export async function getImage(id: string): Promise<StoredImage | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = await sql<{ id: string; mime: string; data: string }>("select id, mime, data from body_images where id = $1", [id]);
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, mime: row.mime, bytes: Buffer.from(row.data, "base64") };
}

export function imageIdFromSrc(src: string): string | null {
  const match = /^\/api\/images\/([0-9a-f-]{36})$/i.exec(src);
  return match?.[1] ?? null;
}

function looksLikeImage(mime: string, bytes: Buffer): boolean {
  if (mime === "image/png") {
    return (
      bytes.length >= 24 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
      bytes.toString("ascii", 12, 16) === "IHDR"
    );
  }
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8;
  return false;
}

export function imageSize(bytes: Buffer, mime: string): { width: number; height: number } {
  if (mime === "image/png" && bytes.length >= 24) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (mime === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      const length = bytes.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
      }
      offset += 2 + length;
    }
  }
  return { width: 0, height: 0 };
}

export async function purgeUnusedImages(): Promise<number> {
  const images = await sql<{ id: string }>("select id from body_images");
  if (images.length === 0) return 0;
  const bodies = await sql<{ body: string }>("select body from templates");
  const revisions = await sql<{ snapshot: { body?: string } | string }>("select snapshot from template_revisions");
  const used = new Set<string>();
  const texts = [
    ...bodies.map((row) => row.body),
    ...revisions.map((row) => (typeof row.snapshot === "string" ? row.snapshot : JSON.stringify(row.snapshot))),
  ];
  for (const text of texts) {
    for (const match of text.matchAll(/\/api\/images\/([0-9a-f-]{36})/gi)) used.add(match[1].toLowerCase());
  }
  let removed = 0;
  for (const image of images) {
    if (used.has(image.id.toLowerCase())) continue;
    await sql("delete from body_images where id = $1", [image.id]);
    removed += 1;
  }
  return removed;
}
