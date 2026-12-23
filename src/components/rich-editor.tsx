"use client";

import { useEffect, useRef } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { NodeSelection } from "@tiptap/pm/state";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { bodyToHtml } from "@/lib/html";

const FONTS = ["宋体", "黑体", "楷体", "仿宋", "微软雅黑"];
const SIZES = ["12px", "14px", "16px", "18px", "22px", "28px"];
const WRAPS = [
  ["left", "靠左环绕"],
  ["right", "靠右环绕"],
  ["center", "居中"],
  ["block", "上下分开"],
  ["inline", "嵌入文字"],
  ["free", "自由位置"],
] as const;

const WrappedImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      wrap: {
        default: "block",
        parseHTML: (element) => element.getAttribute("data-wrap") || "block",
        renderHTML: (attributes) => ({ "data-wrap": attributes.wrap || "block" }),
      },
      offsetX: {
        default: 0,
        parseHTML: (element) => Number(element.getAttribute("data-x") || 0),
        renderHTML: (attributes) => (attributes.wrap === "free" ? { "data-x": String(attributes.offsetX || 0) } : {}),
      },
      offsetY: {
        default: 0,
        parseHTML: (element) => Number(element.getAttribute("data-y") || 0),
        renderHTML: (attributes) => (attributes.wrap === "free" ? { "data-y": String(attributes.offsetY || 0) } : {}),
      },
    };
  },
});

