import { randomUUID } from "node:crypto";
import seed from "@/data/seed.json";
import { sql } from "@/lib/db";
import { bodyToHtml, looksLikeHtml } from "@/lib/html";
import { CATEGORIES, SPECIALTIES, STAGES, STATUSES, type RevisionRecord, type Section, type TemplateInput, type TemplateRecord } from "@/lib/types";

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
  await repairDuplicateCodes();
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
  await sql(
    `update templates
     set status = '待核', confirmed_by = '', confirmed_at = null
     where deleted_at is null
       and status = '现行'
       and (confirmed_by = '' or checked_source = '')`,
  );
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

function text(value: unknown, max = 4000): string {
  return String(value ?? "").slice(0, max);
}

function cleanSections(value: unknown): Section[] {
  if (!Array.isArray(value)) throw new Error("格式段落不正确");
  if (value.length > 200) throw new Error("格式段落过多");
  const sections: Section[] = value.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error("格式段落不正确");
    const section = item as Record<string, unknown>;
    const id = text(section.id, 80) || `s${index + 1}`;
    if (section.type === "heading" || section.type === "paragraph") {
      return { id, type: section.type, text: text(section.text) };
    }
    if (section.type === "fields") {
      const items = Array.isArray(section.items) ? section.items.slice(0, 80) : [];
      return {
        id,
        type: "fields",
        title: text(section.title, 80),
        items: items.map((field) => {
          const row = field && typeof field === "object" ? (field as Record<string, unknown>) : {};
          return { label: text(row.label, 80), value: text(row.value) };
        }),
      };
    }
    if (section.type === "table") {
      const columns = Array.isArray(section.columns) ? section.columns.slice(0, 20).map((column) => text(column, 80)) : [];
      if (columns.length === 0) throw new Error("表格至少要有一列");
      const rows = Array.isArray(section.rows) ? section.rows.slice(0, 200) : [];
      return {
        id,
        type: "table",
        title: text(section.title, 80),
        columns,
        rows: rows.map((row) => {
          const cells = Array.isArray(row) ? row : [];
          return columns.map((_, cellIndex) => text(cells[cellIndex]));
        }),
      };
    }
    if (section.type === "checklist") {
      const items = Array.isArray(section.items) ? section.items.slice(0, 80).map((entry) => text(entry)) : [];
      return { id, type: "checklist", title: text(section.title, 80), items };
    }
    if (section.type === "signoff") {
      const roles = Array.isArray(section.roles) ? section.roles.slice(0, 20).map((role) => text(role, 40)).filter(Boolean) : [];
      return { id, type: "signoff", title: text(section.title, 80), roles: roles.length > 0 ? roles : ["经办"] };
    }
    throw new Error("格式段落类型不正确");
  });
  if (JSON.stringify(sections).length > 200_000) throw new Error("格式段落过长");
  return sections;
}

