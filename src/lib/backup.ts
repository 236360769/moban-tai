import { sql } from "@/lib/db";
import { restoreImage } from "@/lib/images";
import { ensureSeed } from "@/lib/store";

const MAX_BACKUP_CHARS = 40_000_000;

type BackupFile = {
  kind: "moban-tai-backup";
  version: 1;
  exportedAt: string;
  templates: Record<string, unknown>[];
  revisions: Record<string, unknown>[];
  clauses: Record<string, unknown>[];
  templateClauses: Record<string, unknown>[];
  images: Array<{ id: string; mime: string; data: string }>;
  fills: Record<string, unknown>[];
};

export async function exportBackup(): Promise<BackupFile> {
  await ensureSeed();
  const [templates, revisions, clauses, templateClauses, images, fills] = await Promise.all([
    sql<Record<string, unknown>>("select * from templates order by created_at, id"),
    sql<Record<string, unknown>>("select * from template_revisions order by created_at, id"),
    sql<Record<string, unknown>>("select * from clauses order by code, id"),
    sql<Record<string, unknown>>("select * from template_clauses"),
    sql<{ id: string; mime: string; data: string }>("select id, mime, data from body_images order by created_at, id"),
    sql<Record<string, unknown>>("select * from fill_records order by created_at, id"),
  ]);
  return {
    kind: "moban-tai-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    templates,
    revisions,
    clauses,
    templateClauses,
    images,
    fills,
  };
}

function asRows(value: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error(`${label}格式不正确`);
  if (value.length > 5000) throw new Error(`${label}数量过多`);
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new Error(`${label}格式不正确`);
    return item as Record<string, unknown>;
  });
}

function text(row: Record<string, unknown>, key: string, fallback = ""): string {
  const value = row[key];
  if (value == null) return fallback;
  if (typeof value !== "string") throw new Error("备份里有无法识别的文字字段");
  return value;
}

export async function restoreBackup(raw: string): Promise<{ templates: number; clauses: number; images: number }> {
  if (!raw || raw.length > MAX_BACKUP_CHARS) throw new Error("备份文件不能为空，且不超过 40 MB");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("备份文件不是有效的 JSON");
  }
  if (!parsed || typeof parsed !== "object") throw new Error("备份文件格式不正确");
  const file = parsed as Partial<BackupFile>;
  if (file.kind !== "moban-tai-backup" || file.version !== 1) throw new Error("这不是模板台的整库备份");
  const templates = asRows(file.templates, "模板");
  const revisions = asRows(file.revisions ?? [], "修订");
  const clauses = asRows(file.clauses ?? [], "条款");
  const templateClauses = asRows(file.templateClauses ?? [], "条款引用");
  const images = asRows(file.images ?? [], "图片");
  const fills = asRows(file.fills ?? [], "填写记录");

  for (const image of images) {
    const id = text(image, "id");
    const mime = text(image, "mime");
    const data = text(image, "data");
    if (!/^[0-9a-f-]{36}$/i.test(id) || !data) throw new Error("备份里的图片不完整");
    await restoreImage(id, mime, Buffer.from(data, "base64"));
  }

  for (const clause of clauses) {
    const id = text(clause, "id");
    if (!id) throw new Error("备份里的条款缺少编号");
    await sql(
      `insert into clauses (id, code, title, body, specialty, mandatory, updated_at)
       values ($1,$2,$3,$4,$5,$6,coalesce($7::timestamptz, now()))
       on conflict (id) do update set
         code = excluded.code, title = excluded.title, body = excluded.body,
         specialty = excluded.specialty, mandatory = excluded.mandatory, updated_at = excluded.updated_at`,
      [
        id,
        text(clause, "code"),
        text(clause, "title"),
        text(clause, "body"),
        text(clause, "specialty", "通用"),
        Boolean(clause.mandatory),
        text(clause, "updated_at") || null,
      ],
    );
  }

  for (const template of templates) {
    const id = text(template, "id");
    if (!id) throw new Error("备份里的模板缺少编号");
    const sections = template.sections ?? [];
    await sql(
      `insert into templates
        (id, code, name, category, stage, specialty, status, version, summary, usage_notes, source_note, sections, body, seeded, deleted_at, created_at, updated_at, checked_source, confirmed_by, confirmed_at, sync_path)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       on conflict (id) do update set
         code = excluded.code, name = excluded.name, category = excluded.category, stage = excluded.stage,
         specialty = excluded.specialty, status = excluded.status, version = excluded.version, summary = excluded.summary,
         usage_notes = excluded.usage_notes, source_note = excluded.source_note, sections = excluded.sections, body = excluded.body,
         deleted_at = excluded.deleted_at, updated_at = excluded.updated_at, checked_source = excluded.checked_source,
         confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at, sync_path = excluded.sync_path`,
      [
        id,
        text(template, "code"),
        text(template, "name"),
        text(template, "category", "过程表单"),
        text(template, "stage", "通用"),
        text(template, "specialty", "通用"),
        text(template, "status", "待核"),
        text(template, "version"),
        text(template, "summary"),
        text(template, "usage_notes"),
        text(template, "source_note"),
        JSON.stringify(typeof sections === "string" ? JSON.parse(sections) : sections),
        text(template, "body"),
        Boolean(template.seeded),
        text(template, "deleted_at") || null,
        text(template, "created_at") || new Date().toISOString(),
        text(template, "updated_at") || new Date().toISOString(),
        text(template, "checked_source"),
        text(template, "confirmed_by"),
        text(template, "confirmed_at") || null,
        text(template, "sync_path"),
      ],
    );
  }

  for (const revision of revisions) {
    const id = text(revision, "id");
    const templateId = text(revision, "template_id");
    if (!id || !templateId) continue;
    const snapshot = revision.snapshot ?? {};
    await sql(
      `insert into template_revisions (id, template_id, snapshot, note, created_at)
       values ($1,$2,$3::jsonb,$4,coalesce($5::timestamptz, now()))
       on conflict (id) do nothing`,
      [id, templateId, JSON.stringify(typeof snapshot === "string" ? JSON.parse(snapshot) : snapshot), text(revision, "note"), text(revision, "created_at") || null],
    );
  }

  for (const link of templateClauses) {
    const templateId = text(link, "template_id");
    const clauseId = text(link, "clause_id");
    if (!templateId || !clauseId) continue;
    await sql(
      `insert into template_clauses (template_id, clause_id, inserted_text, clause_updated_at)
       values ($1,$2,$3,coalesce($4::timestamptz, now()))
       on conflict (template_id, clause_id) do update set inserted_text = excluded.inserted_text, clause_updated_at = excluded.clause_updated_at`,
      [templateId, clauseId, text(link, "inserted_text"), text(link, "clause_updated_at") || null],
    );
  }

  for (const fill of fills) {
    const id = text(fill, "id");
    const templateId = text(fill, "template_id");
    if (!id || !templateId) continue;
    await sql(
      `insert into fill_records (id, template_id, template_code, template_name, template_version, template_status, filled_by, format, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9::timestamptz, now()))
       on conflict (id) do nothing`,
      [
        id,
        templateId,
        text(fill, "template_code"),
        text(fill, "template_name"),
        text(fill, "template_version"),
        text(fill, "template_status"),
        text(fill, "filled_by"),
        text(fill, "format"),
        text(fill, "created_at") || null,
      ],
    );
  }

  const { purgeUnusedImages } = await import("@/lib/images");
  await purgeUnusedImages();
  return { templates: templates.length, clauses: clauses.length, images: images.length };
}
