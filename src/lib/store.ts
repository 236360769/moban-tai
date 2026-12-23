import { randomUUID } from "node:crypto";
import seed from "@/data/seed.json";
import { sql } from "@/lib/db";
import { looksLikeHtml, sanitizeHtml } from "@/lib/html";
import type { RevisionRecord, Section, TemplateInput, TemplateRecord } from "@/lib/types";

type Row = {
  id: string;
  code: string;
  name: string;
  category: string;
  stage: string;
  specialty: string;
  status: string;
  version: string;
  summary: string;
  usage_notes: string;
  source_note: string;
  sections: Section[] | string;
  body: string;
  sync_path?: string;
  seeded: boolean;
  deleted_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  checked_source?: string;
  confirmed_by?: string;
  confirmed_at?: string | Date | null;
};

const seedCache = globalThis as unknown as { templateSeed?: Promise<void> };

function iso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseSections(value: Section[] | string): Section[] {
  if (typeof value === "string") return JSON.parse(value) as Section[];
  return value ?? [];
}

function mapRow(row: Row): TemplateRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    stage: row.stage,
    specialty: row.specialty,
    status: row.status,
    version: row.version,
    summary: row.summary,
    usageNotes: row.usage_notes,
    sourceNote: row.source_note,
    sections: parseSections(row.sections),
    body: row.body,
    syncPath: row.sync_path ?? "",
    seeded: row.seeded,
    deletedAt: iso(row.deleted_at),
    createdAt: iso(row.created_at) ?? "",
    updatedAt: iso(row.updated_at) ?? "",
    checkedSource: row.checked_source ?? "",
    confirmedBy: row.confirmed_by ?? "",
    confirmedAt: iso(row.confirmed_at ?? null),
  };
}

export async function ensureSeed(): Promise<void> {
  seedCache.templateSeed ??= seedIfEmpty().catch((error: unknown) => {
    seedCache.templateSeed = undefined;
    throw error;
  });
  await seedCache.templateSeed;
}

async function seedIfEmpty(): Promise<void> {
  const rows = await sql<{ count: string | number }>("select count(*)::int as count from templates");
  if (Number(rows[0]?.count ?? 0) > 0) return;
  for (const item of seed as Array<TemplateInput & { code: string }>) {
    const id = randomUUID();
    await sql(
      `insert into templates
        (id, code, name, category, stage, specialty, status, version, summary, usage_notes, source_note, sections, body, seeded)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,true)`,
      [
        id,
        item.code,
        item.name,
        item.category,
        item.stage,
        item.specialty,
        item.status,
        item.version,
        item.summary,
        item.usageNotes,
        item.sourceNote,
        JSON.stringify(item.sections ?? []),
        item.body ?? "",
      ],
    );
  }
}

export async function listTemplates(includeDeleted: boolean): Promise<TemplateRecord[]> {
  await ensureSeed();
  const rows = await sql<Row>(
    includeDeleted
      ? "select * from templates where deleted_at is not null order by deleted_at desc"
      : "select * from templates where deleted_at is null order by category, name",
  );
  return rows.map(mapRow);
}

export async function getTemplate(id: string): Promise<TemplateRecord | null> {
  await ensureSeed();
  const rows = await sql<Row>("select * from templates where id = $1", [id]);
  return rows[0] ? mapRow(rows[0]) : null;
}

function clean(input: TemplateInput): TemplateInput {
  const name = input.name.trim();
  const code = input.code.trim();
  if (!name || name.length > 200) throw new Error("模板名称不能为空，且不超过 200 字");
  if (!code || code.length > 80) throw new Error("模板编号不能为空，且不超过 80 字");
  const rawBody = input.body ?? "";
  if (rawBody.length > 200_000) throw new Error("正文过长");
  const body = looksLikeHtml(rawBody) ? sanitizeHtml(rawBody) : rawBody;
  if (!Array.isArray(input.sections) || input.sections.length > 200) throw new Error("格式段落过多");
  return {
    code,
    name,
    category: input.category.trim() || "过程表单",
    stage: input.stage.trim() || "通用",
    specialty: input.specialty.trim() || "通用",
    status: input.status.trim() || "待核",
    version: (input.version ?? "").trim().slice(0, 80),
    summary: (input.summary ?? "").trim().slice(0, 2000),
    usageNotes: (input.usageNotes ?? "").trim().slice(0, 4000),
    sourceNote: (input.sourceNote ?? "").trim().slice(0, 1000),
    sections: input.sections,
    body,
    checkedSource: (input.checkedSource ?? "").trim().slice(0, 300),
    confirmedBy: (input.confirmedBy ?? "").trim().slice(0, 80),
    clauseIds: Array.isArray(input.clauseIds) ? input.clauseIds.filter((id) => typeof id === "string").slice(0, 40) : [],
  };
}

function confirmation(data: TemplateInput, previous?: TemplateRecord): { checkedSource: string; confirmedBy: string; confirmedAt: string | null } {
  if (data.status !== "现行") {
    return { checkedSource: data.checkedSource ?? "", confirmedBy: "", confirmedAt: null };
  }
  const checkedSource = (data.checkedSource ?? "").trim();
  const confirmedBy = (data.confirmedBy ?? "").trim();
  if (!checkedSource) throw new Error("改成现行前，请填写对照过的原件");
  if (!confirmedBy) throw new Error("改成现行前，需要记下确认人");
  const unchanged = previous?.status === "现行" && previous.checkedSource === checkedSource && previous.confirmedBy === confirmedBy;
  return {
    checkedSource,
    confirmedBy,
    confirmedAt: unchanged ? previous.confirmedAt : new Date().toISOString(),
  };
}

