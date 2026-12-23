import { rejectCrossSite } from "@/lib/csrf";
import { downloadName, templateMarkdown } from "@/lib/document";
import { templateDocx } from "@/lib/export-docx";
import { templatePdf } from "@/lib/export-pdf";
import { templateXlsx } from "@/lib/export-xlsx";
import type { TemplateInput, TemplateRecord } from "@/lib/types";

import { requireViewer } from "@/lib/viewer";

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const payload = (await request.json()) as { format?: string; template?: TemplateInput };
    const format = payload.format ?? "md";
    const input = payload.template;
    if (!input?.name?.trim() || !input?.code?.trim()) {
      return Response.json({ error: "请先填写模板名称和编号，再导出" }, { status: 400 });
    }
    const template = asRecord(input);
    if (format === "md") return fileResponse(templateMarkdown(template), downloadName(template, "md"), "text/markdown; charset=utf-8");
    if (format === "docx") {
      return fileResponse(await templateDocx(template), downloadName(template, "docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    }
    if (format === "xlsx") {
      return fileResponse(await templateXlsx(template), downloadName(template, "xlsx"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    if (format === "pdf") {
      return fileResponse(await templatePdf(template), downloadName(template, "pdf"), "application/pdf");
    }
    return Response.json({ error: "只支持导出 Word、PDF、Markdown、Excel" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "导出失败";
    return Response.json({ error: message }, { status: 400 });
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
