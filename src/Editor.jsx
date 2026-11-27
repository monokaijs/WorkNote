import React, { useLayoutEffect, useRef } from "react";
import {
  Editor as Milkdown,
  rootCtx,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  commandsCtx,
  serializerCtx,
  remarkStringifyOptionsCtx,
} from "@milkdown/kit/core";
import {
  commonmark,
  toggleStrongCommand,
  toggleEmphasisCommand,
  wrapInHeadingCommand,
  wrapInBulletListCommand,
  createCodeBlockCommand,
} from "@milkdown/kit/preset/commonmark";
import { gfm, insertTableCommand } from "@milkdown/kit/preset/gfm";
import { history } from "@milkdown/kit/plugin/history";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { Plugin, TextSelection } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";
import "@milkdown/kit/prose/view/style/prosemirror.css";
import "@milkdown/kit/prose/tables/style/tables.css";

const actions = {
  Bold: toggleStrongCommand,
  Italic: toggleEmphasisCommand,
  "Bullet list": wrapInBulletListCommand,
  "Code block": createCodeBlockCommand,
  Table: insertTableCommand,
};

function toggleTask(view, commands) {
  function item() {
    const cursor = view.state.selection.$from;
    for (let depth = cursor.depth; depth > 0; depth--) {
      if (cursor.node(depth).type.name === "list_item")
        return cursor.before(depth);
    }
  }
  if (item() == null) commands.call(wrapInBulletListCommand.key);
  const pos = item();
  if (pos == null) return;
  const node = view.state.doc.nodeAt(pos);
  view.dispatch(
    view.state.tr.setNodeMarkup(pos, null, {
      ...node.attrs,
      checked: node.attrs.checked == null ? false : null,
    }),
  );
}

export function format(editor, action, url) {
  editor?.action((ctx) => {
    const commands = ctx.get(commandsCtx),
      view = ctx.get(editorViewCtx);
    if (action === "Heading") {
      const block = view.state.selection.$from.parent;
      commands.call(
        wrapInHeadingCommand.key,
        block.type.name === "heading" && block.attrs.level === 2 ? 0 : 2,
      );
    } else if (action === "Checklist") toggleTask(view, commands);
    else if (action === "Link") {
      const { from, to } = view.state.selection;
      const link = view.state.schema.marks.link.create({ href: url });
      const tr = view.state.tr;
      if (from === to)
        tr.insertText(url)
          .addMark(from, from + url.length, link)
          .removeStoredMark(link.type);
      else tr.addMark(from, to, link);
      view.dispatch(tr);
    } else commands.call(actions[action].key);
    view.focus();
  });
}

function taskItem(node, view, getPos) {
  if (node.attrs.checked == null) return null;
  const dom = document.createElement("li");
  dom.dataset.itemType = "task";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.contentEditable = "false";
  checkbox.setAttribute("aria-label", "Task complete");
  checkbox.checked = node.attrs.checked;
  checkbox.disabled = !view.editable;
  const contentDOM = document.createElement("div");
  dom.append(checkbox, contentDOM);
  checkbox.addEventListener("change", () => {
    const pos = getPos(),
      item = view.state.doc.nodeAt(pos);
    if (!view.editable || !item) return;
    view.dispatch(
      view.state.tr.setNodeMarkup(pos, null, {
        ...item.attrs,
        checked: checkbox.checked,
      }),
    );
  });
  return {
    dom,
    contentDOM,
    stopEvent: (e) => e.target === checkbox,
    ignoreMutation: (mutation) =>
      mutation.type === "attributes" && mutation.target === checkbox,
    update(next) {
      if (next.type !== node.type || next.attrs.checked == null) return false;
      checkbox.checked = next.attrs.checked;
      return true;
    },
  };
}

export function Editor({ note, onEdit, editor, onError }) {
  const parent = useRef(null);
  useLayoutEffect(() => {
    let closed = false;
    const synchronize = $prose(
      (ctx) =>
        new Plugin({
          view: () => ({
            update(view, previous) {
              if (
                !closed &&
                !note.readonly &&
                !previous.doc.eq(view.state.doc)
              ) {
                onEdit(ctx.get(serializerCtx)(view.state.doc));
              }
            },
          }),
        }),
    );
    const instance = Milkdown.make()
      .config((ctx) => {
        ctx.set(rootCtx, parent.current);
        ctx.set(defaultValueCtx, note.text);
        ctx.update(remarkStringifyOptionsCtx, (prev) => ({
          ...prev,
          bullet: "-",
          fences: true,
        }));
        ctx.update(editorViewOptionsCtx, (prev) => ({
          ...prev,
          attributes: {
            class: "prose",
            "aria-label": "Markdown editor",
            "aria-multiline": "true",
            "aria-readonly": String(!!note.readonly),
            spellcheck: "true",
          },
          editable: () => !note.readonly,
          nodeViews: { ...prev.nodeViews, list_item: taskItem },
        }));
      })
      .use(commonmark)
      .use(gfm)
      .use(history)
      .use(clipboard)
      .use(synchronize);
    const ready = instance
      .create()
      .then(() => {
        if (closed) return;
        editor.current = instance;
        if (note.focusOnCreate)
          instance.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            view.dispatch(
              view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)),
            );
            view.focus();
            note.focusOnCreate = false;
          });
      })
      .catch((e) => {
        if (!closed) onError(e.message || String(e));
      });
    return () => {
      closed = true;
      editor.current = null;
      void ready.then(() => instance.destroy());
    };
  }, [note]);
  return <div ref={parent} className="writing-surface" />;
}
