import { rejectCrossSite } from "@/lib/csrf";
import { publicError } from "@/lib/errors";
import { downloadName, templateMarkdown } from "@/lib/document";
import { templateDocx } from "@/lib/export-docx";
import { templatePdf } from "@/lib/export-pdf";
import { templateXlsx } from "@/lib/export-xlsx";
import { formalBlock } from "@/lib/formal";
import { recordFill } from "@/lib/fills";
import { cleanTemplate, getTemplate } from "@/lib/store";
import type { TemplateInput, TemplateRecord } from "@/lib/types";

import { requireViewer, viewerLabel } from "@/lib/viewer";

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const payload = (await request.json()) as {
      format?: string;
      template?: TemplateInput;
      sourceTemplateId?: string;
      filled?: boolean;
    };
    const format = payload.format ?? "md";
    const input = payload.template;
    if (typeof input?.name !== "string" || typeof input?.code !== "string" || !input.name.trim() || !input.code.trim()) {
      return Response.json({ error: "请先填写模板名称和编号，再导出" }, { status: 400 });
    }
    const sourceId = payload.sourceTemplateId?.trim() ?? "";
    const source = sourceId ? await getTemplate(sourceId) : null;
    if (sourceId && (!source || source.deletedAt)) return Response.json({ error: "模板不存在" }, { status: 404 });
    if (source) {
      const blocked = await formalBlock(source);
      if (blocked) return Response.json({ error: blocked }, { status: 409 });
    }
    const prepared = cleanTemplate(input);
    prepared.status = source ? source.status : prepared.status === "现行" ? "待核" : prepared.status;
    const template = asRecord(prepared);
    const file =
      format === "md"
        ? fileResponse(templateMarkdown(template), downloadName(template, "md"), "text/markdown; charset=utf-8")
        : format === "docx"
          ? fileResponse(await templateDocx(template), downloadName(template, "docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
          : format === "xlsx"
            ? fileResponse(await templateXlsx(template), downloadName(template, "xlsx"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            : format === "pdf"
              ? fileResponse(await templatePdf(template), downloadName(template, "pdf"), "application/pdf")
              : null;
    if (!file) return Response.json({ error: "只支持导出 Word、PDF、Markdown、Excel" }, { status: 400 });
    if (payload.filled && source) await recordFill(source, await viewerLabel(request), format);
    return file;
  } catch (error) {
    return Response.json({ error: publicError(error, "导出失败") }, { status: 400 });
  }
}

function asRecord(input: TemplateInput): TemplateRecord {
  const now = new Date().toISOString();
  return {
    ...input,
    id: "draft",
    name: input.name.trim(),
    code: input.code.trim(),
    syncPath: "",
    seeded: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    checkedSource: input.checkedSource ?? "",
    confirmedBy: input.confirmedBy ?? "",
    confirmedAt: input.confirmedAt ?? null,
  };
}

function fileResponse(body: string | Buffer, filename: string, type: string) {
  const encoded = encodeURIComponent(filename);
  const payload = typeof body === "string" ? body : new Uint8Array(body);
  return new Response(payload, {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename*=UTF-8''${encoded}`,
    },
  });
}
