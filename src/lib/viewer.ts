import { getIdentity, requireIdentity } from "../../cursor/identity";

export async function requireViewer(request: Request): Promise<Response | null> {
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