export function RichEditor({
  value,
  onChange,
  insertHtml,
  insertKey,
}: {
  value: string;
  onChange: (html: string) => void;
  insertHtml?: string;
  insertKey?: number;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      TextStyleKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TableKit.configure({ table: { resizable: true } }),
      WrappedImage.configure({
        allowBase64: false,
        resize: { enabled: true, alwaysPreserveAspectRatio: true, minWidth: 40, minHeight: 20 },
      }),
    ],
    content: bodyToHtml(value) || "<p></p>",
    editorProps: {
      attributes: {
        class: "word-page min-h-72 px-6 py-5 outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getHTML());
      syncImageLayout(current.view.dom);
    },
  });

  useEffect(() => {
    if (!editor) return;
    syncImageLayout(editor.view.dom);
    const stop = bindFreeDrag(editor);
    return stop;
  }, [editor]);

  useEffect(() => {
    if (!editor || !insertHtml || !insertKey) return;
    editor.chain().focus().insertContent(insertHtml).run();
  }, [editor, insertHtml, insertKey]);

  if (!editor) return <p className="text-sm text-muted-foreground">正在打开正文编辑器…</p>;

  async function insertImage(file: File) {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/images", { method: "POST", body: form });
    const data = (await response.json()) as { src?: string; error?: string };
    if (!response.ok || !data.src) {
      toast.error(data.error || "图片上传失败");
      return;
    }
    if (!editor) return;
    const { $from } = editor.state.selection;
    const insertAt = $from.depth > 0 ? $from.before($from.depth) : editor.state.selection.from;
    editor
      .chain()
      .focus()
      .insertContentAt(insertAt, {
        type: "image",
        attrs: { src: data.src, alt: file.name.replace(/\.[^.]+$/, ""), width: 280, wrap: "right" },
      })
      .run();
    selectImageBySrc(editor, data.src);
    syncImageLayout(editor.view.dom);
  }

  const inTable = editor.isActive("table");
  const imageSelected = editor.isActive("image");
  const wrap = String(editor.getAttributes("image").wrap || "block");

  return (
    <div className="overflow-hidden rounded-xl border bg-[#f6f7f6]">
      <div className="flex flex-wrap items-center gap-1 border-b bg-white p-2">
        <div className="flex flex-wrap gap-1">
          <Tool active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>加粗</Tool>
          <Tool active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>斜体</Tool>
          <Tool active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>下划线</Tool>
          <Tool active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}>删除线</Tool>
        </div>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
        <div className="flex flex-wrap gap-1">
          <Tool active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>标题1</Tool>
          <Tool active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>标题2</Tool>
          <Tool active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>标题3</Tool>
          <Tool active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>项目符号</Tool>
          <Tool active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>编号</Tool>
        </div>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
        <div className="flex flex-wrap gap-1">
          <Tool active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}>左对齐</Tool>
          <Tool active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}>居中</Tool>
          <Tool active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}>右对齐</Tool>
          <Tool onClick={() => editor.chain().focus().setTextAlign("justify").run()}>两端对齐</Tool>
        </div>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
        <select
          className="h-7 rounded-md border bg-background px-2 text-xs"
          defaultValue=""
          onChange={(event) => {
            if (event.target.value) editor.chain().focus().setFontFamily(event.target.value).run();
          }}
        >
          <option value="">字体</option>
          {FONTS.map((font) => (
            <option key={font} value={font}>{font}</option>
          ))}
        </select>
        <select
          className="h-7 rounded-md border bg-background px-2 text-xs"
          defaultValue=""
          onChange={(event) => {
            if (event.target.value) editor.chain().focus().setFontSize(event.target.value).run();
          }}
        >
          <option value="">字号</option>
          {SIZES.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
        <Tool onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>插入表格</Tool>
        <Tool onClick={() => fileRef.current?.click()}>插入图片</Tool>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void insertImage(file);
          }}
        />
        <Tool onClick={() => editor.chain().focus().undo().run()}>撤销</Tool>
        <Tool onClick={() => editor.chain().focus().redo().run()}>重做</Tool>
      </div>
      {inTable ? (
        <div className="flex flex-wrap gap-1 border-b bg-card px-2 py-1">
          <Tool onClick={() => editor.chain().focus().addRowAfter().run()}>下方加行</Tool>
          <Tool onClick={() => editor.chain().focus().addColumnAfter().run()}>右侧加列</Tool>
          <Tool onClick={() => editor.chain().focus().deleteRow().run()}>删除此行</Tool>
          <Tool onClick={() => editor.chain().focus().deleteColumn().run()}>删除此列</Tool>
          <Tool onClick={() => editor.chain().focus().toggleHeaderRow().run()}>表头行</Tool>
          <Tool onClick={() => editor.chain().focus().deleteTable().run()}>删除表格</Tool>
        </div>
      ) : null}
      {imageSelected ? (
        <div className="flex flex-wrap gap-1 border-b bg-card px-2 py-1">
          <Tool onClick={() => scaleSelectedImage(editor, 0.8)}>缩小</Tool>
          <Tool onClick={() => scaleSelectedImage(editor, 1.25)}>放大</Tool>
          <Tool onClick={() => setImageWidth(editor, 240)}>较窄</Tool>
          <Tool onClick={() => setImageWidth(editor, 420)}>适中</Tool>
          <Tool onClick={() => setImageWidth(editor, 640)}>较宽</Tool>
          {WRAPS.map(([value, label]) => (
            <Tool key={value} active={wrap === value} onClick={() => editor.chain().focus().updateAttributes("image", { wrap: value }).run()}>
              {label}
            </Tool>
          ))}
          <Tool onClick={() => moveSelectedImage(editor, -1)}>上移</Tool>
          <Tool onClick={() => moveSelectedImage(editor, 1)}>下移</Tool>
          <Tool onClick={() => nudgeImage(editor, -16, 0)}>左移</Tool>
          <Tool onClick={() => nudgeImage(editor, 16, 0)}>右移</Tool>
          <Tool onClick={() => nudgeImage(editor, 0, -16)}>上移一点</Tool>
          <Tool onClick={() => nudgeImage(editor, 0, 16)}>下移一点</Tool>
          <Tool onClick={() => editor.chain().focus().deleteSelection().run()}>删除图片</Tool>
          <span className="self-center px-1 text-xs text-muted-foreground">选自由位置后可拖动图片；靠左或靠右时文字会环绕</span>
        </div>
      ) : null}
      <div className="bg-white shadow-sm">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function syncImageLayout(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-resize-container]").forEach((container) => {
    const img = container.querySelector("img");
    const wrap = img?.getAttribute("data-wrap") || "block";
    container.dataset.wrap = wrap;
    const x = Number(img?.getAttribute("data-x") || 0);
    const y = Number(img?.getAttribute("data-y") || 0);
    container.style.marginLeft = wrap === "free" ? `${Math.max(0, x)}px` : "";
    container.style.marginTop = wrap === "free" ? `${Math.max(0, y)}px` : "";
  });
}

