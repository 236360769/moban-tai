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
  if (mime === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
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
  return { width: 480, height: 320 };
}
