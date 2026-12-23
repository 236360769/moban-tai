const ALLOWED = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "h1",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
  "span",
  "div",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "colgroup",
  "col",
  "img",
]);

export function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function plainLineHtml(line: string, index: number): string {
  const markdownHeading = /^(#{1,3})\s+(.+)$/.exec(line);
  if (markdownHeading) {
    const tag = markdownHeading[1].length === 1 ? "h1" : markdownHeading[1].length === 2 ? "h2" : "h3";
    return `<${tag}>${escapeHtml(markdownHeading[2])}</${tag}>`;
  }
  const text = escapeHtml(line);
  if (index === 0 && line.length <= 40 && !/[：:。；;]/.test(line)) return `<h1 style="text-align: center">${text}</h1>`;
  if (/^第[一二三四五六七八九十百千零〇]+条\s+[^0-9]/.test(line) && line.length <= 40) return `<h2>${text}</h2>`;
  if (/^附件[一二三四五六七八九十0-9]+/.test(line) && line.length <= 40) return `<h2>${text}</h2>`;
  if (line === "当事人信息" || line === "鉴于" || line === "签署页" || line === "合同签署") return `<h3>${text}</h3>`;
  return `<p>${text}</p>`;
}

export function plainToHtml(value: string): string {
  const text = value.replaceAll("\r\n", "\n").trim();
  if (!text) return "";
  const lines = text.split("\n");
  if (lines.length === 1) return `<p>${escapeHtml(lines[0])}</p>`;
  const parts: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const table = plainTableAt(lines, index);
    if (table) {
      parts.push(table.html);
      index = table.next;
      continue;
    }
    const line = lines[index]?.trim() ?? "";
    if (line) parts.push(plainLineHtml(line, index));
    index += 1;
  }
  return parts.join("");
}

function plainTableAt(lines: string[], index: number): { html: string; next: number } | null {
  const at = (offset: number) => lines[index + offset]?.trim() ?? "";
  if (at(0) === "参数项" && at(1) === "数值 / 说明") {
    return takePairs(lines, index, 2, 5);
  }
  if (at(0) === "设备型号 / 吨位" && at(1).startsWith("单价（元 / 台班或元 / 小时") && at(2) === "备注") {
    return takeRows(lines, index, 3, 3);
  }
  if (at(0) === "序号" && at(1) === "设备名称 / 型号" && at(8) === "操作证号（Q2）") {
    return takeRows(lines, index, 9, 2);
  }
  if (at(0) === "项目" && at(1) === "内容" && at(2) === "结算周期 / 单号") {
    return takePairs(lines, index, 2, 8);
  }
  if (at(0) === "项目" && at(1) === "内容" && at(2) === "作业日期 / 地点") {
    return takePairs(lines, index, 2, 7);
  }
  return null;
}

function takePairs(lines: string[], index: number, columns: number, rows: number): { html: string; next: number } | null {
  return takeRows(lines, index, columns, rows);
}

function takeRows(lines: string[], index: number, columns: number, bodyRows: number): { html: string; next: number } | null {
  const total = columns * (1 + bodyRows);
  const cells: string[] = [];
  for (let offset = 0; offset < total; offset += 1) {
    const cell = lines[index + offset]?.trim() ?? "";
    if (!cell) return null;
    cells.push(cell);
  }
  const header = cells.slice(0, columns);
  const body = cells.slice(columns);
  const head = `<tr>${header.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr>`;
  const rows: string[] = [];
  for (let row = 0; row < bodyRows; row += 1) {
    const slice = body.slice(row * columns, row * columns + columns);
    rows.push(`<tr>${slice.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`);
  }
  return { html: `<table><tbody>${head}${rows.join("")}</tbody></table>`, next: index + total };
}