export async function createTemplate(input: TemplateInput): Promise<TemplateRecord> {
  await ensureSeed();
  const data = clean(input);
  const confirm = confirmation(data);
  const id = randomUUID();
  await sql(
    `insert into templates
      (id, code, name, category, stage, specialty, status, version, summary, usage_notes, source_note, sections, body, seeded, checked_source, confirmed_by, confirmed_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,false,$14,$15,$16)`,
    [
      id,
      data.code,
      data.name,
      data.category,
      data.stage,
      data.specialty,
      data.status,
      data.version,
      data.summary,
      data.usageNotes,
      data.sourceNote,
      JSON.stringify(data.sections),
      data.body,
      confirm.checkedSource,
      confirm.confirmedBy,
      confirm.confirmedAt,
    ],
  );
  const { linkClauses } = await import("@/lib/clauses");
  await linkClauses(id, data.clauseIds ?? []);
  const created = await getTemplate(id);
  if (!created) throw new Error("新建失败");
  return created;
}

export async function updateTemplate(id: string, input: TemplateInput, note: string): Promise<TemplateRecord> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  const data = clean(input);
  if (data.status === "现行" && !data.confirmedBy && current.confirmedBy) data.confirmedBy = current.confirmedBy;
  if (data.status === "现行" && !data.checkedSource && current.checkedSource) data.checkedSource = current.checkedSource;
  const confirm = confirmation(data, current);
  await sql(
    `insert into template_revisions (id, template_id, snapshot, note) values ($1,$2,$3::jsonb,$4)`,
    [
      randomUUID(),
      id,
      JSON.stringify({
        code: current.code,
        name: current.name,
        category: current.category,
        stage: current.stage,
        specialty: current.specialty,
        status: current.status,
        version: current.version,
        summary: current.summary,
        usageNotes: current.usageNotes,
        sourceNote: current.sourceNote,
        sections: current.sections,
        body: current.body,
        checkedSource: current.checkedSource,
        confirmedBy: current.confirmedBy,
        confirmedAt: current.confirmedAt,
      }),
      note.slice(0, 200),
    ],
  );
  await sql(
    `update templates set
      code=$2, name=$3, category=$4, stage=$5, specialty=$6, status=$7, version=$8,
      summary=$9, usage_notes=$10, source_note=$11, sections=$12::jsonb, body=$13,
      checked_source=$14, confirmed_by=$15, confirmed_at=$16, updated_at=now()
     where id=$1 and deleted_at is null`,
    [
      id,
      data.code,
      data.name,
      data.category,
      data.stage,
      data.specialty,
      data.status,
      data.version,
      data.summary,
      data.usageNotes,
      data.sourceNote,
      JSON.stringify(data.sections),
      data.body,
      confirm.checkedSource,
      confirm.confirmedBy,
      confirm.confirmedAt,
    ],
  );
  const { linkClauses } = await import("@/lib/clauses");
  await linkClauses(id, data.clauseIds ?? []);
  const updated = await getTemplate(id);
  if (!updated) throw new Error("保存失败");
  return updated;
}

export async function softDelete(id: string): Promise<void> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  await sql("update templates set deleted_at=now(), updated_at=now() where id=$1", [id]);
}

export async function restoreTemplate(id: string): Promise<TemplateRecord> {
  const current = await getTemplate(id);
  if (!current || !current.deletedAt) throw new Error("回收站中没有这份模板");
  await sql("update templates set deleted_at=null, updated_at=now() where id=$1", [id]);
  const restored = await getTemplate(id);
  if (!restored) throw new Error("恢复失败");
  return restored;
}

export async function duplicateTemplate(id: string): Promise<TemplateRecord> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  return createTemplate({
    ...current,
    code: `${current.code}-副本`.slice(0, 80),
    name: `${current.name}（副本）`.slice(0, 200),
    status: "待核",
    sourceNote: `复制自 ${current.code} ${current.name}`,
    checkedSource: "",
    confirmedBy: "",
  });
}

export async function listRevisions(id: string): Promise<RevisionRecord[]> {
  const rows = await sql<{
    id: string;
    template_id: string;
    note: string;
    created_at: string | Date;
    snapshot: RevisionRecord["snapshot"] | string;
  }>(
    "select id, template_id, note, created_at, snapshot from template_revisions where template_id=$1 order by created_at desc limit 30",
    [id],
  );
  return rows.map((row) => ({
    id: row.id,
    templateId: row.template_id,
    note: row.note,
    createdAt: iso(row.created_at) ?? "",
    snapshot: typeof row.snapshot === "string" ? JSON.parse(row.snapshot) : row.snapshot,
  }));
}

export async function restoreRevision(templateId: string, revisionId: string): Promise<TemplateRecord> {
  const rows = await sql<{ snapshot: TemplateInput | string }>(
    "select snapshot from template_revisions where id=$1 and template_id=$2",
    [revisionId, templateId],
  );
  if (!rows[0]) throw new Error("修订记录不存在");
  const snapshot = typeof rows[0].snapshot === "string" ? JSON.parse(rows[0].snapshot) : rows[0].snapshot;
  return updateTemplate(templateId, snapshot, "恢复到历史版本");
}
