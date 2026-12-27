import type { Editor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { twMerge } from "tailwind-merge";

import { isCompositionKey } from "~/utils/keyboard";

interface PlainTextEditorProps {
  content: string;
  onChange?: (value: string) => void;
  onBlur?: (value: string) => void;
  onEnter?: (value: string) => void;
  onEscape?: () => void;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
}

export default function PlainTextEditor({
  content,
  onChange,
  onBlur,
  onEnter,
  onEscape,
  readOnly = false,
  placeholder,
  className,
}: PlainTextEditorProps) {
  const onEnterRef = useRef(onEnter);
  const onEscapeRef = useRef(onEscape);
  const onBlurRef = useRef(onBlur);
  const onChangeRef = useRef(onChange);
  const contentRef = useRef(content);

  useEffect(() => {
    onEnterRef.current = onEnter;
  }, [onEnter]);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);
  useEffect(() => {
    onBlurRef.current = onBlur;
  }, [onBlur]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  // Null on the first render despite the types
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          bold: false,
          italic: false,
          strike: false,
          code: false,
          codeBlock: false,
          blockquote: false,
          heading: false,
          bulletList: false,
          orderedList: false,
          listItem: false,
          horizontalRule: false,
          hardBreak: false,
          link: false,
          underline: false,
          trailingNode: false,
          listKeymap: false,
        }),
        Placeholder.configure({ placeholder }),
      ],
      content,
      editable: !readOnly,
      onUpdate: ({ editor }) => onChangeRef.current?.(editor.getText()),
      onBlur: ({ editor }) => onBlurRef.current?.(editor.getText()),
      editorProps: {
        // Skip ProseMirror's shortcuts without cancelling the native IME action.
        handleDOMEvents: {
          keydown: (_view, event) =>
            (event.key === "Enter" || event.key === "Escape") &&
            isCompositionKey(event),
        },
        handleKeyDown: (view, event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onEnterRef.current?.(view.state.doc.textContent.trim());
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            editor?.commands.setContent(contentRef.current, {
              emitUpdate: false,
            });
            editor?.commands.blur();
            onEscapeRef.current?.();
            return true;
          }
          return false;
        },
        attributes: {
          class: "outline-hidden focus:outline-hidden focus-visible:ring-0",
        },
      },
    },
    [],
  ) as Editor | null;

  useEffect(() => {
    if (!editor) return;
    if (content !== editor.getText()) {
      editor.commands.setContent(content, { emitUpdate: false });
    }
  }, [content, editor]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly);
  }, [readOnly, editor]);

  return (
    <>
      <style jsx global>{`
        .plain-text-editor p.is-empty::before {
          content: attr(data-placeholder);
          float: left;
          height: 0;
          pointer-events: none;
          color: var(--placeholder-color, #9ca3af);
        }
        .plain-text-editor .tiptap p {
          margin: 0 !important;
        }
      `}</style>
      <EditorContent
        editor={editor}
        className={twMerge("plain-text-editor", className)}
      />
    </>
  );
}
