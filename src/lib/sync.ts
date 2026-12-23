import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { templateMarkdown } from "@/lib/document";
import { getTemplate, listTemplates } from "@/lib/store";
import { CATEGORIES, SPECIALTIES, STAGES, type Section, type TemplateInput, type TemplateRecord } from "@/lib/types";
import { bodyToHtml } from "@/lib/html";

export type SyncSettings = {
  githubOwner: string;
  githubRepo: string;
  githubBranch: string;
  knowledgePath: string;
};

export type SyncResult = {
  ok: boolean;
  waitingForToken: boolean;
  message: string;
  path?: string;
};

const DEFAULTS: SyncSettings = {
  githubOwner: "236360769",
  githubRepo: "agent-skills",
  githubBranch: "main",
  knowledgePath: "knowledge-base/90-模板库/模板台同步",
};

function token(): string {
  return process.env.GITHUB_TOKEN?.trim() ?? "";
}

function safeSegment(value: string): string {
  return value.replace(/[\\/:*?"<>|]+/g, "_").replace(/\.\./g, "_").slice(0, 80) || "template";
}

export function syncFilePath(settings: SyncSettings, template: Pick<TemplateRecord, "id" | "code" | "name">): string {
  const folder = settings.knowledgePath.replace(/^\/+|\/+$/g, "");
  return `${folder}/${safeSegment(template.code)}-${safeSegment(template.name)}-${template.id.slice(0, 8)}.md`;
}

export async function getSyncSettings(): Promise<SyncSettings> {
  const rows = await sql<{
    github_owner: string;
    github_repo: string;
    github_branch: string;
    knowledge_path: string;
  }>("select github_owner, github_repo, github_branch, knowledge_path from sync_settings where id = 'default'");
  const row = rows[0];
  if (!row) return DEFAULTS;
  return {
    githubOwner: DEFAULTS.githubOwner,
    githubRepo: DEFAULTS.githubRepo,
    githubBranch: row.github_branch,
    knowledgePath: row.knowledge_path,
  };
}

export async function saveSyncSettings(input: SyncSettings): Promise<SyncSettings> {
  const next = {
    githubOwner: DEFAULTS.githubOwner,
    githubRepo: DEFAULTS.githubRepo,
    githubBranch: input.githubBranch.trim() || "main",
    knowledgePath: input.knowledgePath.trim().replace(/^\/+|\/+$/g, ""),
  };
  if (input.githubOwner.trim() !== DEFAULTS.githubOwner || input.githubRepo.trim() !== DEFAULTS.githubRepo) {
    throw new Error(`同步只能写到知识库仓库 ${DEFAULTS.githubOwner}/${DEFAULTS.githubRepo}`);
  }
  if (!/^[A-Za-z0-9_./\u4e00-\u9fff-]+$/.test(next.githubBranch) || next.githubBranch.includes("..")) {
    throw new Error("分支名不合法");
  }
  if (!next.knowledgePath || next.knowledgePath.includes("..") || next.knowledgePath.startsWith("/")) {
    throw new Error("知识库同步目录不合法");
  }
  await sql(
    `insert into sync_settings (id, github_owner, github_repo, github_branch, knowledge_path, updated_at)
     values ('default', $1, $2, $3, $4, now())
     on conflict (id) do update set
       github_owner = excluded.github_owner,
       github_repo = excluded.github_repo,
       github_branch = excluded.github_branch,
       knowledge_path = excluded.knowledge_path,
       updated_at = now()`,
    [next.githubOwner, next.githubRepo, next.githubBranch, next.knowledgePath],
  );
  return next;
}

async function record(templateId: string | null, action: string, status: string, message: string) {
  await sql("insert into sync_events (id, template_id, action, status, message) values ($1,$2,$3,$4,$5)", [
    randomUUID(),
    templateId,
    action,
    status,
    message.slice(0, 500),
  ]);
}

export async function recentSyncEvents() {
  return sql<{ action: string; status: string; message: string; created_at: string | Date }>(
    "select action, status, message, created_at from sync_events order by created_at desc limit 8",
  );
}

export function syncStatus() {
  return {
    tokenConfigured: token() !== "",
    vaultNote: "本机知识库 F:\\鱼鱼的大脑 不能从已发布软件直接写入。保存后会写到 GitHub 上的知识库副本，目录是 knowledge-base/90-模板库/模板台同步。",
  };
}

async function github(pathname: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`https://api.github.com${pathname}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token()}`,
      "user-agent": "zhaocai-moban-tai",
      "x-github-api-version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });
  return response;
}

async function readRemote(settings: SyncSettings, filePath: string): Promise<{ sha: string; content: string } | null> {
  const encoded = filePath.split("/").map(encodeURIComponent).join("/");
  const response = await github(
    `/repos/${settings.githubOwner}/${settings.githubRepo}/contents/${encoded}?ref=${encodeURIComponent(settings.githubBranch)}`,
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`读取 GitHub 失败（${response.status}）`);
  const data = (await response.json()) as { sha?: string; content?: string; encoding?: string };
  if (!data.sha || !data.content) return null;
  const content = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
  return { sha: data.sha, content };
}

async function writeRemote(settings: SyncSettings, filePath: string, content: string, message: string, sha?: string) {
  const encoded = filePath.split("/").map(encodeURIComponent).join("/");
  const response = await github(`/repos/${settings.githubOwner}/${settings.githubRepo}/contents/${encoded}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      message,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch: settings.githubBranch,
      sha,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`写入 GitHub 失败（${response.status}）${detail.includes("Bad credentials") ? "：令牌无效" : ""}`);
  }
}

async function deleteRemote(settings: SyncSettings, filePath: string, sha: string, message: string) {
  const encoded = filePath.split("/").map(encodeURIComponent).join("/");
  const response = await github(`/repos/${settings.githubOwner}/${settings.githubRepo}/contents/${encoded}`, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, sha, branch: settings.githubBranch }),
  });
  if (!response.ok && response.status !== 404) throw new Error(`删除 GitHub 文件失败（${response.status}）`);
}

export async function syncTemplate(id: string, action: "save" | "delete" | "restore"): Promise<SyncResult> {
  const template = await getTemplate(id);
  if (!template) return { ok: false, waitingForToken: false, message: "模板不存在" };
  if (!token()) {
    const message =
      action === "delete"
        ? "已移入回收站。尚未配置 GitHub 令牌，知识库和 GitHub 还没有删除对应文件。"
        : "已保存在模板台。尚未配置 GitHub 令牌，知识库和 GitHub 还没有写入。";
    await record(id, action, "waiting", message);
    return { ok: false, waitingForToken: true, message };
  }
  const settings = await getSyncSettings();
  const nextPath = syncFilePath(settings, template);
  try {
    if (action === "delete" || template.deletedAt) {
      const previous = template.syncPath || nextPath;
      const remote = await readRemote(settings, previous);
      if (remote) await deleteRemote(settings, previous, remote.sha, `模板台删除 ${template.code}`);
      await sql("update templates set sync_path = '' where id = $1", [id]);
      const message = `已从知识库副本和 GitHub 删除 ${previous}`;
      await record(id, "delete", "ok", message);
      return { ok: true, waitingForToken: false, message, path: previous };
    }
    if (template.syncPath && template.syncPath !== nextPath) {
      const old = await readRemote(settings, template.syncPath);
      if (old) await deleteRemote(settings, template.syncPath, old.sha, `模板台更名 ${template.code}`);
    }
    const remote = await readRemote(settings, nextPath);
    await writeRemote(
      settings,
      nextPath,
      templateMarkdown(template),
      `模板台同步 ${template.code} ${template.name}`,
      remote?.sha,
    );
    await sql("update templates set sync_path = $2 where id = $1", [id, nextPath]);
    const message = `已同步到知识库副本和 GitHub：${nextPath}`;
    await record(id, action, "ok", message);
    return { ok: true, waitingForToken: false, message, path: nextPath };
  } catch (error) {
    const message = error instanceof Error ? error.message : "同步失败";
    await record(id, action, "error", message);
    return { ok: false, waitingForToken: false, message };
  }
}

export async function syncAll(): Promise<SyncResult> {
  if (!token()) {
    const message = "尚未配置 GitHub 令牌，不能把模板库写到知识库和 GitHub。";
    await record(null, "push-all", "waiting", message);
    return { ok: false, waitingForToken: true, message };
  }
  const templates = await listTemplates(false);
  let failed = 0;
  for (const template of templates) {
    const result = await syncTemplate(template.id, "save");
    if (!result.ok) failed += 1;
  }
  const message = failed ? `有 ${failed} 份没有同步成功` : `已同步 ${templates.length} 份模板到知识库副本和 GitHub`;
  await record(null, "push-all", failed ? "error" : "ok", message);
  return { ok: failed === 0, waitingForToken: false, message };
}

function parseFront(markdown: string): Record<string, string> {
  const match = /^---\n([\s\S]*?)\n---/.exec(markdown);
  const data: Record<string, string> = {};
  if (!match) return data;
  for (const line of match[1].split("\n")) {
    const index = line.indexOf(":");
    if (index < 0) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value) as string;
      } catch {
        value = value.replace(/^"|"$/g, "");
      }
    }
    data[key] = value;
  }
  return data;
}

export async function pullFromGitHub(): Promise<SyncResult & { imported: number }> {
  if (!token()) {
    return { ok: false, waitingForToken: true, imported: 0, message: "尚未配置 GitHub 令牌，不能从知识库副本拉取。" };
  }
  const settings = await getSyncSettings();
  const folder = settings.knowledgePath.split("/").map(encodeURIComponent).join("/");
  const response = await github(
    `/repos/${settings.githubOwner}/${settings.githubRepo}/contents/${folder}?ref=${encodeURIComponent(settings.githubBranch)}`,
  );
  if (response.status === 404) {
    return { ok: true, waitingForToken: false, imported: 0, message: "同步目录还不存在。先保存或整库同步一次。" };
  }
  if (!response.ok) throw new Error(`读取同步目录失败（${response.status}）`);
  const files = (await response.json()) as Array<{ name: string; path: string; type: string }>;
  let imported = 0;
  let failed = 0;
  const { createTemplate, updateTemplate } = await import("@/lib/store");
  for (const file of files) {
    if (file.type !== "file" || !file.name.endsWith(".md") || file.name === "README.md") continue;
    try {
      const remote = await readRemote(settings, file.path);
      if (!remote) continue;
      const front = parseFront(remote.content);
      const sectionsMatch = /```json moban-sections\n([\s\S]*?)```/.exec(remote.content);
      let sections: Section[] = [];
      if (sectionsMatch) {
        try {
          sections = JSON.parse(sectionsMatch[1]) as Section[];
        } catch {
          sections = [];
        }
      }
      const htmlMatch = /```html moban-body\n([\s\S]*?)```/.exec(remote.content);
      const bodyMatch = /## 正文\n\n([\s\S]*?)\n```(?:html moban-body|json moban-sections)/.exec(remote.content);
      const bodyText = (htmlMatch?.[1] ?? bodyMatch?.[1] ?? "").trim();
      const remoteStatus = front.status === "历史" ? "历史" : "待核";
      const input: TemplateInput = {
        code: front.code || file.name.replace(/\.md$/, ""),
        name: front.name || front.code || "未命名模板",
        category: (CATEGORIES as readonly string[]).includes(front.category ?? "") ? front.category : "过程表单",
        stage: (STAGES as readonly string[]).includes(front.stage ?? "") ? front.stage : "通用",
        specialty: (SPECIALTIES as readonly string[]).includes(front.specialty ?? "") ? front.specialty : "通用",
        status: remoteStatus,
        version: front.version || "",
        summary: "",
        usageNotes: "",
        sourceNote: `从知识库同步目录拉取：${file.path}`,
        sections,
        body: bodyToHtml(bodyText === "（暂无正文）" ? "" : bodyText),
      };
      const existing = front.moban_id ? await getTemplate(front.moban_id) : null;
      if (existing && !existing.deletedAt) {
        if (new Date(front.updated_at || 0).getTime() > new Date(existing.updatedAt).getTime()) {
          await updateTemplate(
            existing.id,
            { ...input, status: existing.status === "现行" || existing.status === "待确认" ? existing.status : remoteStatus, summary: existing.summary, usageNotes: existing.usageNotes },
            "从知识库同步目录拉取",
          );
          imported += 1;
        }
      } else if (!existing) {
        const created = await createTemplate(input);
        await sql("update templates set sync_path = $2 where id = $1", [created.id, file.path]);
        imported += 1;
      }
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : "这份文件没有拉取成功";
      await record(null, "pull", "error", `${file.name}：${message}`);
    }
  }
  const message = failed
    ? `已更新 ${imported} 份，另有 ${failed} 份没有拉取成功`
    : imported
      ? `已从知识库同步目录更新 ${imported} 份`
      : "知识库同步目录没有比模板台更新的内容";
  await record(null, "pull", failed ? "error" : "ok", message);
  return { ok: failed === 0, waitingForToken: false, imported, message };
}
