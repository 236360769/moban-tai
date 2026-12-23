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
  return lines
    .map((line, index) => (line.trim() ? plainLineHtml(line.trim(), index) : ""))
    .join("");
}

export function bodyToHtml(value: string): string {
  if (!value.trim()) return "";
  return looksLikeHtml(value) ? sanitizeHtml(value) : plainToHtml(value);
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
    if (key === "font-family" && /^[\w\s\u4e00-\u9fff",'-]{1,80}$/.test(value)) kept.push(`font-family: ${value}`);
  }
  return kept.join("; ");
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
    const attrs: string[] = [];
    const style = /style\s*=\s*("([^"]*)"|'([^']*)')/i.exec(rawAttrs);
    const styleValue = style?.[2] ?? style?.[3] ?? "";
    const cleaned = safeStyle(styleValue);
    if (cleaned && (tag === "p" || tag === "h1" || tag === "h2" || tag === "h3" || tag === "div" || tag === "span" || tag === "li")) {
      attrs.push(`style="${cleaned}"`);
    }
    return attrs.length ? `<${tag} ${attrs.join(" ")}>` : `<${tag}>`;
  });
}

export function htmlToPlain(value: string): string {
  const html = bodyToHtml(value);
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h1|h2|h3|li|blockquote|div)>/gi, "\n")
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

export function htmlToMarkdown(value: string): string {
  const html = bodyToHtml(value);
  if (!html) return "";
  const blocks: string[] = [];
  const pattern = /<(h1|h2|h3|p|blockquote|ul|ol)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let cursor = 0;
  while ((match = pattern.exec(html))) {
    const loose = html.slice(cursor, match.index).trim();
    if (loose) blocks.push(inlineMarkdown(loose));
    const tag = match[1].toLowerCase();
    const inner = match[3];
    if (tag === "h1") blocks.push(`# ${inlineMarkdown(inner)}`);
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
  | { type: "quote"; runs: TextRun[] };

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
  const pattern = /<(h1|h2|h3|p|blockquote|ul|ol)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const tag = match[1].toLowerCase();
    const align = alignOf(match[2]);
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