export function bodyToHtml(value: string): string {
  if (!value.trim()) return "";
  if (!looksLikeHtml(value)) return plainToHtml(value);
  const html = sanitizeHtml(value);
  if (/<(p|div|h1|h2|h3|ul|ol|table|blockquote)\b/i.test(html)) return html;
  return html.replaceAll("\n", "<br>");
}

function safeStyle(style: string): string {
  const kept: string[] = [];
  for (const part of style.split(";")) {
    const [rawKey, ...rest] = part.split(":");
    const key = rawKey?.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (!key || !value) continue;
    if (key === "text-align" && /^(left|center|right|justify)$/.test(value)) kept.push(`text-align: ${value}`);
    if (key === "font-size" && /^\d{1,2}(\.\d+)?(px|pt)$/.test(value)) kept.push(`font-size: ${value}`);
    if (key === "font-family" && /^[\w\s\u4e00-\u9fff-]{1,40}$/.test(value)) kept.push(`font-family: ${value}`);
  }
  return kept.join("; ");
}

function clampOffset(value: string): number {
  const number = Number(value);
  if (!Number.isInteger(number)) return 0;
  return Math.min(640, Math.max(0, number));
}

function attr(rawAttrs: string, name: string): string {
  const match = new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(rawAttrs);
  return (match?.[2] ?? match?.[3] ?? "").trim();
}

export function sanitizeHtml(input: string): string {
  const withoutDanger = input
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  return withoutDanger.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    const closing = full.startsWith("</");
    if (!ALLOWED.has(tag)) return "";
    if (closing) return `</${tag}>`;
    if (tag === "br") return "<br>";
    if (tag === "img") {
      const src = attr(rawAttrs, "src");
      if (!/^\/api\/images\/[0-9a-f-]{36}$/i.test(src)) return "";
      const alt = escapeHtml(attr(rawAttrs, "alt")).slice(0, 120);
      const width = Number(attr(rawAttrs, "width"));
      const height = Number(attr(rawAttrs, "height"));
      const widthAttr = Number.isInteger(width) && width >= 40 && width <= 1200 ? ` width="${width}"` : "";
      const heightAttr = Number.isInteger(height) && height >= 20 && height <= 1600 ? ` height="${height}"` : "";
      const wrap = attr(rawAttrs, "data-wrap");
      const wrapAttr = /^(inline|left|right|center|block|free)$/.test(wrap) ? ` data-wrap="${wrap}"` : ` data-wrap="block"`;
      const offsetX = clampOffset(attr(rawAttrs, "data-x"));
      const offsetY = clampOffset(attr(rawAttrs, "data-y"));
      const offsetAttr = wrap === "free" ? ` data-x="${offsetX}" data-y="${offsetY}" style="margin-left: ${offsetX}px; margin-top: ${offsetY}px"` : "";
      return `<img src="${src}" alt="${alt}"${widthAttr}${heightAttr}${wrapAttr}${offsetAttr}>`;
    }
    const attrs: string[] = [];
    const style = /style\s*=\s*("([^"]*)"|'([^']*)')/i.exec(rawAttrs);
    const styleValue = style?.[2] ?? style?.[3] ?? "";
    const cleaned = safeStyle(styleValue);
    if (cleaned && (tag === "p" || tag === "h1" || tag === "h2" || tag === "h3" || tag === "div" || tag === "span" || tag === "li" || tag === "td" || tag === "th")) {
      attrs.push(`style="${escapeHtml(cleaned)}"`);
    }
    if (tag === "td" || tag === "th") {
      for (const name of ["colspan", "rowspan"]) {
        const span = Number(attr(rawAttrs, name));
        if (Number.isInteger(span) && span > 1 && span <= 20) attrs.push(`${name}="${span}"`);
      }
    }
    return attrs.length ? `<${tag} ${attrs.join(" ")}>` : `<${tag}>`;
  });
}

