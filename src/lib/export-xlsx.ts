import { htmlToBlocks, htmlToPlain } from "@/lib/html";
import { usageNotice } from "@/lib/notice";
import type { TemplateInput } from "@/lib/types";

type Sheet = { name: string; rows: string[][] };

export async function templateXlsx(template: TemplateInput): Promise<Buffer> {
  const sheets = recognizeSheets(template);
  return zipSheets(sheets);
}

function recognizeSheets(template: TemplateInput): Sheet[] {
  const used = new Set<string>();
  const sheets: Sheet[] = [
    {
      name: uniqueName("模板信息", used),
      rows: [
        ["项目", "内容"],
        ["名称", template.name],
        ["编号", template.code],
        ["版本", template.version],
        ["类别", template.category],
        ["阶段", template.stage],
        ["专业", template.specialty],
        ["状态", template.status],
        ["套用提示", usageNotice(template.status) || "现行模板，套用前仍须按当次项目核对"],
        ["摘要", template.summary],
        ["使用说明", template.usageNotes],
        ["来源", template.sourceNote],
      ],
    },
  ];

  const fields: string[][] = [["来源", "字段", "内容"]];
  for (const section of template.sections) {
    if (section.type === "fields") {
      for (const item of section.items) fields.push([section.title || "字段", item.label, item.value]);
    }
    if (section.type === "table") {
      sheets.push({
        name: uniqueName(section.title || "表格", used),
        rows: [section.columns, ...section.rows.map((row) => section.columns.map((_, index) => row[index] ?? ""))],
      });
    }
    if (section.type === "checklist") {
      sheets.push({
        name: uniqueName(section.title || "勾选", used),
        rows: [["事项", "状态"], ...section.items.map((item) => [item, "未勾选"])],
      });
    }
    if (section.type === "signoff") {
      sheets.push({
        name: uniqueName(section.title || "签署", used),
        rows: [["签署栏", "签字", "日期"], ...section.roles.map((role) => [role, "", ""])],
      });
    }
  }

  const blanks = new Set<string>();
  const bodyText = `${JSON.stringify(template.sections)}\n${htmlToPlain(template.body)}`;
  for (const match of bodyText.matchAll(/【[^】]{0,40}】|_{2,}|待填/g)) blanks.add(match[0]);
  for (const blank of blanks) fields.push(["正文待填", blank, ""]);
  if (fields.length > 1) sheets.push({ name: uniqueName("识别字段", used), rows: fields });

  const bodyRows: string[][] = [["类型", "内容"]];
  let tableIndex = 1;
  for (const block of htmlToBlocks(template.body)) {
    if (block.type === "heading") bodyRows.push([`标题${block.level}`, block.text]);
    else if (block.type === "paragraph" || block.type === "quote") bodyRows.push(["段落", block.runs.map((run) => run.text).join("")]);
    else if (block.type === "list") {
      block.items.forEach((item, index) => bodyRows.push([block.ordered ? `编号${index + 1}` : "条目", item.map((run) => run.text).join("")]));
    } else if (block.type === "image") bodyRows.push(["图片", block.alt || block.src]);
    else if (block.type === "table") {
      sheets.push({
        name: uniqueName(`正文表格${tableIndex}`, used),
        rows: block.rows.map((row) => row.map((cell) => cell.text)),
      });
      bodyRows.push(["表格", `正文表格${tableIndex}`]);
      tableIndex += 1;
    }
  }
  if (bodyRows.length === 1) bodyRows.push(["段落", htmlToPlain(template.body) || "（暂无正文）"]);
  sheets.push({ name: uniqueName("正文", used), rows: bodyRows });
  return sheets;
}

function uniqueName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[:\\/?*[\]]/g, "_").slice(0, 28) || "工作表";
  let name = base;
  let index = 2;
  while (used.has(name)) {
    name = `${base.slice(0, 26)}${index}`;
    index += 1;
  }
  used.add(name);
  return name;
}

function zipSheets(sheets: Sheet[]): Buffer {
  const files: Array<{ name: string; data: Buffer }> = [
    { name: "[Content_Types].xml", data: Buffer.from(contentTypes(sheets.length), "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rootRels(), "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbook(sheets), "utf8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRels(sheets.length), "utf8") },
    ...sheets.map((sheet, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      data: Buffer.from(sheetXml(sheet.rows), "utf8"),
    })),
  ];
  return zipStore(files);
}

function contentTypes(count: number): string {
  const sheets = Array.from({ length: count }, (_, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets}</Types>`;
}

function rootRels(): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
}

function workbook(sheets: Sheet[]): string {
  const items = sheets
    .map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${items}</sheets></workbook>`;
}

function workbookRels(count: number): string {
  const items = Array.from({ length: count }, (_, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
}

function sheetXml(rows: string[][]): string {
  const body = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, colIndex) => {
          const ref = `${columnName(colIndex)}${rowIndex + 1}`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function columnName(index: number): string {
  let name = "";
  let current = index + 1;
  while (current > 0) {
    const rem = (current - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    current = Math.floor((current - 1) / 26);
  }
  return name;
}

function xml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function zipStore(files: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const localFull = Buffer.concat([local, name, file.data]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralDir, end]);
}

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
