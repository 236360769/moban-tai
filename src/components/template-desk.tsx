"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ClauseLibrary } from "@/components/clause-library";
import { RichBody, RichEditor } from "@/components/rich-editor";
import { diffLines } from "@/lib/diff";
import { htmlToPlain } from "@/lib/html";
import { toast } from "sonner";
import {
  ArchiveRestore,
  BookMarked,
  ChevronDown,
  Copy,
  FilePlus2,
  History,
  Download,
  Library,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CATEGORIES,
  SPECIALTIES,
  STAGES,
  EDIT_STATUSES,
  STATUSES,
  type ClauseRecord,
  type ClauseUse,
  type FillRecord,
  type RevisionRecord,
  type Section,
  type TemplateInput,
  type TemplateRecord,
} from "@/lib/types";

const emptyDraft = (): TemplateInput => ({
  code: "",
  name: "",
  category: "过程表单",
  stage: "通用",
  specialty: "通用",
  status: "待核",
  version: "",
  summary: "",
  usageNotes: "",
  sourceNote: "手工新建",
  sections: [
    { id: crypto.randomUUID(), type: "heading", text: "新模板" },
    { id: crypto.randomUUID(), type: "paragraph", text: "在这里写模板说明或条款。" },
  ],
  body: "",
});

function NavButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${active ? "bg-primary text-primary-foreground [&_span]:text-primary-foreground/80" : "text-foreground hover:bg-muted"}`}
    >
      {children}
    </button>
  );
}

function statusClass(status: string) {
  if (status === "现行") return "bg-emerald-700 text-white";
  if (status === "待确认") return "bg-sky-700 text-white";
  if (status === "历史") return "bg-stone-500 text-white";
  return "bg-amber-600 text-white";
}

async function downloadExport(id: string, format: "docx" | "pdf" | "md" | "xlsx") {
  const response = await fetch(`/api/templates/${id}/export?format=${format}`);
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    toast.error(data.error || "导出失败");
    return;
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const header = response.headers.get("content-disposition") ?? "";
  const matched = /filename\*=UTF-8''([^;]+)/.exec(header);
  link.href = url;
  link.download = matched ? decodeURIComponent(matched[1]) : `template.${format}`;
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadDraft(
  template: TemplateInput,
  format: "docx" | "pdf" | "md" | "xlsx",
  source?: { id: string; filled?: boolean },
): Promise<boolean> {
  const response = await fetch("/api/export", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ format, template, sourceTemplateId: source?.id, filled: source?.filled === true }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    toast.error(data.error || "导出失败");
    return false;
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const header = response.headers.get("content-disposition") ?? "";
  const matched = /filename\*=UTF-8''([^;]+)/.exec(header);
  link.href = url;
  link.download = matched ? decodeURIComponent(matched[1]) : `template.${format}`;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

export function TemplateDesk() {
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [trash, setTrash] = useState<TemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("全部");
  const [stage, setStage] = useState("全部");
  const [status, setStatus] = useState("全部");
  const [view, setView] = useState<"library" | "trash">("library");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<TemplateInput | null>(null);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TemplateRecord | null>(null);
  const [fillOpen, setFillOpen] = useState(false);
  const [revisions, setRevisions] = useState<RevisionRecord[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [clauseOpen, setClauseOpen] = useState(false);
  const [clauseUses, setClauseUses] = useState<ClauseUse[]>([]);
  const [missingClauses, setMissingClauses] = useState<ClauseRecord[]>([]);
  const [fills, setFills] = useState<FillRecord[]>([]);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [syncNote, setSyncNote] = useState("");
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [pendingPurge, setPendingPurge] = useState<TemplateRecord | null>(null);
  const [versionNote, setVersionNote] = useState("");
  const [releaseUrl, setReleaseUrl] = useState("https://github.com/236360769/moban-tai/releases");
  const [syncSettings, setSyncSettings] = useState({
    githubOwner: "236360769",
    githubRepo: "agent-skills",
    githubBranch: "main",
    knowledgePath: "knowledge-base/90-模板库/模板台同步",
  });

  async function reload(keepId?: string | null) {
    setLoading(true);
    setError("");
    try {
      const [live, deleted] = await Promise.all([
        api<{ templates: TemplateRecord[] }>("/api/templates"),
        api<{ templates: TemplateRecord[] }>("/api/templates?trash=1"),
      ]);
      setTemplates(live.templates);
      setTrash(deleted.templates);
      const nextId = keepId ?? selectedId;
      if (nextId && ![...live.templates, ...deleted.templates].some((item) => item.id === nextId)) {
        setSelectedId(live.templates[0]?.id ?? null);
      } else if (!nextId) {
        setSelectedId(live.templates[0]?.id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "模板库读取失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Initial library load. The lint rule flags the loading flag set at the start of reload.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload(null);
    void api<{
      tokenConfigured: boolean;
      vaultNote: string;
      settings: typeof syncSettings;
    }>("/api/sync")
      .then((result) => {
        setTokenConfigured(result.tokenConfigured);
        setSyncNote(result.vaultNote);
        setSyncSettings(result.settings);
      })
      .catch(() => setSyncNote("同步状态暂时读不到。模板仍可在本台保存。"));
    void api<{ note: string; newer: boolean; releaseUrl: string }>("/api/version")
      .then((result) => {
        setReleaseUrl(result.releaseUrl);
        if (result.newer) setVersionNote(result.note);
      })
      .catch(() => undefined);
    // The sync status arrives after mount, same as the initial library load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId || editing || !templates.some((item) => item.id === selectedId)) return;
    void fetch(`/api/templates/${selectedId}`)
      .then(async (response) => {
        const data = (await response.json()) as { clauseUses?: ClauseUse[]; missingClauses?: ClauseRecord[]; fills?: FillRecord[] };
        setClauseUses(data.clauseUses ?? []);
        setMissingClauses(data.missingClauses ?? []);
        setFills(data.fills ?? []);
      })
      .catch(() => {
        setClauseUses([]);
        setMissingClauses([]);
        setFills([]);
      });
  }, [selectedId, editing, templates]);

  function closePanels() {
    setShowRevisions(false);
    setFillOpen(false);
    setRevisions([]);
  }

  const pool = view === "trash" ? trash : templates;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pool.filter((item) => {
      if (category !== "全部" && item.category !== category) return false;
      if (stage !== "全部" && item.stage !== stage) return false;
      if (status !== "全部" && item.status !== status) return false;
      if (!q) return true;
      const hay = `${item.name} ${item.code} ${item.summary} ${htmlToPlain(item.body)} ${item.usageNotes}`.toLowerCase();
      return hay.includes(q);
    });
  }, [pool, query, category, stage, status]);

  const selected = pool.find((item) => item.id === selectedId) ?? filtered[0] ?? null;
  const narrowed = Boolean(query.trim()) || category !== "全部" || stage !== "全部" || status !== "全部";

  function startCreate() {
    setCreating(true);
    setEditing(true);
    setDraft(emptyDraft());
    setSelectedId(null);
    setQuery("");
    setCategory("全部");
    setStage("全部");
    setStatus("全部");
    setView("library");
    setClauseOpen(false);
    setSyncOpen(false);
    setMobileDetail(true);
    closePanels();
  }

  function startEdit(item: TemplateRecord) {
    setCreating(false);
    setEditing(true);
    setMobileDetail(true);
    setClauseOpen(false);
    setSyncOpen(false);
    setDraft({
      code: item.code,
      name: item.name,
      category: item.category,
      stage: item.stage,
      specialty: item.specialty,
      status: item.status,
      version: item.version,
      summary: item.summary,
      usageNotes: item.usageNotes,
      sourceNote: item.sourceNote,
      sections: item.sections,
      body: item.body,
      checkedSource: item.checkedSource,
      confirmedBy: item.confirmedBy,
      clauseIds: clauseUses.map((itemUse) => itemUse.clauseId),
    });
  }

  async function saveDraft() {
    if (!draft) return;
    try {
      if (creating) {
        const result = await api<{ template: TemplateRecord; sync?: { message: string; ok: boolean } }>("/api/templates", {
          method: "POST",
          body: JSON.stringify(draft),
        });
        toast.success(result.sync?.ok ? "模板已新增，并已同步" : result.sync?.message || "模板已新增");
        setEditing(false);
        setCreating(false);
        setSelectedId(result.template.id);
        setMobileDetail(true);
        await reload(result.template.id);
      } else if (selected) {
        const result = await api<{ template: TemplateRecord; sync?: { message: string; ok: boolean } }>(`/api/templates/${selected.id}`, {
          method: "PUT",
          body: JSON.stringify({ ...draft, note: "保存格式与内容" }),
        });
        toast.success(
          result.template.status === "待核" && selected.status === "现行"
            ? "已保存。现行模板修改后回到待核，确认后才能再成为现行。"
            : result.sync?.ok
              ? "已保存，并同步到知识库和 GitHub"
              : result.sync?.message || "已保存，并留下修订记录",
        );
        setEditing(false);
        await reload(result.template.id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存失败");
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    try {
      const result = await api<{ sync?: { message: string; ok: boolean } }>(`/api/templates/${pendingDelete.id}`, { method: "DELETE" });
      toast.success(result.sync?.ok ? "已移入回收站，并同步删除" : result.sync?.message || "已移入回收站");
      setPendingDelete(null);
      setEditing(false);
      setMobileDetail(false);
      await reload(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "删除失败");
    }
  }

  async function purge(item: TemplateRecord) {
    try {
      await api(`/api/templates/${item.id}/purge`, { method: "POST", body: "{}" });
      toast.success("已从回收站彻底删除");
      setPendingPurge(null);
      setMobileDetail(false);
      await reload(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "彻底删除失败");
    }
  }

  async function downloadBackup() {
    const response = await fetch("/api/backup");
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || "备份导出失败");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "模板台整库备份.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function restoreBackupFile(file: File) {
    const raw = await file.text();
    const response = await fetch("/api/backup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw,
    });
    const data = (await response.json()) as { error?: string; templates?: number };
    if (!response.ok) throw new Error(data.error || "备份恢复失败");
    toast.success(`已从备份恢复 ${data.templates ?? 0} 份模板`);
    await reload(null);
  }

  async function restore(item: TemplateRecord) {
    try {
      await api(`/api/templates/${item.id}/restore`, { method: "POST", body: "{}" });
      toast.success("已恢复到模板库");
      setView("library");
      await reload(item.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "恢复失败");
    }
  }

  async function duplicate(item: TemplateRecord) {
    try {
      const result = await api<{ template: TemplateRecord }>(`/api/templates/${item.id}/duplicate`, {
        method: "POST",
        body: "{}",
      });
      toast.success("已复制一份，状态为待核");
      setMobileDetail(true);
      await reload(result.template.id);
      setSelectedId(result.template.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "复制失败");
    }
  }

  async function openRevisions(item: TemplateRecord) {
    try {
      const result = await api<{ revisions: RevisionRecord[] }>(`/api/templates/${item.id}/revisions`);
      setRevisions(result.revisions);
      setShowRevisions(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "修订记录读取失败");
    }
  }

  async function confirmCurrent(item: TemplateRecord) {
    try {
      const result = await api<{ template: TemplateRecord; demotedIds?: string[] }>(`/api/templates/${item.id}/confirm`, {
        method: "POST",
        body: "{}",
      });
      toast.success(result.demotedIds && result.demotedIds.length > 0 ? "已确认成为现行。同一编号的旧现行版已改为历史。" : "已确认成为现行");
      await reload(result.template.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "确认失败");
    }
  }

  async function rollback(revisionId: string) {
    if (!selected) return;
    try {
      await api(`/api/templates/${selected.id}/revisions`, {
        method: "POST",
        body: JSON.stringify({ revisionId }),
      });
      toast.success("已恢复到该修订");
      setShowRevisions(false);
      await reload(selected.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "恢复修订失败");
    }
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <aside className="hidden h-full w-56 shrink-0 flex-col border-r bg-white md:flex">
        <div className="border-b px-4 py-5">
          <p className="text-[11px] tracking-[0.16em] text-muted-foreground">招标 · 采购 · 合同</p>
          <h1 className="mt-1 text-lg font-semibold">招采合同模板台</h1>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-3">
          <NavButton active={view === "library" && !clauseOpen && !syncOpen} onClick={() => { setView("library"); setClauseOpen(false); setSyncOpen(false); setMobileDetail(false); closePanels(); }}>
            <Library />
            模板库
            <span className="ml-auto text-xs text-muted-foreground">{templates.length}</span>
          </NavButton>
          <NavButton active={clauseOpen} onClick={() => { setClauseOpen(true); setSyncOpen(false); }}>
            <BookMarked />
            条款库
          </NavButton>
          <NavButton active={view === "trash" && !clauseOpen && !syncOpen} onClick={() => { setView("trash"); setClauseOpen(false); setSyncOpen(false); setMobileDetail(false); closePanels(); }}>
            <Trash2 />
            回收站
            <span className="ml-auto text-xs text-muted-foreground">{trash.length}</span>
          </NavButton>
          <NavButton active={syncOpen} onClick={() => { setSyncOpen(true); setClauseOpen(false); }}>
            <RefreshCw />
            同步
          </NavButton>
        </nav>
        <div className="border-t p-3">
          <Button className="w-full" onClick={startCreate}>
            <FilePlus2 />
            新增模板
          </Button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="shrink-0 border-b bg-white px-4 py-3 md:px-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="md:hidden">
            <h1 className="text-lg font-semibold">招采合同模板台</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant={view === "library" && !clauseOpen && !syncOpen ? "default" : "outline"} onClick={() => { setView("library"); setClauseOpen(false); setSyncOpen(false); setMobileDetail(false); closePanels(); }}>模板库 {templates.length}</Button>
              <Button size="sm" variant={clauseOpen ? "default" : "outline"} onClick={() => { setClauseOpen(true); setSyncOpen(false); setMobileDetail(false); }}>条款库</Button>
              <Button size="sm" variant={view === "trash" ? "default" : "outline"} onClick={() => { setView("trash"); setClauseOpen(false); setSyncOpen(false); setMobileDetail(false); closePanels(); }}>回收站 {trash.length}</Button>
              <Button size="sm" variant={syncOpen ? "default" : "outline"} onClick={() => { setSyncOpen(true); setClauseOpen(false); setMobileDetail(false); }}>同步</Button>
              <Button size="sm" onClick={startCreate}>新增模板</Button>
            </div>
          </div>
          <div className="relative w-full md:max-w-md">
            <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" />
            <Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜名称、编号、正文" />
          </div>
          <p className="hidden text-sm text-muted-foreground md:block">待核模板先对照原件，再拿去套用。</p>
        </div>
      </header>
      {versionNote ? (
        <p className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-950 md:px-6">
          {versionNote}{" "}
          <a className="underline" href={releaseUrl} target="_blank" rel="noreferrer">
            打开发布页
          </a>
        </p>
      ) : null}

      <div className={`min-h-0 flex-1 ${!editing && (clauseOpen || syncOpen) ? "overflow-auto" : "overflow-hidden"}`}>
      {syncOpen ? (
        <div className="px-4 pt-4 md:px-6">
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-medium">知识库与 GitHub 同步</h2>
                <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{syncNote}</p>
                <p className="mt-1 text-sm">
                  {tokenConfigured ? "GitHub 令牌已配置。保存、删除和恢复时会自动同步。" : "还没有 GitHub 令牌。现在保存只写在模板台，配好令牌后会自动同步。"}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSyncOpen(false)}>关闭</Button>
            </div>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <p className="text-sm">GitHub 所有者：{syncSettings.githubOwner}</p>
              <p className="text-sm">仓库：{syncSettings.githubRepo}</p>
              <Field label="分支" value={syncSettings.githubBranch} onChange={(value) => setSyncSettings({ ...syncSettings, githubBranch: value })} />
              <Field label="知识库同步目录" value={syncSettings.knowledgePath} onChange={(value) => setSyncSettings({ ...syncSettings, knowledgePath: value })} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  void api("/api/sync", { method: "PUT", body: JSON.stringify(syncSettings) })
                    .then(() => toast.success("同步目录已保存"))
                    .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "同步设置保存失败"));
                }}
              >
                保存同步设置
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  void api<{ message: string }>("/api/sync", { method: "POST", body: JSON.stringify({ action: "push" }) })
                    .then((result) => toast.success(result.message))
                    .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "同步失败"));
                }}
              >
                把模板库同步出去
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  void api<{ message: string }>("/api/sync", { method: "POST", body: JSON.stringify({ action: "pull" }) })
                    .then(async (result) => {
                      toast.success(result.message);
                      await reload(selectedId);
                    })
                    .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "拉取失败"));
                }}
              >
                从知识库同步目录拉取
              </Button>
            </div>
            <div className="mt-4 border-t pt-4">
              <h3 className="font-medium">整库备份</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                本机知识库不能从已发布软件直接写回。可以把整库导出成备份文件，需要时再恢复。备份含模板、条款、图片和修订。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    void downloadBackup()
                      .then(() => toast.success("整库备份已开始下载"))
                      .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "备份导出失败"));
                  }}
                >
                  导出整库备份
                </Button>
                <label className="inline-flex">
                  <input
                    className="sr-only"
                    type="file"
                    accept="application/json,.json"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (!file) return;
                      void restoreBackupFile(file).catch((err: unknown) => toast.error(err instanceof Error ? err.message : "备份恢复失败"));
                    }}
                  />
                  <span className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm">从备份恢复</span>
                </label>
                <Button
                  variant="outline"
                  onClick={() => {
                    void api<{ removed: number }>("/api/images", { method: "DELETE" })
                      .then((result) => toast.success(result.removed ? `已清理 ${result.removed} 张未使用图片` : "没有未使用的图片"))
                      .catch((err: unknown) => toast.error(err instanceof Error ? err.message : "清理图片失败"));
                  }}
                >
                  清理未使用图片
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {clauseOpen ? <ClauseLibrary onClose={() => setClauseOpen(false)} /> : null}

      {!editing && (clauseOpen || syncOpen) ? null : (
      <div className="grid h-full min-h-0 gap-4 px-4 py-4 md:grid-cols-[300px_minmax(0,1fr)] md:px-6">
        <aside className={`min-h-0 flex-col gap-3 ${mobileDetail || editing ? "hidden md:flex" : "flex"}`}>
          <div className="grid shrink-0 grid-cols-3 gap-2">
            <FilterSelect label="类别" value={category} onChange={setCategory} options={["全部", ...CATEGORIES]} />
            <FilterSelect label="阶段" value={stage} onChange={setStage} options={["全部", ...STAGES]} />
            <FilterSelect label="状态" value={status} onChange={setStatus} options={["全部", ...STATUSES]} />
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-2xl border bg-white shadow-sm">
            {loading ? <p className="p-4 text-sm text-muted-foreground">正在读取模板库…</p> : null}
            {error ? <p className="p-4 text-sm text-destructive">{error}</p> : null}
            {!loading && !error && filtered.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {view === "trash"
                  ? narrowed
                    ? "回收站里没有符合当前搜索或筛选的模板。"
                    : "回收站是空的。"
                  : "没有符合条件的模板。可以换个筛选，或新增一份。"}
              </p>
            ) : null}
            <ul>
              {filtered.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setEditing(false);
                      setCreating(false);
                      setClauseOpen(false);
                      setSyncOpen(false);
                      setMobileDetail(true);
                      closePanels();
                    }}
                    className={`flex w-full flex-col gap-1 border-b px-3 py-3 text-left hover:bg-muted/70 ${selected?.id === item.id && !creating ? "border-l-2 border-l-primary bg-primary/15" : "border-l-2 border-l-transparent"}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{item.name}</span>
                      <Badge className={statusClass(item.status)}>{item.status}</Badge>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {item.code} · {item.category} · {item.stage}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <main className={`min-h-0 min-w-0 overflow-auto rounded-2xl border bg-white p-4 shadow-sm md:p-6 ${mobileDetail || editing || creating ? "block" : "hidden md:block"}`}>
          {editing && draft ? (
            <Editor
              draft={draft}
              creating={creating}
              onChange={setDraft}
              onCancel={() => {
                setEditing(false);
                setCreating(false);
                if (creating) setMobileDetail(false);
              }}
              onSave={() => void saveDraft()}
              clauseUses={clauseUses}
              sourceId={creating ? undefined : selected?.id}
            />
          ) : selected ? (
            <div className="flex flex-col gap-4">
              <Button className="w-fit md:hidden" variant="outline" size="sm" onClick={() => setMobileDetail(false)}>
                返回列表
              </Button>
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-semibold">{selected.name}</h2>
                    <Badge className={statusClass(selected.status)}>{selected.status}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selected.version?.startsWith(`${selected.code} ·`) ? selected.version : [selected.code, selected.version].filter(Boolean).join(" · ")}
                    {" · "}
                    {selected.category} · {selected.stage} · {selected.specialty}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2 md:flex-nowrap">
                  {view === "trash" ? (
                    <>
                      <Button onClick={() => void restore(selected)}>
                        <ArchiveRestore />
                        恢复
                      </Button>
                      <Button variant="outline" onClick={() => setPendingPurge(selected)}>
                        <Trash2 />
                        彻底删除
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button onClick={() => startEdit(selected)}>
                        <Pencil />
                        修改
                      </Button>
                      {selected.status === "待确认" ? (
                        <Button onClick={() => void confirmCurrent(selected)}>确认成为现行</Button>
                      ) : null}
                      <Button variant="outline" onClick={() => setFillOpen(true)}>
                        填写一份
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="outline" />}>
                          <Download />
                          导出
                          <ChevronDown />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-36 w-auto">
                          <DropdownMenuItem onClick={() => downloadExport(selected.id, "docx")}>Word</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => downloadExport(selected.id, "pdf")}>PDF</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => downloadExport(selected.id, "md")}>Markdown</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => downloadExport(selected.id, "xlsx")}>Excel</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="更多操作" />}>
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-36 w-auto">
                          <DropdownMenuItem onClick={() => void duplicate(selected)}>
                            <Copy />
                            复制
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              if (showRevisions) {
                                setShowRevisions(false);
                                return;
                              }
                              void openRevisions(selected);
                            }}
                          >
                            <History />
                            修订
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onClick={() => setPendingDelete(selected)}>
                            <Trash2 />
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </div>
              </div>

              {selected.status !== "现行" ? (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  这份模板当前是「{selected.status}」。套用前先对照原件和使用说明，不要把历史审批栏或旧签约主体直接拿去用。导出文件会标明「待核，不得直接套用」。
                  {selected.status === "待确认" ? " 确认成为现行后，同一编号的其他现行版会改为历史。" : ""}
                </p>
              ) : (
                <p className="rounded-lg border px-3 py-2 text-sm">
                  已对照原件：{selected.checkedSource || "未记录"}。确认人：{selected.confirmedBy || "未记录"}
                  {selected.confirmedAt ? `。确认时间：${new Date(selected.confirmedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}` : ""}
                </p>
              )}
              {view !== "trash" && clauseUses.some((item) => item.stale) ? (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  条款库里有更新：{clauseUses.filter((item) => item.stale).map((item) => item.title).join("、")}。打开修改后可换成新条款。
                </p>
              ) : null}
              {view !== "trash" && missingClauses.length > 0 ? (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  还没有插入必用条款：{missingClauses.map((item) => item.title).join("、")}。
                </p>
              ) : null}

              <p className="text-sm leading-6">{selected.summary}</p>
              <Tabs defaultValue="format">
                <TabsList>
                  <TabsTrigger value="format">格式预览</TabsTrigger>
                  <TabsTrigger value="body">正文</TabsTrigger>
                  <TabsTrigger value="notes">使用说明</TabsTrigger>
                </TabsList>
                <TabsContent value="format" className="pt-4">
                  <Preview sections={selected.sections} />
                </TabsContent>
                <TabsContent value="body" className="pt-4">
                  <RichBody html={selected.body} />
                </TabsContent>
                <TabsContent value="notes" className="space-y-3 pt-4 text-sm leading-6">
                  <p>{selected.usageNotes || "暂无使用说明。"}</p>
                  <p className="text-muted-foreground">来源：{selected.sourceNote || "未注明"}</p>
                </TabsContent>
              </Tabs>

              {fillOpen ? (
                <FillPanel
                  template={selected}
                  onClose={() => setFillOpen(false)}
                  onExported={() => {
                    void fetch(`/api/templates/${selected.id}`)
                      .then(async (response) => {
                        const data = (await response.json()) as { fills?: FillRecord[] };
                        setFills(data.fills ?? []);
                      })
                      .catch(() => undefined);
                  }}
                />
              ) : null}
              {view !== "trash" ? (
              <div className="rounded-xl border p-4">
                <h3 className="font-medium">填写记录</h3>
                {fills.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">还没有填写记录。填写一份并导出 Word 或 PDF 后，会记下模板版本、填写人和时间。</p> : null}
                <ul className="mt-2 space-y-1 text-sm">
                  {fills.map((item) => (
                    <li key={item.id}>
                      {new Date(item.createdAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · {item.filledBy} · {item.templateCode}
                      {item.templateVersion && item.templateVersion !== item.templateCode && !item.templateVersion.startsWith(`${item.templateCode} ·`)
                        ? ` · ${item.templateVersion}`
                        : item.templateVersion.startsWith(`${item.templateCode} ·`)
                          ? ` · ${item.templateVersion.slice(item.templateCode.length + 3)}`
                          : ""}
                      {" · "}
                      {item.format === "pdf" ? "PDF" : item.format === "md" ? "Markdown" : item.format === "xlsx" ? "Excel" : "Word"}
                    </li>
                  ))}
                </ul>
              </div>
              ) : null}
              {showRevisions && view === "library" ? (
                <div className="rounded-xl border bg-muted/30 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-medium">修订记录</h3>
                    <Button variant="ghost" size="sm" onClick={() => setShowRevisions(false)}>
                      关闭
                    </Button>
                  </div>
                  {revisions.length === 0 ? <p className="text-sm text-muted-foreground">还没有修订。保存一次修改后会出现在这里。</p> : null}
                  <ul className="space-y-2">
                    {revisions.map((revision) => (
                      <li key={revision.id} className="flex items-center justify-between gap-2 text-sm">
                        <span>
                          {new Date(revision.createdAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · {revision.note}
                        </span>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => setCompareId(revision.id)}>
                            对照
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => void rollback(revision.id)}>
                            回到此版
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {compareId && selected ? <RevisionCompare current={selected} revision={revisions.find((item) => item.id === compareId) ?? null} /> : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex h-full min-h-64 flex-col items-start justify-center gap-3">
              <h2 className="text-lg font-medium">还没有打开模板</h2>
              {view === "trash" ? (
                <p className="text-sm text-muted-foreground">从左侧选一份已删除的模板，可以恢复或彻底删除。</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">从左侧选一份，或新增一份空白模板。</p>
                  <Button onClick={startCreate}>
                    <Plus />
                    新增模板
                  </Button>
                </>
              )}
            </div>
          )}
        </main>
      </div>
      )}
      </div>
      </div>

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这份模板？</AlertDialogTitle>
            <AlertDialogDescription>
              「{pendingDelete?.name}」会进入回收站，之后可以恢复。模板库里不再显示。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>移入回收站</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(pendingPurge)} onOpenChange={(open) => !open && setPendingPurge(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>彻底删除这份模板？</AlertDialogTitle>
            <AlertDialogDescription>
              「{pendingPurge?.name}」会从回收站去掉，修订和填写记录一并删除，之后不能恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => pendingPurge && void purge(pendingPurge)}>彻底删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Select value={value} onValueChange={(next) => onChange(String(next ?? "全部"))}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

function Preview({ sections }: { sections: Section[] }) {
  if (sections.length === 0) return <p className="text-sm text-muted-foreground">还没有格式段落。</p>;
  return (
    <article className="space-y-4 rounded-lg border bg-background p-4 md:p-6">
      {sections.map((section) => (
        <SectionView key={section.id} section={section} />
      ))}
    </article>
  );
}

function SectionView({ section }: { section: Section }) {
  if (section.type === "heading") return <h3 className="text-lg font-semibold">{section.text}</h3>;
  if (section.type === "paragraph") return <p className="text-sm leading-7 whitespace-pre-wrap">{section.text}</p>;
  if (section.type === "fields") {
    return (
      <div>
        {section.title ? <h4 className="mb-2 font-medium">{section.title}</h4> : null}
        <dl className="grid gap-2 md:grid-cols-2">
          {(section.items ?? []).map((item, index) => (
            <div key={`${item.label}-${index}`} className="rounded-md border px-3 py-2">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="text-sm">{item.value || "　"}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  if (section.type === "table") {
    return (
      <div className="overflow-auto">
        {section.title ? <h4 className="mb-2 font-medium">{section.title}</h4> : null}
        <table className="w-full min-w-[480px] border-collapse text-sm">
          <thead>
            <tr>
              {(section.columns ?? []).map((column) => (
                <th key={column} className="border bg-teal-700 px-2 py-2 text-left font-medium text-white">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(section.rows ?? []).map((row, rowIndex) => (
              <tr key={rowIndex}>
                {(section.columns ?? []).map((_, colIndex) => (
                  <td key={colIndex} className="border px-2 py-2 align-top">
                    {row[colIndex] || "　"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (section.type === "checklist") {
    return (
      <div>
        {section.title ? <h4 className="mb-2 font-medium">{section.title}</h4> : null}
        <ul className="space-y-1 text-sm">
          {(section.items ?? []).map((item) => (
            <li key={item}>☐ {item}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div>
      {section.title ? <h4 className="mb-2 font-medium">{section.title}</h4> : null}
      <div className="grid gap-2 md:grid-cols-2">
        {section.roles.map((role) => (
          <div key={role} className="rounded-md border px-3 py-4 text-sm">
            {role}：____________　　日期：________
          </div>
        ))}
      </div>
    </div>
  );
}

function Editor({
  draft,
  creating,
  onChange,
  onCancel,
  onSave,
  clauseUses,
  sourceId,
}: {
  draft: TemplateInput;
  creating: boolean;
  onChange: (draft: TemplateInput) => void;
  onCancel: () => void;
  onSave: () => void;
  clauseUses: ClauseUse[];
  sourceId?: string;
}) {
  const [clauses, setClauses] = useState<ClauseRecord[]>([]);
  const [insertHtml, setInsertHtml] = useState("");
  const [insertKey, setInsertKey] = useState(0);
  const [editorEpoch, setEditorEpoch] = useState(0);
  useEffect(() => {
    void fetch("/api/clauses")
      .then(async (response) => {
        const data = (await response.json()) as { clauses?: ClauseRecord[] };
        setClauses(data.clauses ?? []);
      })
      .catch(() => setClauses([]));
  }, []);

  function patch(partial: Partial<TemplateInput>) {
    onChange({ ...draft, ...partial });
  }

  async function importFile(file: File) {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/import", { method: "POST", body: form });
    const data = (await response.json()) as { draft?: TemplateInput; error?: string };
    if (!response.ok || !data.draft) {
      toast.error(data.error || "导入失败");
      return;
    }
    onChange({
      ...draft,
      ...data.draft,
      code: data.draft.code || draft.code,
      name: data.draft.name || draft.name,
      status: "待核",
    });
    setEditorEpoch((value) => value + 1);
    toast.success("已识别文件内容，请核对后再保存");
  }

  function insertClause(clause: ClauseRecord) {
    const html = clauseHtml(clause);
    setInsertHtml(html);
    setInsertKey((value) => value + 1);
    patch({
      clauseIds: [...new Set([...(draft.clauseIds ?? []), clause.id])],
      refreshedClauseIds: [...new Set([...(draft.refreshedClauseIds ?? []), clause.id])],
    });
  }

  function refreshClause(use: ClauseUse) {
    const clause = clauses.find((item) => item.id === use.clauseId);
    if (!clause) return;
    const nextHtml = clauseHtml(clause);
    setInsertHtml(nextHtml);
    setInsertKey((value) => value + 1);
    patch({
      clauseIds: [...new Set([...(draft.clauseIds ?? []), clause.id])],
      refreshedClauseIds: [...new Set([...(draft.refreshedClauseIds ?? []), clause.id])],
    });
  }

  function updateSection(id: string, next: Section) {
    patch({ sections: draft.sections.map((section) => (section.id === id ? next : section)) });
  }

  function move(id: string, direction: -1 | 1) {
    const index = draft.sections.findIndex((section) => section.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= draft.sections.length) return;
    const sections = [...draft.sections];
    const [item] = sections.splice(index, 1);
    sections.splice(target, 0, item);
    patch({ sections });
  }

  function addSection(type: Section["type"]) {
    const id = crypto.randomUUID();
    const created: Section =
      type === "heading"
        ? { id, type, text: "新标题" }
        : type === "paragraph"
          ? { id, type, text: "" }
          : type === "fields"
            ? { id, type, title: "字段", items: [{ label: "项目", value: "" }] }
            : type === "table"
              ? { id, type, title: "表格", columns: ["列1", "列2"], rows: [["", ""]] }
              : type === "checklist"
                ? { id, type, title: "勾选", items: ["待确认事项"] }
                : { id, type: "signoff", title: "签署", roles: ["经办"] };
    patch({ sections: [...draft.sections, created] });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{creating ? "新增模板" : "修改格式和内容"}</h2>
        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              导出
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-36 w-auto">
              <DropdownMenuItem onClick={() => void downloadDraft(draft, "docx", sourceId ? { id: sourceId } : undefined)}>Word</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void downloadDraft(draft, "md", sourceId ? { id: sourceId } : undefined)}>Markdown</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void downloadDraft(draft, "xlsx", sourceId ? { id: sourceId } : undefined)}>Excel</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button onClick={onSave}>保存</Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">导出前不用先保存。系统会自动识别标题、字段、表格、待填空位、正文和图片。</p>
      {creating ? (
        <label className="grid gap-1 text-sm">
          <span>导入 Word、Markdown 或 Excel，自动识别</span>
          <Input
            type="file"
            accept=".docx,.md,.markdown,.txt,.xlsx"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }}
          />
        </label>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="名称" value={draft.name} onChange={(name) => patch({ name })} />
        <Field label="编号" value={draft.code} onChange={(code) => patch({ code })} />
        <Field label="版本" value={draft.version} onChange={(version) => patch({ version })} />
        <FilterSelect label="类别" value={draft.category} onChange={(category) => patch({ category })} options={CATEGORIES} />
        <FilterSelect label="阶段" value={draft.stage} onChange={(stage) => patch({ stage })} options={STAGES} />
        <FilterSelect label="专业" value={draft.specialty} onChange={(specialty) => patch({ specialty })} options={SPECIALTIES} />
        <FilterSelect
          label="状态"
          value={draft.status}
          onChange={(status) => patch({ status })}
          options={draft.status === "现行" ? ["现行", ...EDIT_STATUSES] : [...EDIT_STATUSES]}
        />
      </div>
      {!creating && draft.status === "现行" ? (
        <p className="text-sm text-muted-foreground">现行模板只要改了内容并保存，就会回到待核。要成为现行，先选待确认并填写对照过的原件，保存后再点「确认成为现行」。</p>
      ) : (
        <p className="text-sm text-muted-foreground">要成为现行，先选待确认并填写对照过的原件，保存后再点「确认成为现行」。</p>
      )}
      {draft.status === "待确认" || draft.status === "现行" ? (
        <Field label="对照过的原件" value={draft.checkedSource ?? ""} onChange={(checkedSource) => patch({ checkedSource })} />
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          <span>插入条款</span>
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            defaultValue=""
            onChange={(event) => {
              const clause = clauses.find((item) => item.id === event.target.value);
              event.target.value = "";
              if (clause) insertClause(clause);
            }}
          >
            <option value="">选择条款库中的条款</option>
            {clauses.map((clause) => (
              <option key={clause.id} value={clause.id}>{clause.title} · {clause.specialty}{clause.mandatory ? " · 必用" : ""}</option>
            ))}
          </select>
        </label>
        {clauseUses.filter((item) => item.stale).map((item) => (
          <Button key={item.clauseId} variant="outline" size="sm" onClick={() => refreshClause(item)}>
            换成新的「{item.title}」
          </Button>
        ))}
      </div>
      <label className="grid gap-1 text-sm">
        <span>摘要</span>
        <Textarea value={draft.summary} onChange={(e) => patch({ summary: e.target.value })} />
      </label>
      <label className="grid gap-1 text-sm">
        <span>使用说明</span>
        <Textarea value={draft.usageNotes} onChange={(e) => patch({ usageNotes: e.target.value })} />
      </label>
      <label className="grid gap-1 text-sm">
        <span>来源说明</span>
        <Input value={draft.sourceNote} onChange={(e) => patch({ sourceNote: e.target.value })} />
      </label>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => addSection("heading")}>加标题</Button>
        <Button variant="outline" size="sm" onClick={() => addSection("paragraph")}>加段落</Button>
        <Button variant="outline" size="sm" onClick={() => addSection("fields")}>加字段</Button>
        <Button variant="outline" size="sm" onClick={() => addSection("table")}>加表格</Button>
        <Button variant="outline" size="sm" onClick={() => addSection("checklist")}>加勾选</Button>
        <Button variant="outline" size="sm" onClick={() => addSection("signoff")}>加签署栏</Button>
      </div>

      <div className="space-y-3">
        {draft.sections.map((section) => (
          <div key={section.id} className="rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap gap-2">
              <Badge variant="outline">{sectionLabel(section.type)}</Badge>
              <Button size="xs" variant="ghost" onClick={() => move(section.id, -1)}>上移</Button>
              <Button size="xs" variant="ghost" onClick={() => move(section.id, 1)}>下移</Button>
              <Button size="xs" variant="ghost" onClick={() => patch({ sections: draft.sections.filter((item) => item.id !== section.id) })}>
                删除此段
              </Button>
            </div>
            <SectionEditor section={section} onChange={(next) => updateSection(section.id, next)} />
          </div>
        ))}
      </div>

      <div className="grid gap-1 text-sm">
        <span>合同或文件正文（按 Word 方式编辑）</span>
        <RichEditor key={editorEpoch} value={draft.body} onChange={(body) => patch({ body })} insertHtml={insertHtml} insertKey={insertKey} />
      </div>
    </div>
  );
}

function sectionLabel(type: Section["type"]) {
  return { heading: "标题", paragraph: "段落", fields: "字段", table: "表格", checklist: "勾选", signoff: "签署" }[type];
}

function SectionEditor({ section, onChange }: { section: Section; onChange: (section: Section) => void }) {
  if (section.type === "heading" || section.type === "paragraph") {
    return <Textarea value={section.text} onChange={(e) => onChange({ ...section, text: e.target.value })} />;
  }
  if (section.type === "fields") {
    return (
      <div className="space-y-2">
        <Input value={section.title} onChange={(e) => onChange({ ...section, title: e.target.value })} />
        {section.items.map((item, index) => (
          <div key={index} className="grid gap-2 md:grid-cols-2">
            <Input
              value={item.label}
              onChange={(e) => {
                const items = section.items.map((row, i) => (i === index ? { ...row, label: e.target.value } : row));
                onChange({ ...section, items });
              }}
            />
            <Input
              value={item.value}
              onChange={(e) => {
                const items = section.items.map((row, i) => (i === index ? { ...row, value: e.target.value } : row));
                onChange({ ...section, items });
              }}
            />
          </div>
        ))}
        <Button size="sm" variant="outline" onClick={() => onChange({ ...section, items: [...section.items, { label: "新字段", value: "" }] })}>
          加一行字段
        </Button>
      </div>
    );
  }
  if (section.type === "table") {
    return (
      <div className="space-y-2">
        <Input value={section.title} onChange={(e) => onChange({ ...section, title: e.target.value })} />
        <Label>表头，用顿号或逗号分隔</Label>
        <Input
          value={section.columns.join("，")}
          onChange={(e) => {
            const columns = e.target.value.split(/[，,]/).map((item) => item.trim()).filter(Boolean);
            const rows = section.rows.map((row) => columns.map((_, index) => row[index] ?? ""));
            onChange({ ...section, columns: columns.length ? columns : ["列1"], rows });
          }}
        />
        {section.rows.map((row, rowIndex) => (
          <div key={rowIndex} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(section.columns.length, 1)}, minmax(0, 1fr))` }}>
            {section.columns.map((_, colIndex) => (
              <Input
                key={colIndex}
                value={row[colIndex] ?? ""}
                onChange={(e) => {
                  const rows = section.rows.map((current, i) =>
                    i === rowIndex ? current.map((cell, j) => (j === colIndex ? e.target.value : cell)) : current,
                  );
                  onChange({ ...section, rows });
                }}
              />
            ))}
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          onClick={() => onChange({ ...section, rows: [...section.rows, section.columns.map(() => "")] })}
        >
          加一行
        </Button>
      </div>
    );
  }
  if (section.type === "checklist") {
    return (
      <div className="space-y-2">
        <Input value={section.title} onChange={(e) => onChange({ ...section, title: e.target.value })} />
        <Textarea
          value={section.items.join("\n")}
          onChange={(e) => onChange({ ...section, items: e.target.value.split("\n") })}
        />
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Input value={section.title} onChange={(e) => onChange({ ...section, title: e.target.value })} />
      <Textarea value={section.roles.join("\n")} onChange={(e) => onChange({ ...section, roles: e.target.value.split("\n").filter(Boolean) })} />
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function FillPanel({ template, onClose, onExported }: { template: TemplateRecord; onClose: () => void; onExported: () => void }) {
  const blanks = useMemo(() => collectBlanks(template), [template]);
  const [values, setValues] = useState<Record<string, string>>({});
  const filled = useMemo(() => applyFill(template, blanks, values), [template, blanks, values]);

  return (
    <div className="rounded-xl border bg-muted/30 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-medium">填写一份（不改模板）</h3>
        <Button variant="ghost" size="sm" onClick={onClose}>关闭</Button>
      </div>
      {blanks.length === 0 ? <p className="text-sm text-muted-foreground">这份模板没有识别到待填空位。仍可复制下方全文。</p> : null}
      {blanks.length > 200 ? <p className="text-sm text-destructive">待填空位超过 200 个，请先在正文里减少占位，再填写。</p> : null}
      <div className="grid max-h-80 gap-2 overflow-auto md:grid-cols-2">
        {blanks.slice(0, 200).map((blank) => (
          <label key={blank.key} className="grid gap-1 text-sm">
            <span className="text-muted-foreground">{blank.label}</span>
            <Input value={values[blank.key] ?? ""} onChange={(e) => setValues({ ...values, [blank.key]: e.target.value })} />
          </label>
        ))}
      </div>
      <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted/60 p-3 font-sans text-sm leading-6">{filled}</pre>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            void navigator.clipboard.writeText(filled);
            toast.success("填写稿已复制");
          }}
        >
          复制填写稿
        </Button>
        <Button variant="outline" onClick={() => void exportFilled(template, values, blanks, "docx", onExported)}>导出填写稿 Word</Button>
        <Button variant="outline" onClick={() => void exportFilled(template, values, blanks, "pdf", onExported)}>导出填写稿 PDF</Button>
      </div>
    </div>
  );
}

type BlankHit = { key: string; token: string; label: string; path: string; start: number };

const BLANK_PATTERN = /【[^】]{0,40}】|_{2,}|(?<!空白)待填/g;

function isNoteBlank(source: string, start: number, token: string): boolean {
  const after = source.slice(start + token.length, start + token.length + 8);
  const line = source.slice(source.lastIndexOf("\n", start - 1) + 1, source.indexOf("\n", start) === -1 ? undefined : source.indexOf("\n", start));
  return /^为(签约|必填|勾选)/.test(after.trim()) || (line.includes("为勾选项") && line.includes("必填"));
}

function isBlankOnlyLine(line: string): boolean {
  return /_{2,}/.test(line) && line.replace(/_{2,}|[tTmM吨米台\s]/g, "") === "";
}

function tableBlankLabel(source: string, start: number): string | null {
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = source.indexOf("\n", start);
  const line = source.slice(lineStart, nextBreak === -1 ? source.length : nextBreak);
  const unitOnly = isBlankOnlyLine(line) || /^_{2,}\s*[tTmM吨米台]$/.test(line.trim());
  if (!unitOnly && !/^_{2,}.*汽车吊/.test(line.trim())) return null;
  if (/汽车吊/.test(line)) return "设备型号";
  const lines = source.slice(0, lineStart).split("\n");
  let index = lines.length - 1;
  while (index >= 0 && lines[index].trim() === "") index -= 1;
  let column = 0;
  let row = "";
  while (index >= 0) {
    const text = lines[index].trim();
    if (isBlankOnlyLine(text)) {
      column += 1;
      index -= 1;
      continue;
    }
    if (/^\d+$/.test(text)) {
      row = text;
      index -= 1;
      break;
    }
    break;
  }
  if (!row) {
    const header = index >= 0 ? lines[index].trim() : "";
    if (header && header.length <= 22 && !/[。；：:]/.test(header) && !/_{2,}/.test(header)) return header;
    return null;
  }
  while (index >= 0) {
    const text = lines[index].trim();
    if (!text || isBlankOnlyLine(text) || /^\d+$/.test(text)) {
      index -= 1;
      continue;
    }
    break;
  }
  const headers: string[] = [];
  while (index >= 0) {
    const text = lines[index].trim();
    if (!text || text.startsWith("附件") || /[。；：:]/.test(text) || text.length > 24 || /_{2,}/.test(text)) break;
    headers.unshift(text);
    index -= 1;
  }
  const header = headers[headers[0] === "序号" ? column + 1 : column];
  return header ? `第${row}行 ${header}` : null;
}

function blankLabel(source: string, start: number, token: string, index: number): string {
  if (token.startsWith("【") && token.endsWith("】")) return token.slice(1, -1);
  const tableLabel = tableBlankLabel(source, start);
  if (tableLabel) return tableLabel;
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  const currentLine = source.slice(lineStart, source.indexOf("\n", start) === -1 ? source.length : source.indexOf("\n", start));
  const previousLine = source.slice(0, lineStart).split("\n").map((line) => line.trim()).filter(Boolean).pop() ?? "";
  if (isBlankOnlyLine(currentLine) && /汽车吊/.test(previousLine)) return "单价";
  const before = source.slice(0, start).replace(/<[^>]+>/g, " ");
  const after = source.slice(start + token.length).replace(/<[^>]+>/g, " ");
  const lineBefore = (before.split(/\n/).pop() ?? "").trim();
  const lineAfter = (after.split(/\n/)[0] ?? "").trim();
  const colonLabel = lineBefore.replace(/[：:\s]+$/g, "").trim();
  if (/[：:]$/.test(lineBefore) && colonLabel) return colonLabel.slice(-22);
  if (!lineBefore) {
    const previous = before
      .split(/\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .pop();
    if (previous && !/[_【]/.test(previous)) return previous.slice(-22);
  }
  const left = colonLabel.slice(-8);
  const right = lineAfter.replace(/^[，。；、\s]+/, "").slice(0, 6);
  const snippet = `${left}${left && right ? "…" : ""}${right}`.trim();
  return snippet || `空位 ${index}`;
}

function eachTemplateText(template: TemplateRecord, visit: (path: string, text: string) => void) {
  visit("name", template.name);
  visit("summary", template.summary);
  visit("usageNotes", template.usageNotes);
  template.sections.forEach((section, sectionIndex) => {
    if (section.type === "heading" || section.type === "paragraph") visit(`s${sectionIndex}:text`, section.text);
    if (section.type === "fields") {
      visit(`s${sectionIndex}:title`, section.title);
      (section.items ?? []).forEach((item, itemIndex) => {
        visit(`s${sectionIndex}:f${itemIndex}:label`, item.label);
        visit(`s${sectionIndex}:f${itemIndex}:value`, item.value);
      });
    }
    if (section.type === "table") {
      visit(`s${sectionIndex}:title`, section.title);
      (section.columns ?? []).forEach((column, columnIndex) => visit(`s${sectionIndex}:c${columnIndex}`, column));
      (section.rows ?? []).forEach((row, rowIndex) => {
        (row ?? []).forEach((cell, cellIndex) => visit(`s${sectionIndex}:r${rowIndex}:c${cellIndex}`, cell));
      });
    }
    if (section.type === "checklist") {
      visit(`s${sectionIndex}:title`, section.title);
      (section.items ?? []).forEach((item, itemIndex) => visit(`s${sectionIndex}:i${itemIndex}`, item));
    }
    if (section.type === "signoff") {
      visit(`s${sectionIndex}:title`, section.title);
      (section.roles ?? []).forEach((role, roleIndex) => visit(`s${sectionIndex}:role${roleIndex}`, role));
    }
  });
  visit("body", template.body);
}

function collectBlanks(template: TemplateRecord): BlankHit[] {
  const hits: BlankHit[] = [];
  const seen = new Map<string, number>();
  eachTemplateText(template, (path, text) => {
    for (const match of text.matchAll(BLANK_PATTERN)) {
      const token = match[0];
      const start = match.index ?? 0;
      if (isNoteBlank(text, start, token)) continue;
      const base = blankLabel(text, start, token, hits.length + 1);
      const count = (seen.get(base) ?? 0) + 1;
      seen.set(base, count);
      hits.push({
        key: `${path}:${start}`,
        token,
        label: count > 1 ? `${base}（${count}）` : base,
        path,
        start,
      });
    }
  });
  return hits;
}

function replaceHits(text: string, path: string, hits: BlankHit[], values: Record<string, string>): string {
  const mine = hits.filter((hit) => hit.path === path).sort((a, b) => b.start - a.start);
  let next = text;
  for (const hit of mine) {
    const value = values[hit.key]?.trim();
    if (!value) continue;
    if (next.slice(hit.start, hit.start + hit.token.length) !== hit.token) continue;
    next = `${next.slice(0, hit.start)}${value}${next.slice(hit.start + hit.token.length)}`;
  }
  return next;
}

function RevisionCompare({ current, revision }: { current: TemplateRecord; revision: RevisionRecord | null }) {
  if (!revision) return null;
  const before = revisionText(revision.snapshot);
  const after = revisionText(current);
  const rows = diffLines(before, after);
  const changed = rows.filter((row) => row.changed).length;
  return (
    <div className="mt-3 overflow-auto rounded-md border">
      <p className="border-b px-3 py-2 text-sm">与当前稿对照，有 {changed} 行不同。左边是这一版，右边是当前稿。</p>
      <div className="grid grid-cols-2 text-sm">
        {rows.map((row, index) => (
          <div key={`${index}-${row.left}-${row.right}`} className="contents">
            <pre className={`whitespace-pre-wrap px-3 py-1 font-sans ${row.changed ? "bg-amber-50" : ""}`}>{row.left || " "}</pre>
            <pre className={`whitespace-pre-wrap border-l px-3 py-1 font-sans ${row.changed ? "bg-emerald-50" : ""}`}>{row.right || " "}</pre>
          </div>
        ))}
      </div>
    </div>
  );
}

function clauseHtml(clause: ClauseRecord): string {
  const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const paragraphs = clause.body.split(/\n+/).map((line) => line.trim()).filter(Boolean).map((line) => `<p>${escape(line)}</p>`).join("");
  return `<h2>${escape(clause.title)}</h2>${paragraphs}`;
}

function revisionText(snapshot: TemplateInput): string {
  return [snapshot.name, snapshot.code, snapshot.status, snapshot.summary, ...snapshot.sections.map(sectionPlain), htmlToPlain(snapshot.body)].join("\n");
}

function sectionPlain(section: Section): string {
  if (section.type === "heading" || section.type === "paragraph") return section.text;
  if (section.type === "fields") return [section.title, ...(section.items ?? []).map((item) => `${item.label}：${item.value}`)].join("\n");
  if (section.type === "table") return [section.title, (section.columns ?? []).join(" | "), ...(section.rows ?? []).map((row) => (row ?? []).join(" | "))].join("\n");
  if (section.type === "checklist") return [section.title, ...(section.items ?? [])].join("\n");
  return [section.title, ...(section.roles ?? [])].join("\n");
}

async function exportFilled(
  template: TemplateRecord,
  values: Record<string, string>,
  blanks: BlankHit[],
  format: "docx" | "pdf",
  onExported: () => void,
) {
  if (blanks.length > 200) {
    toast.error("待填空位超过 200 个，请先在正文里减少占位，再填写。");
    return;
  }
  const missing = blanks.filter((blank) => !values[blank.key]?.trim());
  if (missing.length > 0) {
    toast.error(`还有 ${missing.length} 个必填空位没有填：${missing.slice(0, 4).map((blank) => blank.label).join("、")}`);
    return;
  }
  const ok = await downloadDraft(filledInput(template, blanks, values), format, { id: template.id, filled: true });
  if (ok) onExported();
}

function filledInput(template: TemplateRecord, blanks: BlankHit[], values: Record<string, string>): TemplateInput {
  const swap = (path: string, text: string) => replaceHits(text, path, blanks, values);
  return {
    ...template,
    name: swap("name", template.name),
    summary: swap("summary", template.summary),
    usageNotes: swap("usageNotes", template.usageNotes),
    body: swap("body", template.body),
    sections: template.sections.map((section, sectionIndex) => {
      if (section.type === "heading" || section.type === "paragraph") {
        return { ...section, text: swap(`s${sectionIndex}:text`, section.text) };
      }
      if (section.type === "fields") {
        return {
          ...section,
          title: swap(`s${sectionIndex}:title`, section.title),
          items: (section.items ?? []).map((item, itemIndex) => ({
            ...item,
            label: swap(`s${sectionIndex}:f${itemIndex}:label`, item.label),
            value: swap(`s${sectionIndex}:f${itemIndex}:value`, item.value),
          })),
        };
      }
      if (section.type === "table") {
        return {
          ...section,
          title: swap(`s${sectionIndex}:title`, section.title),
          columns: (section.columns ?? []).map((column, columnIndex) => swap(`s${sectionIndex}:c${columnIndex}`, column)),
          rows: (section.rows ?? []).map((row, rowIndex) =>
            (row ?? []).map((cell, cellIndex) => swap(`s${sectionIndex}:r${rowIndex}:c${cellIndex}`, cell)),
          ),
        };
      }
      if (section.type === "checklist") {
        return {
          ...section,
          title: swap(`s${sectionIndex}:title`, section.title),
          items: (section.items ?? []).map((item, itemIndex) => swap(`s${sectionIndex}:i${itemIndex}`, item)),
        };
      }
      return {
        ...section,
        title: swap(`s${sectionIndex}:title`, section.title),
        roles: (section.roles ?? []).map((role, roleIndex) => swap(`s${sectionIndex}:role${roleIndex}`, role)),
      };
    }),
  };
}

function applyFill(template: TemplateRecord, blanks: BlankHit[], values: Record<string, string>): string {
  return renderPlain({ ...template, ...filledInput(template, blanks, values) });
}

function renderPlain(template: TemplateRecord): string {
  const lines = [template.name, template.code, ""];
  for (const section of template.sections) {
    if (section.type === "heading" || section.type === "paragraph") lines.push(section.text, "");
    if (section.type === "fields") {
      lines.push(section.title);
      for (const item of section.items) lines.push(`${item.label}：${item.value}`);
      lines.push("");
    }
    if (section.type === "table") {
      lines.push(section.title);
      lines.push(section.columns.join(" | "));
      for (const row of section.rows) lines.push(row.join(" | "));
      lines.push("");
    }
    if (section.type === "checklist") {
      lines.push(section.title);
      for (const item of section.items) lines.push(`☐ ${item}`);
      lines.push("");
    }
    if (section.type === "signoff") {
      lines.push(section.title);
      for (const role of section.roles) lines.push(`${role}：`);
      lines.push("");
    }
  }
  if (template.body) lines.push(htmlToPlain(template.body));
  return lines.join("\n");
}
