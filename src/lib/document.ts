import type { Section, TemplateRecord } from "@/lib/types";
import { htmlToMarkdown, htmlToPlain } from "@/lib/html";
import { usageNotice } from "@/lib/notice";

export function sectionMarkdown(section: Section): string {
  if (section.type === "heading") return `## ${section.text}`;
  if (section.type === "paragraph") return section.text;
  if (section.type === "fields") {
    const items = section.items ?? [];
    return [`### ${section.title}`, ...items.map((item) => `- ${item.label}：${item.value}`)].join("\n");
  }
  if (section.type === "table") {
    const columns = section.columns ?? [];
    if (columns.length === 0) return `### ${section.title || "表格"}\n\n（表格没有列）`;
    const header = `| ${columns.join(" | ")} |`;
    const split = `| ${columns.map(() => "---").join(" | ")} |`;
    const rows = (section.rows ?? []).map((row) => `| ${columns.map((_, index) => row?.[index] ?? "").join(" | ")} |`);
    return [`### ${section.title}`, header, split, ...rows].join("\n");
  }
  if (section.type === "checklist") {
    return [`### ${section.title}`, ...(section.items ?? []).map((item) => `- [ ] ${item}`)].join("\n");
  }
  return [`### ${section.title}`, ...(section.roles ?? []).map((role) => `- ${role}：`)].join("\n");
}

export function templateMarkdown(template: TemplateRecord): string {
  const lines = [
    "---",
    `moban_id: ${template.id}`,
    `code: ${yamlScalar(template.code)}`,
    `name: ${yamlScalar(template.name)}`,
    `category: ${yamlScalar(template.category)}`,
    `stage: ${yamlScalar(template.stage)}`,
    `specialty: ${yamlScalar(template.specialty)}`,
    `status: ${yamlScalar(template.status)}`,
    `version: ${yamlScalar(template.version)}`,
    `updated_at: ${template.updatedAt}`,
    "---",
    "",
    `# ${template.name}`,
    "",
    ...(usageNotice(template.status) ? [usageNotice(template.status), ""] : []),
    template.summary,
    "",
    "## 使用说明",
    "",
    template.usageNotes || "暂无",
    "",
    `来源：${template.sourceNote || "未注明"}`,
    "",
    "## 格式",
    "",
    ...template.sections.flatMap((section) => [sectionMarkdown(section), ""]),
    "## 正文",
    "",
    htmlToMarkdown(template.body) || "（暂无正文）",
    "",
    "```html moban-body",
    template.body || "",
    "```",
    "",
    "```json moban-sections",
    JSON.stringify(template.sections, null, 2),
    "```",
    "",
  ];
  return lines.join("\n");
}

function yamlScalar(value: string): string {
  if (!value) return '""';
  if (/[:#\n"]/.test(value)) return JSON.stringify(value);
  return value;
}

export function templatePlain(template: TemplateRecord): string {
  const lines = [template.name, template.code, ""];
  for (const section of template.sections) lines.push(sectionMarkdown(section).replace(/^#+\s/gm, ""), "");
  const body = htmlToPlain(template.body);
  if (body) lines.push(body);
  return lines.join("\n");
}

export function downloadName(template: TemplateRecord, ext: string): string {
  const base = `${template.code}-${template.name}`.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
  return `${base}.${ext}`;
}
