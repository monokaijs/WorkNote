import React, { useLayoutEffect, useRef } from "react";
import {
  EditorView,
  keymap,
  drawSelection,
  highlightActiveLine,
} from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { marked } from "marked";
import DOMPurify from "dompurify";

const highlights = HighlightStyle.define([
  { tag: t.heading, color: "var(--ink)", fontWeight: "720" },
  { tag: t.heading1, fontSize: "1.6em", letterSpacing: "-.035em" },
  { tag: t.heading2, fontSize: "1.25em" },
  { tag: t.strong, fontWeight: "bold" },
  { tag: t.emphasis, fontStyle: "italic" },
  {
    tag: [t.processingInstruction, t.punctuation, t.meta],
    color: "var(--muted)",
  },
  { tag: [t.link, t.url, t.monospace], color: "var(--accent)" },
  { tag: t.strikethrough, textDecoration: "line-through" },
]);

export function format(view, before, after = "", placeholder = "text") {
  if (!view) return;
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to) || placeholder;
  view.dispatch({
    changes: { from, to, insert: before + selected + after },
    selection: {
      anchor: from + before.length,
      head: from + before.length + selected.length,
    },
    scrollIntoView: true,
  });
  view.focus();
}
export function Editor({ note, onEdit, editor }) {
  const parent = useRef(null);
  useLayoutEffect(() => {
    const view = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: note.text,
        extensions: [
          markdown({ extensions: GFM }),
          syntaxHighlighting(highlights),
          history(),
          drawSelection(),
          highlightActiveLine(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": "Markdown editor",
            role: "textbox",
            "aria-multiline": "true",
            spellcheck: "true",
          }),
          keymap.of([
            {
              key: "Mod-b",
              run: (view) => {
                format(view, "**", "**");
                return true;
              },
            },
            {
              key: "Mod-i",
              run: (view) => {
                format(view, "*", "*");
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onEdit(update.state.doc.toString());
          }),
        ],
      }),
    });
    editor.current = view;
    return () => {
      view.destroy();
      editor.current = null;
    };
  }, [note]);
  return <div className="editor" ref={parent} />;
}
export function Preview({ text }) {
  const html = React.useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text), {
        USE_PROFILES: { html: true },
        FORBID_TAGS: [
          "style",
          "form",
          "button",
          "textarea",
          "select",
          "audio",
          "video",
          "iframe",
        ],
        FORBID_ATTR: [
          "style",
          "class",
          "id",
          "name",
          "srcset",
          "autofocus",
          "contenteditable",
        ],
      }),
    [text],
  );
  return (
    <article
      className="prose"
      onClick={(event) => {
        const a = event.target.closest("a");
        if (a && /^https?:$/.test(a.protocol)) {
          event.preventDefault();
          window.open(a.href, "_blank", "noopener,noreferrer");
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
