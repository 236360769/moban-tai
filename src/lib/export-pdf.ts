import { readFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { htmlToBlocks, htmlToPlain } from "@/lib/html";
import type { Section, TemplateRecord } from "@/lib/types";

async function fontBytes(): Promise<Buffer> {
  const file = path.join(process.cwd(), "fonts", "DroidSansFallbackFull.ttf");
  try {
    return await readFile(file);
  } catch {
    throw new Error("缺少中文字体，无法导出 PDF");
  }
}

function writeSection(doc: PDFKit.PDFDocument, section: Section) {
  doc.moveDown(0.4);
  if (section.type === "heading") {
    doc.fontSize(14).text(section.text);
    return;
  }
  if (section.type === "paragraph") {
    doc.fontSize(11).text(section.text);
    return;
  }
  if (section.type === "fields") {
    doc.fontSize(12).text(section.title);
    doc.fontSize(11);
    for (const item of section.items) doc.text(`${item.label}：${item.value}`);
    return;
  }
  if (section.type === "table") {
    doc.fontSize(12).text(section.title);
    doc.fontSize(10).text(section.columns.join("    "));
    for (const row of section.rows) doc.text(section.columns.map((_, index) => row[index] ?? "").join("    "));
    return;
  }
  if (section.type === "checklist") {
    doc.fontSize(12).text(section.title);
    doc.fontSize(11);
    for (const item of section.items) doc.text(`☐ ${item}`);
    return;
  }
  doc.fontSize(12).text(section.title);
  doc.fontSize(11);
  for (const role of section.roles) doc.text(`${role}：`);
}

export async function templatePdf(template: TemplateRecord): Promise<Buffer> {
  const font = await fontBytes();
  const doc = new PDFDocument({ size: "A4", margin: 56 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.font(font);
  doc.fontSize(18).text(template.name);
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor("#555555").text(`${template.code}${template.version ? ` · ${template.version}` : ""} · ${template.status}`);
  doc.fillColor("#000000");
  if (template.summary) {
    doc.moveDown(0.6);
    doc.fontSize(11).text(template.summary);
  }
  for (const section of template.sections) writeSection(doc, section);
  doc.moveDown(0.8);
  doc.fontSize(14).text("正文");
  const blocks = htmlToBlocks(template.body);
  if (blocks.length === 0) {
    doc.fontSize(11).fillColor("#666666").text(htmlToPlain(template.body) || "（暂无正文）");
  }
  for (const block of blocks) {
    doc.moveDown(0.35);
    doc.fillColor("#000000");
    if (block.type === "heading") {
      doc.fontSize(block.level === 1 ? 16 : block.level === 2 ? 14 : 12).text(block.text, { align: align(block.align) });
    } else if (block.type === "list") {
      doc.fontSize(11);
      block.items.forEach((item, index) => {
        const text = item.map((run) => run.text).join("");
        doc.text(`${block.ordered ? `${index + 1}.` : "•"} ${text}`);
      });
    } else if (block.type === "quote") {
      doc.fontSize(11).fillColor("#333333").text(block.runs.map((run) => run.text).join(""), { indent: 16 });
    } else {
      const text = block.runs.map((run) => run.text).join("");
      const size = block.runs.find((run) => run.fontSize)?.fontSize ?? 11;
      doc.fontSize(size).text(text, { align: align(block.align) });
    }
  }
  doc.end();
  return done;
}

function align(value?: string): "left" | "center" | "right" | "justify" {
  if (value === "center" || value === "right" || value === "justify") return value;
  return "left";
}
