import { timingSafeEqual } from "node:crypto";
import { getIdentity, requireIdentity } from "../../cursor/identity";

function rejectDesktopCaller(request: Request): Response | null {
  if (process.env.MOBAN_DESKTOP !== "1") return null;
  const expected = process.env.MOBAN_DESKTOP_TOKEN?.trim() ?? "";
  if (!expected) return Response.json({ error: "桌面版访问口令未就绪" }, { status: 503 });
  const host = request.headers.get("host") ?? "";
  if (host !== "127.0.0.1" && !host.startsWith("127.0.0.1:")) {
    return Response.json({ error: "已拒绝本机外部访问" }, { status: 401 });
  }
  const given = request.headers.get("x-moban-desktop") ?? "";
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return Response.json({ error: "已拒绝本机外部访问" }, { status: 401 });
  }
  return null;
}

export async function requireViewer(request: Request): Promise<Response | null> {
  const desktop = rejectDesktopCaller(request);
  if (desktop) return desktop;
  const identity = await requireIdentity(request);
  return identity instanceof Response ? identity : null;
}

export async function viewerLabel(request: Request): Promise<string> {
  const identity = await getIdentity(request);
  if (!identity.verified) return "";
  if (process.env.MOBAN_DESKTOP === "1") return "本机用户";
  if (identity.kind === "key") return identity.name.trim() || "接口调用";
  return identity.name.trim() || identity.email.trim() || "已登录用户";
}
