import { inflateRawSync } from "node:zlib";
import mammoth from "mammoth";
import { bodyToHtml, escapeHtml, sanitizeHtml } from "@/lib/html";
import { CATEGORIES, SPECIALTIES, STAGES, type Section, type TemplateInput } from "@/lib/types";

const MAX_BYTES = 8_000_000;
const MAX_INFLATED_MEMBER = 12_000_000;
const MAX_INFLATED_TOTAL = 20_000_000;

export async function importTemplateFile(filename: string, bytes: Buffer): Promise<TemplateInput> {
  if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new Error("文件不能为空，且不超过 8 MB");
  const lower = filename.toLowerCase();
  const base = filename.replace(/\.[^.]+$/, "").slice(0, 200) || "导入模板";
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".txt")) {
    return normalizeDraft(fromMarkdown(base, bytes.toString("utf8")));
  }
  if (lower.endsWith(".docx")) return normalizeDraft(await fromDocx(base, bytes));
  if (lower.endsWith(".xlsx")) return normalizeDraft(fromXlsx(base, bytes));
  if (lower.endsWith(".xls")) throw new Error("请先把 Excel 另存为 .xlsx 再导入");
  throw new Error("只支持导入 Word（.docx）、Markdown 和 Excel（.xlsx）");
}

function pickAllowed(value: string, allowed: readonly string[], fallback: string): string {
  return allowed.includes(value) ? value : fallback;
}

function normalizeDraft(draft: TemplateInput): TemplateInput {
  return {
    ...draft,
    category: pickAllowed(draft.category, CATEGORIES, "过程表单"),
    stage: pickAllowed(draft.stage, STAGES, "通用"),
    specialty: pickAllowed(draft.specialty, SPECIALTIES, "通用"),
  };
}

function blankDraft(name: string, sourceNote: string): TemplateInput {
  return {
    code: "",
    name,
    category: "过程表单",
    stage: "通用",
    specialty: "通用",
    status: "待核",
    version: "",
    summary: "",
    usageNotes: "",
    sourceNote,
    sections: [],
    body: "",
  };
}

function fromMarkdown(name: string, text: string): TemplateInput {
  const draft = blankDraft(name, "从 Markdown 导入");
  let body = text.replace(/^\uFEFF/, "");
  const front = /^---\n([\s\S]*?)\n---\n?/.exec(body);
  if (front) {
    body = body.slice(front[0].length);
    for (const line of front[1].split("\n")) {
      const index = line.indexOf(":");
      if (index < 0) continue;
      const key = line.slice(0, index).trim();
      const value = line.slice(index + 1).trim().replace(/^"|"$/g, "");
      if (key === "name" && value) draft.name = value.slice(0, 200);
      if (key === "code" && value) draft.code = value.slice(0, 80);
      if (key === "category" && value) draft.category = value;
      if (key === "stage" && value) draft.stage = value;
      if (key === "specialty" && value) draft.specialty = value;
      if (key === "version" && value) draft.version = value.slice(0, 80);
    }
  }
  const sectionsMatch = /```json moban-sections\n([\s\S]*?)```/.exec(body);
  if (sectionsMatch) {
    try {
      draft.sections = JSON.parse(sectionsMatch[1]) as Section[];
    } catch {
      draft.sections = [];
    }
  }
  const htmlMatch = /```html moban-body\n([\s\S]*?)```/.exec(body);
  if (htmlMatch) {
    draft.body = sanitizeHtml(htmlMatch[1]);
    return draft;
  }
  const parsed = splitMarkdown(body);
  if (draft.sections.length === 0) draft.sections = parsed.sections;
  draft.body = parsed.body;
  if (!draft.name || draft.name === name) {
    const heading = /^#\s+(.+)$/m.exec(body);
    if (heading) draft.name = heading[1].trim().slice(0, 200);
  }
  return draft;
}

function splitMarkdown(markdown: string): { sections: Section[]; body: string } {
  const sections: Section[] = [];
  const bodyLines: string[] = [];
  const lines = markdown.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim().startsWith("|") && lines[index + 1]?.includes("---")) {
      const tableLines = [line];
      index += 1;
      while (index + 1 < lines.length && lines[index + 1].trim().startsWith("|")) {
        index += 1;
        tableLines.push(lines[index]);
      }
      const cleaned = tableLines
        .filter((item) => !item.includes("---"))
        .map((item) => item.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim()));
      if (cleaned.length > 0) {
        sections.push({
          id: crypto.randomUUID(),
          type: "table",
          title: "导入表格",
          columns: cleaned[0],
          rows: cleaned.slice(1),
        });
      }
      continue;
    }
    const field = /^(.{1,30})[：:]\s*(.*)$/.exec(line.trim());
    if (field && !line.trim().startsWith("#")) {
      const last = sections.at(-1);
      if (last?.type === "fields") last.items.push({ label: field[1], value: field[2] });
      else sections.push({ id: crypto.randomUUID(), type: "fields", title: "导入字段", items: [{ label: field[1], value: field[2] }] });
      continue;
    }
    bodyLines.push(line);
  }
  return { sections, body: bodyToHtml(bodyLines.join("\n").trim()) };
}

