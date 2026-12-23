import { getIdentity } from "../../cursor/identity";

export async function viewerLabel(request: Request): Promise<string> {
  const identity = await getIdentity(request);
  if (!identity.verified) return "";
  if (identity.kind === "key") return identity.name.trim() || "接口调用";
  return identity.name.trim() || identity.email.trim() || "已登录用户";
}
