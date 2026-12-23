import { listClauseUses, missingMandatory } from "@/lib/clauses";
import type { TemplateRecord } from "@/lib/types";

export async function formalBlock(template: TemplateRecord): Promise<string | null> {
  if (template.status !== "现行") return null;
  const [missing, uses] = await Promise.all([
    missingMandatory(template.id, template.specialty),
    listClauseUses(template.id),
  ]);
  if (missing.length > 0) {
    return `现行模板还没有插入必用条款：${missing.map((item) => item.title).join("、")}。先补上条款，再导出或填写。`;
  }
  const stale = uses.filter((item) => item.stale);
  if (stale.length > 0) {
    return `现行模板里的条款已更新：${stale.map((item) => item.title).join("、")}。先换成新条款，并重新确认成为现行。`;
  }
  return null;
}
