import { downloadName, templateMarkdown } from "@/lib/document";
import { templateDocx } from "@/lib/export-docx";
import { templatePdf } from "@/lib/export-pdf";
import { templateXlsx } from "@/lib/export-xlsx";
import { formalBlock } from "@/lib/formal";
import { getTemplate } from "@/lib/store";
import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const { id } = await context.params;
  const format = new URL(request.url).searchParams.get("format") ?? "md";
  const template = await getTemplate(id);
  if (!template || template.deletedAt) return Response.json({ error: "模板不存在" }, { status: 404 });
  const blocked = await formalBlock(template);
  if (blocked) return Response.json({ error: blocked }, { status: 409 });

  try {
    if (format === "md") {
      return fileResponse(templateMarkdown(template), downloadName(template, "md"), "text/markdown; charset=utf-8");
    }
    if (format === "docx") {
      const buffer = await templateDocx(template);
      return fileResponse(buffer, downloadName(template, "docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    }
    if (format === "pdf") {
      const buffer = await templatePdf(template);
      return fileResponse(buffer, downloadName(template, "pdf"), "application/pdf");
    }
    if (format === "xlsx") {
      const buffer = await templateXlsx(template);
      return fileResponse(buffer, downloadName(template, "xlsx"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    return Response.json({ error: "只支持导出 md、docx、pdf、xlsx" }, { status: 400 });
  } catch {
    return Response.json({ error: "这份模板暂时无法导出，请检查格式段落后再试。" }, { status: 400 });
  }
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