function requireText(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label}格式不正确`);
  return value;
}

function optionalText(value: unknown, label: string, max: number): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw new Error(`${label}格式不正确`);
  return value.trim().slice(0, max);
}

function requireChoice(value: unknown, label: string, allowed: readonly string[], fallback: string): string {
  if (value == null || value === "") return fallback;
  if (typeof value !== "string") throw new Error(`${label}格式不正确`);
  const next = value.trim() || fallback;
  if (!allowed.includes(next)) throw new Error(`${label}不在可选范围内`);
  return next;
}

async function repairDuplicateCodes(): Promise<void> {
  const rows = await sql<{ id: string; code: string }>(
    "select id, code from templates where deleted_at is null order by created_at, id",
  );
  const seen = new Set<string>();
  for (const row of rows) {
    if (!seen.has(row.code)) {
      seen.add(row.code);
      continue;
    }
    let suffix = 2;
    let next = `${row.code}-重号${suffix}`.slice(0, 80);
    while (seen.has(next) || rows.some((item) => item.code === next)) {
      suffix += 1;
      next = `${row.code}-重号${suffix}`.slice(0, 80);
    }
    await sql("update templates set code = $2, updated_at = now() where id = $1", [row.id, next]);
    seen.add(next);
  }
}

async function assertUniqueCode(code: string, exceptId?: string): Promise<void> {
  const rows = await sql<{ id: string }>(
    "select id from templates where deleted_at is null and code = $1 and id <> $2",
    [code, exceptId ?? ""],
  );
  if (rows.length > 0) throw new Error("同一编号只能保留一份未删除的模板");
}

export function cleanTemplate(input: TemplateInput): TemplateInput {
  const name = requireText(input.name, "模板名称").trim();
  const code = requireText(input.code, "模板编号").trim();
  if (!name || name.length > 200) throw new Error("模板名称不能为空，且不超过 200 字");
  if (!code || code.length > 80) throw new Error("模板编号不能为空，且不超过 80 字");
  const rawBody = input.body ?? "";
  if (typeof rawBody !== "string") throw new Error("正文格式不正确");
  if (rawBody.length > 200_000) throw new Error("正文过长");
  const body = looksLikeHtml(rawBody) ? bodyToHtml(rawBody) : rawBody;
  const sections = cleanSections(input.sections);
  return {
    code,
    name,
    category: requireChoice(input.category, "类别", CATEGORIES, "过程表单"),
    stage: requireChoice(input.stage, "阶段", STAGES, "通用"),
    specialty: requireChoice(input.specialty, "专业", SPECIALTIES, "通用"),
    status: normalizeStatus(input.status == null ? "" : requireText(input.status, "状态")),
    version: optionalText(input.version, "版本", 80),
    summary: optionalText(input.summary, "摘要", 2000),
    usageNotes: optionalText(input.usageNotes, "使用说明", 4000),
    sourceNote: optionalText(input.sourceNote, "来源说明", 1000),
    sections,
    body,
    checkedSource: optionalText(input.checkedSource, "对照原件", 300),
    confirmedBy: optionalText(input.confirmedBy, "确认人", 80),
    clauseIds: Array.isArray(input.clauseIds) ? input.clauseIds.filter((id) => typeof id === "string").slice(0, 40) : undefined,
    refreshedClauseIds: Array.isArray(input.refreshedClauseIds)
      ? input.refreshedClauseIds.filter((id) => typeof id === "string").slice(0, 40)
      : [],
  };
}

function normalizeStatus(status: string): string {
  const value = status.trim() || "待核";
  if (!(STATUSES as readonly string[]).includes(value)) throw new Error("状态只能是现行、待确认、待核或历史");
  return value;
}

function pendingConfirmation(data: TemplateInput): { checkedSource: string; confirmedBy: string; confirmedAt: string | null } {
  if (data.status === "现行") throw new Error("现行需要确认后才能生效。请先提交为待确认。");
  if (data.status === "待确认" && !(data.checkedSource ?? "").trim()) {
    throw new Error("提交待确认前，请填写对照过的原件");
  }
  return {
    checkedSource: data.status === "待确认" ? (data.checkedSource ?? "").trim() : "",
    confirmedBy: "",
    confirmedAt: null,
  };
}

function contentChanged(current: TemplateRecord, data: TemplateInput): boolean {
  const sameText =
    current.code === data.code &&
    current.name === data.name &&
    current.category === data.category &&
    current.stage === data.stage &&
    current.specialty === data.specialty &&
    current.version === data.version &&
    current.summary === data.summary &&
    current.usageNotes === data.usageNotes &&
    current.sourceNote === data.sourceNote &&
    current.body === data.body &&
    JSON.stringify(current.sections) === JSON.stringify(data.sections);
  if (!sameText) return true;
  return Boolean(data.refreshedClauseIds && data.refreshedClauseIds.length > 0);
}

export async function createTemplate(input: TemplateInput): Promise<TemplateRecord> {
  await ensureSeed();
  const data = cleanTemplate(input);
  await assertUniqueCode(data.code);
  const confirm = pendingConfirmation(data);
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
  await linkClauses(id, data.clauseIds ?? [], data.clauseIds ?? []);
  const created = await getTemplate(id);
  if (!created) throw new Error("新建失败");
  return created;
}

export async function updateTemplate(id: string, input: TemplateInput, note: string): Promise<TemplateRecord> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  const data = cleanTemplate(input);
  await assertUniqueCode(data.code, id);
  let changed = contentChanged(current, data);
  if (!changed && data.clauseIds) {
    const { listClauseUses } = await import("@/lib/clauses");
    const before = (await listClauseUses(id)).map((item) => item.clauseId).sort().join(",");
    const after = [...data.clauseIds].sort().join(",");
    changed = before !== after;
  }
  if (current.status === "现行" && changed && data.status !== "历史") data.status = "待核";
  const keepCurrent = current.status === "现行" && !changed && data.status === "现行";
  const confirm = keepCurrent
    ? { checkedSource: current.checkedSource, confirmedBy: current.confirmedBy, confirmedAt: current.confirmedAt }
    : pendingConfirmation(data);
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
  const stale = await sql<{ id: string }>(
    "select id from template_revisions where template_id = $1 order by created_at desc offset 30",
    [id],
  );
  for (const row of stale) {
    await sql("delete from template_revisions where id = $1", [row.id]);
  }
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
  if (data.clauseIds) await linkClauses(id, data.clauseIds, data.refreshedClauseIds ?? []);
  const updated = await getTemplate(id);
  if (!updated) throw new Error("保存失败");
  return updated;
}

export async function softDelete(id: string): Promise<void> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  await sql("update templates set deleted_at=now(), updated_at=now() where id=$1", [id]);
}

export async function purgeTemplate(id: string): Promise<void> {
  const current = await getTemplate(id);
  if (!current || !current.deletedAt) throw new Error("只能彻底删除回收站里的模板");
  await sql("delete from template_clauses where template_id = $1", [id]);
  await sql("delete from fill_records where template_id = $1", [id]);
  await sql("delete from template_revisions where template_id = $1", [id]);
  await sql("delete from templates where id = $1 and deleted_at is not null", [id]);
  const { purgeUnusedImages } = await import("@/lib/images");
  await purgeUnusedImages();
}

export async function restoreTemplate(id: string): Promise<TemplateRecord> {
  const current = await getTemplate(id);
  if (!current || !current.deletedAt) throw new Error("回收站中没有这份模板");
  await assertUniqueCode(current.code, id);
  await sql("update templates set deleted_at=null, updated_at=now() where id=$1", [id]);
  if (current.status === "现行") {
    const rivals = await sql<{ id: string }>(
      "select id from templates where deleted_at is null and status = '现行' and code = $1 and id <> $2",
      [current.code, id],
    );
    if (rivals.length > 0) {
      await sql(
        "update templates set status='待核', checked_source='', confirmed_by='', confirmed_at=null, updated_at=now() where id=$1",
        [id],
      );
    }
  }
  const restored = await getTemplate(id);
  if (!restored) throw new Error("恢复失败");
  return restored;
}

export async function duplicateTemplate(id: string): Promise<TemplateRecord> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  let code = `${current.code}-副本`.slice(0, 80);
  for (let index = 2; index < 50; index += 1) {
    const taken = await sql<{ id: string }>("select id from templates where deleted_at is null and code = $1", [code]);
    if (taken.length === 0) break;
    code = `${current.code}-副本${index}`.slice(0, 80);
  }
  return createTemplate({
    ...current,
    code,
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
  return updateTemplate(
    templateId,
    { ...snapshot, status: snapshot.status === "现行" ? "待核" : snapshot.status, confirmedBy: "", checkedSource: snapshot.status === "待确认" ? snapshot.checkedSource : "" },
    "恢复到历史版本",
  );
}

export async function confirmTemplate(id: string, confirmedBy: string): Promise<{ template: TemplateRecord; demotedIds: string[] }> {
  const current = await getTemplate(id);
  if (!current || current.deletedAt) throw new Error("模板不存在");
  if (current.status !== "待确认") throw new Error("只有待确认的模板可以确认成为现行");
  if (!current.checkedSource.trim()) throw new Error("确认前，请填写对照过的原件");
  const by = confirmedBy.trim();
  if (!by) throw new Error("确认前，需要记下确认人");
  const { formalBlock } = await import("@/lib/formal");
  const blocked = await formalBlock({ ...current, status: "现行" });
  if (blocked) throw new Error(blocked);
  const rivals = await sql<{ id: string }>(
    "select id from templates where deleted_at is null and status = '现行' and code = $1 and id <> $2",
    [current.code, id],
  );
  for (const rival of rivals) {
    await sql(
      "update templates set status='历史', confirmed_by='', confirmed_at=null, updated_at=now() where id=$1",
      [rival.id],
    );
  }
  await sql(
    "update templates set status='现行', confirmed_by=$2, confirmed_at=now(), updated_at=now() where id=$1 and deleted_at is null",
    [id, by.slice(0, 80)],
  );
  const template = await getTemplate(id);
  if (!template) throw new Error("确认失败");
  return { template, demotedIds: rivals.map((row) => row.id) };
}
