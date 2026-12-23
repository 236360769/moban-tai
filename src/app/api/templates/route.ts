import { rejectCrossSite } from "@/lib/csrf";
import { createTemplate, listTemplates } from "@/lib/store";
import type { TemplateInput } from "@/lib/types";

export async function GET(request: Request) {
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  try {
    const templates = await listTemplates(trash);
    return Response.json({ templates });
  } catch (error) {
    const message = error instanceof Error ? error.message : "读取失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as TemplateInput;
    const template = await createTemplate(body);
    return Response.json({ template }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "新建失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
