import { readFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { htmlToBlocks, htmlToPlain } from "@/lib/html";
import { getImage, imageIdFromSrc, imageSize } from "@/lib/images";
import { exportIdentity, usageNotice } from "@/lib/notice";
import type { Section, TemplateRecord } from "@/lib/types";

async function fontBytes(): Promise<Buffer> {
  const root = process.env.MOBAN_APP_ROOT?.trim() || process.cwd();
  const file = path.join(root, "fonts", "NotoSansSC-Regular.otf");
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
    writeTable(doc, [section.columns, ...section.rows.map((row) => section.columns.map((_, index) => row[index] ?? ""))]);
    return;
  }
  if (section.type === "checklist") {
    doc.fontSize(12).text(section.title);
    doc.fontSize(11);
    for (const item of section.items) doc.text(`□ ${item}`);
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
  doc.fontSize(10).fillColor("#555555").text(exportIdentity(template));
  doc.fillColor("#000000");
  const notice = usageNotice(template.status);
  if (notice) {
    doc.moveDown(0.3);
    doc.fontSize(11).fillColor("#9A3412").text(notice);
    doc.fillColor("#000000");
  }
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
    } else if (block.type === "table") {
      writeTable(doc, block.rows.map((row) => row.map((cell) => cell.text)));
      for (const row of block.rows) {
        for (const cell of row) {
          for (const image of cell.images) await writeImage(doc, image.src, image.alt, image.width);
        }
      }
    } else if (block.type === "image") {
      await writeImage(doc, block.src, block.alt, block.width);
    } else {
      const text = block.runs.map((run) => run.text).join("");
      const size = block.runs.find((run) => run.fontSize)?.fontSize ?? 11;
      doc.fontSize(size).text(text, { align: align(block.align) });
    }
  }
  doc.end();
  return done;
}

function writeTable(doc: PDFKit.PDFDocument, rows: string[][]) {
  if (rows.length === 0) return;
  const columns = Math.max(...rows.map((row) => row.length), 1);
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const colWidth = width / columns;
  const pad = 4;
  doc.fontSize(9);
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const cells = Array.from({ length: columns }, (_, index) => rows[rowIndex]?.[index] ?? "");
    const heights = cells.map((cell) => doc.heightOfString(cell || " ", { width: colWidth - pad * 2 }));
    const rowHeight = Math.max(18, ...heights) + pad * 2;
    if (doc.y + rowHeight > doc.page.height - doc.page.margins.bottom) doc.addPage();
    const top = doc.y;
    cells.forEach((cell, index) => {
      const x = left + index * colWidth;
      doc.rect(x, top, colWidth, rowHeight).stroke("#444444");
      doc.fillColor("#000000").text(cell, x + pad, top + pad, { width: colWidth - pad * 2 });
    });
    doc.y = top + rowHeight;
    doc.x = left;
  }
  doc.moveDown(0.4);
}

async function writeImage(doc: PDFKit.PDFDocument, src: string, alt: string, widthHint?: number) {
  const id = imageIdFromSrc(src);
  const image = id ? await getImage(id) : null;
  if (!image) {
    doc.fontSize(11).fillColor("#666666").text(alt || "（图片缺失）");
    return;
  }
  const size = imageSize(image.bytes, image.mime);
  const width = Math.min(widthHint ?? 420, 480);
  const height = Math.max(1, Math.round((size.height / Math.max(size.width, 1)) * width));
  if (doc.y + height > doc.page.height - 56) doc.addPage();
  doc.image(image.bytes, { width, height });
  doc.moveDown(0.4);
}

function align(value?: string): "left" | "center" | "right" | "justify" {
  if (value === "center" || value === "right" || value === "justify") return value;
  return "left";
}