async function fromDocx(name: string, bytes: Buffer): Promise<TemplateInput> {
  unzip(bytes);
  const result = await mammoth.convertToHtml({ buffer: bytes });
  const html = sanitizeHtml(result.value || "");
  const draft = blankDraft(name, "从 Word 导入");
  const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (heading) draft.name = heading[1].replace(/<[^>]+>/g, "").trim().slice(0, 200) || name;
  draft.sections = tablesFromHtml(html);
  draft.body = html.replace(/<table[\s\S]*?<\/table>/gi, "").trim();
  if (!draft.body) draft.body = "<p></p>";
  return draft;
}

function tablesFromHtml(html: string): Section[] {
  return [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((match, index) => {
    const rows = [...match[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
      [...row[1].matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi)].map((cell) => cell[2].replace(/<[^>]+>/g, "").trim()),
    );
    const columns = rows[0] ?? ["列1"];
    return {
      id: crypto.randomUUID(),
      type: "table" as const,
      title: `导入表格${index + 1}`,
      columns,
      rows: rows.slice(1).map((row) => columns.map((_, cellIndex) => row[cellIndex] ?? "")),
    };
  });
}

function fromXlsx(name: string, bytes: Buffer): TemplateInput {
  const files = unzip(bytes);
  const workbook = files.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const shared = parseSharedStrings(files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "");
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)];
  const rels = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8") ?? "";
  const draft = blankDraft(name, "从 Excel 导入");
  const bodyParts: string[] = [];
  sheets.forEach((sheet, index) => {
    const target = new RegExp(`Id="${sheet[2]}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? `worksheets/sheet${index + 1}.xml`;
    const path = target.startsWith("xl/") ? target : `xl/${target.replace(/^\.\//, "")}`;
    const xml = files.get(path)?.toString("utf8") ?? "";
    const rows = parseSheet(xml, shared);
    if (rows.length === 0) return;
    const title = decodeXml(sheet[1]);
    if (title === "模板信息") {
      for (const row of rows.slice(1)) {
        const key = row[0] ?? "";
        const value = row[1] ?? "";
        if (key === "名称" && value) draft.name = value.slice(0, 200);
        if (key === "编号" && value) draft.code = value.slice(0, 80);
        if (key === "版本" && value) draft.version = value.slice(0, 80);
        if (key === "类别" && value) draft.category = value;
        if (key === "阶段" && value) draft.stage = value;
        if (key === "专业" && value) draft.specialty = value;
        if (key === "摘要" && value) draft.summary = value.slice(0, 2000);
        if (key === "使用说明" && value) draft.usageNotes = value.slice(0, 4000);
      }
      return;
    }
    if (title === "正文") {
      for (const row of rows.slice(1)) {
        const text = row[1] ?? "";
        if (!text) continue;
        if ((row[0] ?? "").startsWith("标题")) bodyParts.push(`<h2>${escapeHtml(text)}</h2>`);
        else bodyParts.push(`<p>${escapeHtml(text)}</p>`);
      }
      return;
    }
    draft.sections.push({
      id: crypto.randomUUID(),
      type: "table",
      title,
      columns: rows[0].map((cell, cellIndex) => cell || `列${cellIndex + 1}`),
      rows: rows.slice(1),
    });
  });
  draft.body = bodyParts.join("") || "<p></p>";
  if (draft.sections.length === 0) {
    draft.sections = [{ id: crypto.randomUUID(), type: "paragraph", text: "已从 Excel 导入，请核对表格和正文。" }];
  }
  return draft;
}

function parseSharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((item) =>
    [...item[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((text) => decodeXml(text[1])).join(""),
  );
}

function parseSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cell of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(cell[1])?.[1] ?? "";
      const index = columnIndex(ref);
      const type = /t="([^"]+)"/.exec(cell[1])?.[1] ?? "";
      const inline = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(cell[2])?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(cell[2])?.[1] ?? "";
      const value = type === "s" ? shared[Number(raw)] ?? "" : decodeXml(inline ?? raw);
      while (cells.length < index) cells.push("");
      cells[index] = value;
    }
    if (cells.some((cell) => cell)) rows.push(cells);
  }
  return rows;
}

function columnIndex(name: string): number {
  let index = 0;
  for (const char of name) index = index * 26 + (char.charCodeAt(0) - 64);
  return Math.max(0, index - 1);
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function unzip(bytes: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let totalInflated = 0;
  let offset = bytes.length - 22;
  while (offset >= 0 && bytes.readUInt32LE(offset) !== 0x06054b50) offset -= 1;
  if (offset < 0) throw new Error("文件无法读取");
  const count = bytes.readUInt16LE(offset + 10);
  let cursor = bytes.readUInt32LE(offset + 16);
  for (let index = 0; index < count; index += 1) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error("文件无法读取");
    const method = bytes.readUInt16LE(cursor + 10);
    const compressed = bytes.readUInt32LE(cursor + 20);
    const uncompressed = bytes.readUInt32LE(cursor + 24);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const localOffset = bytes.readUInt32LE(cursor + 42);
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtra = bytes.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLength + localExtra;
    const data = bytes.subarray(start, start + compressed);
    if (uncompressed > MAX_INFLATED_MEMBER || totalInflated + uncompressed > MAX_INFLATED_TOTAL) {
      throw new Error("文件解开后过大");
    }
    const inflated = method === 0 ? Buffer.from(data) : inflateRawSync(data, { maxOutputLength: MAX_INFLATED_MEMBER });
    if (inflated.length > MAX_INFLATED_MEMBER) throw new Error("文件解开后过大");
    totalInflated += inflated.length;
    if (totalInflated > MAX_INFLATED_TOTAL) throw new Error("文件解开后过大");
    files.set(name, inflated);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