export function htmlToPlain(value: string): string {
  const html = bodyToHtml(value);
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h1|h2|h3|li|blockquote|div|tr)>/gi, "\n")
    .replace(/<\/(td|th)>/gi, "\t")
    .replace(/<img\b[^>]*>/gi, "\n[图片]\n")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function inlineMarkdown(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<u>([\s\S]*?)<\/u>/gi, "$1")
    .replace(/<s>([\s\S]*?)<\/s>/gi, "~~$1~~")
    .replace(/<span[^>]*>([\s\S]*?)<\/span>/gi, "$1")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .trim();
}

function tableMarkdown(tableHtml: string): string {
  const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
    [...row[1].matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi)].map((cell) => {
      const images = [...cell[2].matchAll(/<img\b([^>]*)>/gi)].map((image) => {
        const src = attr(image[1] ?? "", "src");
        const alt = attr(image[1] ?? "", "alt") || "图片";
        return src ? `![${alt}](${src})` : "";
      });
      const text = inlineMarkdown(cell[2]).replaceAll("|", "\\|");
      return [text, ...images].filter(Boolean).join(" ") || " ";
    }),
  );
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((row) => row.length), 1);
  const normalized = rows.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? " "));
  const header = `| ${normalized[0].join(" | ")} |`;
  const split = `| ${normalized[0].map(() => "---").join(" | ")} |`;
  return [header, split, ...normalized.slice(1).map((row) => `| ${row.join(" | ")} |`)].join("\n");
}

export function htmlToMarkdown(value: string): string {
  const html = bodyToHtml(value);
  if (!html) return "";
  const blocks: string[] = [];
  const pattern = /<(h1|h2|h3|p|blockquote|ul|ol|table)(\s[^>]*)?>([\s\S]*?)<\/\1>|<img\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  let cursor = 0;
  while ((match = pattern.exec(html))) {
    const loose = html.slice(cursor, match.index).trim();
    if (loose) blocks.push(inlineMarkdown(loose));
    if (!match[1]) {
      const src = attr(match[4] ?? "", "src");
      const alt = attr(match[4] ?? "", "alt") || "图片";
      if (src) blocks.push(`![${alt}](${src})`);
      cursor = match.index + match[0].length;
      continue;
    }
    const tag = match[1].toLowerCase();
    const inner = match[3];
    if (tag === "table") blocks.push(tableMarkdown(match[0]));
    else if (tag === "h1") blocks.push(`# ${inlineMarkdown(inner)}`);
    else if (tag === "h2") blocks.push(`## ${inlineMarkdown(inner)}`);
    else if (tag === "h3") blocks.push(`### ${inlineMarkdown(inner)}`);
    else if (tag === "blockquote") blocks.push(`> ${inlineMarkdown(inner)}`);
    else if (tag === "ul" || tag === "ol") {
      const items = [...inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((item, index) => {
        const text = inlineMarkdown(item[1]);
        return tag === "ol" ? `${index + 1}. ${text}` : `- ${text}`;
      });
      blocks.push(items.join("\n"));
    } else blocks.push(inlineMarkdown(inner));
    cursor = match.index + match[0].length;
  }
  const tail = html.slice(cursor).trim();
  if (tail) blocks.push(inlineMarkdown(tail));
  return blocks.filter(Boolean).join("\n\n");
}

export type DocBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string; align?: string }
  | { type: "paragraph"; runs: TextRun[]; align?: string }
  | { type: "list"; ordered: boolean; items: TextRun[][] }
  | { type: "quote"; runs: TextRun[] }
  | { type: "table"; rows: Array<Array<{ text: string; images: Array<{ src: string; alt: string; width?: number }> }>> }
  | { type: "image"; src: string; alt: string; width?: number; wrap?: string; offsetX?: number; offsetY?: number };

export type TextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  fontSize?: number;
  fontFamily?: string;
};

function alignOf(attrs: string | undefined): string | undefined {
  const match = /text-align:\s*(left|center|right|justify)/.exec(attrs ?? "");
  return match?.[1];
}

