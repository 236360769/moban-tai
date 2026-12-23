import {
  AlignmentType,
  Document,
  HeadingLevel,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingSide,
  TextWrappingType,
  VerticalPositionRelativeFrom,
  WidthType,
} from "docx";
import { htmlToBlocks, type TextRun as Run } from "@/lib/html";
import { getImage, imageIdFromSrc, imageSize } from "@/lib/images";
import { usageNotice } from "@/lib/notice";
import type { Section, TemplateRecord } from "@/lib/types";

function align(value?: string) {
  if (value === "center") return AlignmentType.CENTER;
  if (value === "right") return AlignmentType.RIGHT;
  if (value === "justify") return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

function runs(items: Run[]): TextRun[] {
  if (items.length === 0) return [new TextRun("")];
  return items.map(
    (item) =>
      new TextRun({
        text: item.text,
        bold: item.bold,
        italics: item.italic,
        underline: item.underline ? {} : undefined,
        strike: item.strike,
        size: item.fontSize ? item.fontSize * 2 : 24,
        font: item.fontFamily || "宋体",
      }),
  );
}

function cell(text: string, bold = false, images: Paragraph[] = []) {
  return new TableCell({
    width: { size: 2400, type: WidthType.DXA },
    children: [new Paragraph({ children: [new TextRun({ text, bold, font: "宋体", size: 21 })] }), ...images],
  });
}

async function imageParagraph(
  src: string,
  alt: string,
  widthHint?: number,
  wrap = "block",
  offsetX = 0,
  offsetY = 0,
): Promise<Paragraph> {
  const id = imageIdFromSrc(src);
  const image = id ? await getImage(id) : null;
  if (!image) return new Paragraph({ children: [new TextRun({ text: alt || "（图片缺失）", font: "宋体", italics: true })] });
  const size = imageSize(image.bytes, image.mime);
  const width = Math.min(widthHint ?? 420, 560);
  const height = Math.max(1, Math.round((size.height / Math.max(size.width, 1)) * width));
  const floating =
    wrap === "left" || wrap === "right" || wrap === "free"
      ? {
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.COLUMN,
            align: wrap === "right" ? HorizontalPositionAlign.RIGHT : HorizontalPositionAlign.LEFT,
            offset: wrap === "free" ? Math.max(0, offsetX) * 9525 : undefined,
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PARAGRAPH,
            offset: wrap === "free" ? Math.max(0, offsetY) * 9525 : 0,
          },
          wrap: {
            type: TextWrappingType.SQUARE,
            side: wrap === "right" ? TextWrappingSide.LEFT : TextWrappingSide.RIGHT,
          },
        }
      : wrap === "center"
        ? {
            horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, align: HorizontalPositionAlign.CENTER },
            verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
            wrap: { type: TextWrappingType.TOP_AND_BOTTOM },
          }
        : undefined;
  return new Paragraph({
    alignment: wrap === "center" ? AlignmentType.CENTER : AlignmentType.LEFT,
    children: [
      new ImageRun({
        type: image.mime === "image/png" ? "png" : "jpg",
        data: image.bytes,
        transformation: { width, height },
        floating,
      }),
    ],
  });
}

function sectionBlocks(section: Section): Array<Paragraph | Table> {
  if (section.type === "heading") {
    return [new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: section.text, bold: true, font: "宋体" })] })];
  }
  if (section.type === "paragraph") {
    return [new Paragraph({ children: [new TextRun({ text: section.text, font: "宋体", size: 24 })] })];
  }
  if (section.type === "fields") {
    return [
      new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: section.title, bold: true, font: "宋体" })] }),
      ...section.items.map(
        (item) => new Paragraph({ children: [new TextRun({ text: `${item.label}：${item.value}`, font: "宋体", size: 24 })] }),
      ),
    ];
  }
  if (section.type === "table") {
    return [
      new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: section.title, bold: true, font: "宋体" })] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({ children: section.columns.map((column) => cell(column, true)) }),
          ...section.rows.map((row) => new TableRow({ children: section.columns.map((_, index) => cell(row[index] ?? "")) })),
        ],
      }),
    ];
  }
  if (section.type === "checklist") {
    return [
      new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: section.title, bold: true, font: "宋体" })] }),
      ...section.items.map((item) => new Paragraph({ children: [new TextRun({ text: `☐ ${item}`, font: "宋体", size: 24 })] })),
    ];
  }
  return [
    new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: section.title, bold: true, font: "宋体" })] }),
    ...section.roles.map((role) => new Paragraph({ children: [new TextRun({ text: `${role}：`, font: "宋体", size: 24 })] })),
  ];
}

export async function templateDocx(template: TemplateRecord): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: template.name, bold: true, font: "宋体", size: 36 })],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${template.code}${template.version ? ` · ${template.version}` : ""} · ${template.status}`,
          font: "宋体",
          size: 21,
          color: "666666",
        }),
      ],
    }),
  ];
  const notice = usageNotice(template.status);
  if (notice) {
    children.push(new Paragraph({ children: [new TextRun({ text: notice, bold: true, font: "宋体", size: 24, color: "9A3412" })] }));
  }
  if (template.summary) children.push(new Paragraph({ children: [new TextRun({ text: template.summary, font: "宋体", size: 24 })] }));
  for (const section of template.sections) children.push(...sectionBlocks(section));
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: "正文", bold: true, font: "宋体" })] }));
  for (const block of htmlToBlocks(template.body)) {
    if (block.type === "heading") {
      const level = block.level === 1 ? HeadingLevel.HEADING_1 : block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3;
      children.push(new Paragraph({ heading: level, alignment: align(block.align), children: [new TextRun({ text: block.text, bold: true, font: "宋体" })] }));
    } else if (block.type === "list") {
      block.items.forEach((item, index) => {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: block.ordered ? `${index + 1}. ` : "• ", font: "宋体" }), ...runs(item)],
          }),
        );
      });
    } else if (block.type === "quote") {
      children.push(new Paragraph({ indent: { left: 420 }, children: runs(block.runs) }));
    } else if (block.type === "table") {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: await Promise.all(
            block.rows.map(async (row, rowIndex) =>
              new TableRow({
                children: await Promise.all(
                  row.map(async (item) =>
                    cell(
                      item.text,
                      rowIndex === 0,
                      await Promise.all(item.images.map((image) => imageParagraph(image.src, image.alt, image.width))),
                    ),
                  ),
                ),
              }),
            ),
          ),
        }),
      );
    } else if (block.type === "image") {
      children.push(await imageParagraph(block.src, block.alt, block.width ?? 480, block.wrap, block.offsetX, block.offsetY));
    } else {
      children.push(new Paragraph({ alignment: align(block.align), children: runs(block.runs) }));
    }
  }
  if (!template.body.trim()) {
    children.push(new Paragraph({ children: [new TextRun({ text: "（暂无正文）", font: "宋体", italics: true })] }));
  }
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBuffer(doc);
}
