"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SPECIALTIES, type ClauseRecord } from "@/lib/types";

const emptyClause = { code: "", title: "", body: "", specialty: "通用", mandatory: false };

export function ClauseLibrary({ onClose }: { onClose: () => void }) {
  const [clauses, setClauses] = useState<ClauseRecord[]>([]);
  const [draft, setDraft] = useState(emptyClause);
  const [editingId, setEditingId] = useState<string | null>(null);

  async function reload() {
    const response = await fetch("/api/clauses");
    const data = (await response.json()) as { clauses?: ClauseRecord[]; error?: string };
    if (!response.ok) throw new Error(data.error || "条款读取失败");
    setClauses(data.clauses ?? []);
  }

  useEffect(() => {
    // Load the clause library when the panel opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload().catch((error: unknown) => toast.error(error instanceof Error ? error.message : "条款读取失败"));
  }, []);

  async function save() {
    try {
      const response = await fetch(editingId ? `/api/clauses/${editingId}` : "/api/clauses", {
        method: editingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "条款保存失败");
      toast.success(editingId ? "条款已更新。用到它的模板会提示条款已改。" : "条款已加入条款库");
      setDraft(emptyClause);
      setEditingId(null);
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "条款保存失败");
    }
  }

  async function remove(id: string) {
    const response = await fetch(`/api/clauses/${id}`, { method: "DELETE" });
    if (!response.ok) {
      toast.error("条款删除失败");
      return;
    }
    toast.success("条款已删除");
    await reload();
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 md:px-6">
      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-medium">条款库</h2>
            <p className="mt-1 text-sm text-muted-foreground">把已核对的付款、验收、违约、质保等条款单独存放。编辑模板时可以插入。条款改过后，用到它的模板会提示更新。</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>关闭</Button>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          <Input placeholder="条款编号" value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} />
          <Input placeholder="条款名称" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          <select className="h-9 rounded-md border bg-background px-2 text-sm" value={draft.specialty} onChange={(event) => setDraft({ ...draft, specialty: event.target.value })}>
            {SPECIALTIES.map((item) => <option key={item}>{item}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.mandatory} onChange={(event) => setDraft({ ...draft, mandatory: event.target.checked })} />
            适用专业必须使用
          </label>
        </div>
        <Textarea className="mt-2" placeholder="条款正文" value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
        <div className="mt-2 flex gap-2">
          <Button onClick={() => void save()}>{editingId ? "保存条款" : "新增条款"}</Button>
          {editingId ? <Button variant="outline" onClick={() => { setEditingId(null); setDraft(emptyClause); }}>取消修改</Button> : null}
        </div>
        {clauses.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">条款库还是空的。先把已核对的条款加进来，不要把未审文字直接标成必用。</p> : null}
        <ul className="mt-4 space-y-2">
          {clauses.map((clause) => (
            <li key={clause.id} className="rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{clause.title} · {clause.code} · {clause.specialty}{clause.mandatory ? " · 必用" : ""}</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => { setEditingId(clause.id); setDraft({ code: clause.code, title: clause.title, body: clause.body, specialty: clause.specialty, mandatory: clause.mandatory }); }}>修改</Button>
                  <Button size="sm" variant="outline" onClick={() => void remove(clause.id)}>删除</Button>
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{clause.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
