import { rejectCrossSite } from "@/lib/csrf";
import { getSyncSettings, pullFromGitHub, recentSyncEvents, saveSyncSettings, syncAll, syncStatus } from "@/lib/sync";

import { requireViewer } from "@/lib/viewer";

export async function GET(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  try {
    const [settings, events] = await Promise.all([getSyncSettings(), recentSyncEvents()]);
    return Response.json({ settings, events, ...syncStatus() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "同步状态读取失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as {
      githubOwner?: string;
      githubRepo?: string;
      githubBranch?: string;
      knowledgePath?: string;
    };
    const settings = await saveSyncSettings({
      githubOwner: body.githubOwner ?? "",
      githubRepo: body.githubRepo ?? "",
      githubBranch: body.githubBranch ?? "main",
      knowledgePath: body.knowledgePath ?? "",
    });
    return Response.json({ settings });
  } catch (error) {
    const message = error instanceof Error ? error.message : "同步设置保存失败";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const denied = await requireViewer(request);
  if (denied) return denied;
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as { action?: string };
    if (body.action === "pull") return Response.json(await pullFromGitHub());
    if (body.action === "push") return Response.json(await syncAll());
    return Response.json({ error: "未知同步动作" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "同步失败";
    return Response.json({ error: message }, { status: 400 });
  }
}
