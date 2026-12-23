import { randomUUID } from "node:crypto";
import clauseSeed from "@/data/clauses.json";
import { sql } from "@/lib/db";
import { escapeHtml } from "@/lib/html";
import { SPECIALTIES, type ClauseRecord, type ClauseUse } from "@/lib/types";

type ClauseRow = {
  id: string;
  code: string;
  title: string;
  body: string;
  specialty: string;
  mandatory: boolean;
  updated_at: string | Date;
};

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapClause(row: ClauseRow): ClauseRecord {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    body: row.body,
    specialty: row.specialty,
    mandatory: Boolean(row.mandatory),
    updatedAt: iso(row.updated_at),
  };
}

export function clauseHtml(clause: Pick<ClauseRecord, "title" | "body">): string {
  const paragraphs = clause.body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  return `<h2>${escapeHtml(clause.title)}</h2>${paragraphs || "<p></p>"}`;
}

async function seedClauses(): Promise<void> {
  const rows = await sql<{ count: string | number }>("select count(*)::int as count from clauses");
  if (Number(rows[0]?.count ?? 0) > 0) return;
  for (const item of clauseSeed) {
    await sql(
      "insert into clauses (id, code, title, body, specialty, mandatory) values ($1,$2,$3,$4,$5,$6)",
      [randomUUID(), item.code, item.title, item.body, item.specialty, item.mandatory],
    );
  }
}

export async function listClauses(): Promise<ClauseRecord[]> {
  await seedClauses();
  const rows = await sql<ClauseRow>("select id, code, title, body, specialty, mandatory, updated_at from clauses order by specialty, title");
  return rows.map(mapClause);
}

export async function getClause(id: string): Promise<ClauseRecord | null> {
  await seedClauses();
  const rows = await sql<ClauseRow>("select id, code, title, body, specialty, mandatory, updated_at from clauses where id = $1", [id]);
  return rows[0] ? mapClause(rows[0]) : null;
}

function cleanClause(input: { code?: string; title?: string; body?: string; specialty?: string; mandatory?: boolean }) {
  const code = (input.code ?? "").trim();
  const title = (input.title ?? "").trim();
  const body = (input.body ?? "").trim();
  if (!code || code.length > 40) throw new Error("条款编号不能为空，且不超过 40 字");
  if (!title || title.length > 80) throw new Error("条款名称不能为空，且不超过 80 字");
  if (!body || body.length > 8000) throw new Error("条款内容不能为空，且不超过 8000 字");
  const specialty = (input.specialty ?? "").trim() || "通用";
  if (!(SPECIALTIES as readonly string[]).includes(specialty)) throw new Error("条款专业不在可选范围内");
  return {
    code,
    title,
    body,
    specialty,
    mandatory: Boolean(input.mandatory),
  };
}

export async function createClause(input: { code?: string; title?: string; body?: string; specialty?: string; mandatory?: boolean }): Promise<ClauseRecord> {
  const data = cleanClause(input);
  const id = randomUUID();
  await sql(
    "insert into clauses (id, code, title, body, specialty, mandatory) values ($1,$2,$3,$4,$5,$6)",
    [id, data.code, data.title, data.body, data.specialty, data.mandatory],
  );
  const created = await getClause(id);
  if (!created) throw new Error("条款保存失败");
  return created;
}

export async function updateClause(id: string, input: { code?: string; title?: string; body?: string; specialty?: string; mandatory?: boolean }): Promise<ClauseRecord> {
  const current = await getClause(id);
  if (!current) throw new Error("条款不存在");
  const data = cleanClause(input);
  await sql(
    "update clauses set code=$2, title=$3, body=$4, specialty=$5, mandatory=$6, updated_at=now() where id=$1",
    [id, data.code, data.title, data.body, data.specialty, data.mandatory],
  );
  const updated = await getClause(id);
  if (!updated) throw new Error("条款保存失败");
  return updated;
}

export async function deleteClause(id: string): Promise<void> {
  await sql("delete from template_clauses where clause_id = $1", [id]);
  await sql("delete from clauses where id = $1", [id]);
}

export async function listClauseUses(templateId: string): Promise<ClauseUse[]> {
  const rows = await sql<{
    clause_id: string;
    title: string;
    inserted_text: string;
    clause_updated_at: string | Date;
    updated_at: string | Date;
    mandatory: boolean;
    specialty: string;
  }>(
    `select tc.clause_id, c.title, tc.inserted_text, tc.clause_updated_at, c.updated_at, c.mandatory, c.specialty
     from template_clauses tc join clauses c on c.id = tc.clause_id
     where tc.template_id = $1
     order by c.title`,
    [templateId],
  );
  return rows.map((row) => ({
    clauseId: row.clause_id,
    title: row.title,
    insertedText: row.inserted_text,
    stale: new Date(row.updated_at).getTime() > new Date(row.clause_updated_at).getTime(),
    mandatory: Boolean(row.mandatory),
    specialty: row.specialty,
  }));
}

export async function linkClauses(templateId: string, clauseIds: string[], refreshedIds: string[] = []): Promise<void> {
  const unique = [...new Set(clauseIds)].slice(0, 40);
  const refreshed = new Set(refreshedIds);
  const previous = await sql<{ clause_id: string; inserted_text: string; clause_updated_at: string | Date }>(
    "select clause_id, inserted_text, clause_updated_at from template_clauses where template_id = $1",
    [templateId],
  );
  const kept = new Map(previous.map((row) => [row.clause_id, row]));
  await sql("delete from template_clauses where template_id = $1", [templateId]);
  for (const clauseId of unique) {
    const clause = await getClause(clauseId);
    if (!clause) continue;
    const old = kept.get(clauseId);
    const useCurrent = !old || refreshed.has(clauseId);
    await sql(
      `insert into template_clauses (template_id, clause_id, inserted_text, clause_updated_at)
       values ($1,$2,$3,$4)`,
      [
        templateId,
        clause.id,
        useCurrent ? clauseHtml(clause) : old.inserted_text,
        useCurrent ? clause.updatedAt : old.clause_updated_at,
      ],
    );
  }
}

export async function missingMandatory(templateId: string, specialty: string): Promise<ClauseRecord[]> {
  const clauses = await listClauses();
  const uses = await listClauseUses(templateId);
  const used = new Set(uses.map((item) => item.clauseId));
  return clauses.filter((clause) => clause.mandatory && (clause.specialty === "通用" || clause.specialty === specialty) && !used.has(clause.id));
}