function bindFreeDrag(editor: Editor) {
  const root = editor.view.dom;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;
  let dragging = false;

  function onDown(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (!target || target.closest("[data-resize-handle]")) return;
    const container = target.closest<HTMLElement>("[data-resize-container]");
    const img = container?.querySelector("img");
    if (!container || img?.getAttribute("data-wrap") !== "free") return;
    const pos = editor.view.posAtDOM(container, 0);
    if (pos >= 0) editor.commands.setNodeSelection(pos);
    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    originX = Number(img.getAttribute("data-x") || 0);
    originY = Number(img.getAttribute("data-y") || 0);
    event.preventDefault();
  }

  function onMove(event: MouseEvent) {
    if (!dragging) return;
    const offsetX = clamp(originX + event.clientX - startX);
    const offsetY = clamp(originY + event.clientY - startY);
    editor.chain().updateAttributes("image", { wrap: "free", offsetX, offsetY }).run();
  }

  function onUp() {
    dragging = false;
  }

  root.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  return () => {
    root.removeEventListener("mousedown", onDown);
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
  };
}

function clamp(value: number) {
  return Math.min(640, Math.max(0, Math.round(value)));
}

function nudgeImage(editor: Editor, dx: number, dy: number) {
  const attrs = editor.getAttributes("image");
  editor
    .chain()
    .focus()
    .updateAttributes("image", {
      wrap: "free",
      offsetX: clamp(Number(attrs.offsetX || 0) + dx),
      offsetY: clamp(Number(attrs.offsetY || 0) + dy),
    })
    .run();
}

function moveSelectedImage(editor: Editor, direction: -1 | 1) {
  const { state } = editor;
  const selection = state.selection;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "image") return;
  const pos = selection.from;
  const node = selection.node;
  const $pos = state.doc.resolve(pos);
  const index = $pos.index();
  const parent = $pos.parent;
  const swapIndex = index + direction;
  if (swapIndex < 0 || swapIndex >= parent.childCount) return;
  const sibling = parent.child(swapIndex);
  const tr = state.tr;
  if (direction < 0) {
    tr.delete(pos, pos + node.nodeSize);
    tr.insert(pos - sibling.nodeSize, node);
  } else {
    tr.delete(pos, pos + node.nodeSize);
    tr.insert(pos + sibling.nodeSize, node);
  }
  const nextPos = direction < 0 ? pos - sibling.nodeSize : pos + sibling.nodeSize;
  tr.setSelection(NodeSelection.create(tr.doc, nextPos));
  editor.view.dispatch(tr);
}

function scaleSelectedImage(editor: Editor, factor: number) {
  const attrs = editor.getAttributes("image");
  const current = Number(attrs.width) || 420;
  const width = Math.min(1200, Math.max(40, Math.round(current * factor)));
  const height = attrs.height ? Math.max(20, Math.round(Number(attrs.height) * (width / current))) : null;
  setImageWidth(editor, width, height);
}

function setImageWidth(editor: Editor, width: number, height: number | null = null) {
  editor.chain().focus().updateAttributes("image", { width, height }).run();
  const img = editor.view.dom.querySelector<HTMLImageElement>("[data-resize-container].ProseMirror-selectednode img, img.ProseMirror-selectednode");
  if (img) {
    img.style.width = `${width}px`;
    img.style.height = "auto";
  }
  syncImageLayout(editor.view.dom);
}

function selectImageBySrc(editor: Editor, src: string) {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "image" && node.attrs.src === src) found = pos;
  });
  if (found >= 0) editor.commands.setNodeSelection(found);
}

function Tool({ children, active, onClick }: { children: string; active?: boolean; onClick: () => void }) {
  return (
    <Button type="button" size="xs" variant={active ? "default" : "outline"} onClick={onClick}>
      {children}
    </Button>
  );
}

export function RichBody({ html }: { html: string }) {
  const safe = bodyToHtml(html);
  if (!safe) return <p className="text-sm text-muted-foreground">这份模板还没有合同正文。可以在编辑里按 Word 的方式补上格式和条款。</p>;
  return <div className="word-page rounded-lg border bg-white px-6 py-5 shadow-sm" dangerouslySetInnerHTML={{ __html: safe }} />;
}