function parseRuns(html: string): TextRun[] {
  const runs: TextRun[] = [];
  const stack: Array<Partial<TextRun>> = [{}];
  const token = /<\/?([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = token.exec(html))) {
    if (match[3]) {
      const text = match[3]
        .replaceAll("&nbsp;", " ")
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"');
      if (text) runs.push({ ...stack[stack.length - 1], text });
      continue;
    }
    const tag = match[1].toLowerCase();
    const closing = match[0].startsWith("</");
    if (tag === "br") {
      runs.push({ ...stack[stack.length - 1], text: "\n" });
      continue;
    }
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const next = { ...stack[stack.length - 1] };
    if (tag === "strong" || tag === "b") next.bold = true;
    if (tag === "em" || tag === "i") next.italic = true;
    if (tag === "u") next.underline = true;
    if (tag === "s") next.strike = true;
    const style = /style="([^"]*)"/.exec(match[2] ?? "")?.[1] ?? "";
    const size = /font-size:\s*(\d+(?:\.\d+)?)(px|pt)/.exec(style);
    if (size) next.fontSize = size[2] === "pt" ? Number(size[1]) : Math.round(Number(size[1]) * 0.75);
    const family = /font-family:\s*([^;]+)/.exec(style)?.[1]?.replaceAll('"', "").trim();
    if (family) next.fontFamily = family;
    stack.push(next);
  }
  return runs.filter((run) => run.text);
}

export function htmlToBlocks(value: string): DocBlock[] {
  const html = bodyToHtml(value);
  const blocks: DocBlock[] = [];
  const pattern = /<(h1|h2|h3|p|blockquote|ul|ol|table)(\s[^>]*)?>([\s\S]*?)<\/\1>|<img\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    if (!match[1]) {
      const src = attr(match[4] ?? "", "src");
      const width = Number(attr(match[4] ?? "", "width"));
      if (src) {
        blocks.push({
          type: "image",
          src,
          alt: attr(match[4] ?? "", "alt"),
          width: Number.isInteger(width) ? width : undefined,
          wrap: attr(match[4] ?? "", "data-wrap") || "block",
          offsetX: clampOffset(attr(match[4] ?? "", "data-x")),
          offsetY: clampOffset(attr(match[4] ?? "", "data-y")),
        });
      }
      continue;
    }
    const tag = match[1].toLowerCase();
    const align = alignOf(match[2]);
    if (tag === "table") {
      const rows = [...match[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
        [...row[1].matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi)].map((cell) => ({
          text: htmlToPlain(cell[2]).replaceAll("[图片]", "").trim(),
          images: [...cell[2].matchAll(/<img\b([^>]*)>/gi)].flatMap((image) => {
            const src = attr(image[1] ?? "", "src");
            const width = Number(attr(image[1] ?? "", "width"));
            return src ? [{ src, alt: attr(image[1] ?? "", "alt"), width: Number.isInteger(width) ? width : undefined }] : [];
          }),
        })),
      );
      blocks.push({ type: "table", rows });
      continue;
    }
    if (tag === "h1" || tag === "h2" || tag === "h3") {
      blocks.push({ type: "heading", level: Number(tag[1]) as 1 | 2 | 3, text: htmlToPlain(match[3]), align });
    } else if (tag === "ul" || tag === "ol") {
      const items = [...match[3].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((item) => parseRuns(item[1]));
      blocks.push({ type: "list", ordered: tag === "ol", items });
    } else if (tag === "blockquote") {
      blocks.push({ type: "quote", runs: parseRuns(match[3]) });
    } else {
      blocks.push({ type: "paragraph", runs: parseRuns(match[3]), align });
    }
  }
  if (blocks.length === 0 && htmlToPlain(value)) {
    blocks.push({ type: "paragraph", runs: [{ text: htmlToPlain(value) }] });
  }
  return blocks;
}
