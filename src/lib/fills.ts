import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import type { FillRecord, TemplateRecord } from "@/lib/types";

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function recordFill(template: TemplateRecord, filledBy: string, format: string): Promise<void> {
  const by = filledBy.trim().slice(0, 80) || "已登录用户";
  await sql(
    `insert into fill_records
      (id, template_id, template_code, template_name, template_version, template_status, filled_by, format)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [randomUUID(), template.id, template.code, template.name, template.version, template.status, by, format],
  );
  await sql(
    `delete from fill_records
     where id in (
       select id from (
         select id from fill_records where template_id = $1 order by created_at desc offset 100
       ) older
     )`,
    [template.id],
  );
}

export async function listFills(templateId: string): Promise<FillRecord[]> {
  const rows = await sql<{
    id: string;
    template_id: string;
    template_code: string;
    template_name: string;
    template_version: string;
    template_status: string;
    filled_by: string;
    format: string;
    created_at: string | Date;
  }>(
    `select id, template_id, template_code, template_name, template_version, template_status, filled_by, format, created_at
     from fill_records where template_id = $1 order by created_at desc limit 20`,
    [templateId],
  );
  return rows.map((row) => ({
    id: row.id,
    templateId: row.template_id,
    templateCode: row.template_code,
    templateName: row.template_name,
    templateVersion: row.template_version,
    templateStatus: row.template_status,
    filledBy: row.filled_by,
    format: row.format,
    createdAt: iso(row.created_at),
  }));
}
