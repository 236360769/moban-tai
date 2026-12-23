"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { Button } from "@/components/ui/button";
import { bodyToHtml } from "@/lib/html";

const FONTS = ["宋体", "黑体", "楷体", "仿宋", "微软雅黑"];
const SIZES = ["12px", "14px", "16px", "18px", "22px", "28px"];

export function RichEditor({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      TextStyleKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: bodyToHtml(value) || "<p></p>",
    editorProps: {
      attributes: {
        class: "word-page min-h-72 px-6 py-5 outline-none",
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  if (!editor) return <p className="text-sm text-muted-foreground">正在打开正文编辑器…</p>;

  return (
    <div className="overflow-hidden rounded-lg border bg-[#f7f4ee]">
      <div className="flex flex-wrap gap-1 border-b bg-card p-2">
        <Tool active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>加粗</Tool>
        <Tool active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>斜体</Tool>
        <Tool active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>下划线</Tool>
        <Tool active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}>删除线</Tool>
        <Tool active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>标题1</Tool>
        <Tool active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>标题2</Tool>
        <Tool active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>标题3</Tool>
        <Tool active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>项目符号</Tool>
        <Tool active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>编号</Tool>
        <Tool active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}>左对齐</Tool>
        <Tool active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}>居中</Tool>
        <Tool active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}>右对齐</Tool>
        <Tool onClick={() => editor.chain().focus().setTextAlign("justify").run()}>两端对齐</Tool>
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
        <Tool onClick={() => editor.chain().focus().undo().run()}>撤销</Tool>
        <Tool onClick={() => editor.chain().focus().redo().run()}>重做</Tool>
      </div>
      <div className="bg-white shadow-sm">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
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
