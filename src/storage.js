import { get, set, update } from "idb-keyval";
import welcome from "./welcome.md?raw";

const bridge = window.webkit?.messageHandlers?.workosApp;
export const native = location.protocol === "workspace:" && !!bridge;
export const call = (method, args = {}) =>
  bridge.postMessage({ version: 1, method, ...args });
export const isMarkdown = (name) =>
  /\.(md|markdown)$/i.test(name) && !name.startsWith(".");
export const titleOf = (name) => name.replace(/\.(md|markdown)$/i, "");
export function filename(input) {
  let name = input.trim();
  if (!isMarkdown(name)) name += ".md";
  if (
    !input.trim() ||
    name.startsWith(".") ||
    /[/\\:\x00-\x1f]/.test(name) ||
    new TextEncoder().encode(name).length > 255
  )
    throw new Error("Enter a valid Markdown filename.");
  return name;
}
const conflict = () =>
  new Error(
    "The file changed elsewhere. Download your draft before reopening the note.",
  );
const localKey = "worknote.documents";
const first = () => [
  {
    name: "Welcome to WorkNote.md",
    modified: Date.now(),
    version: 1,
    text: welcome,
  },
];
const local = {
  id: "device",
  path: "On this device",
  name: "My notebook",
  async list() {
    await update(localKey, (notes) => notes ?? first());
    return (await get(localKey)).map(({ name, modified }) => ({
      name,
      modified,
    }));
  },
  async read(name) {
    const note = (await get(localKey))?.find((n) => n.name === name);
    if (!note) throw new Error("Note no longer exists.");
    return note;
  },
  async write(name, text, version) {
    let next;
    await update(localKey, (notes) => {
      notes ??= [];
      const old = notes.find((n) => n.name === name);
      if ((old?.version ?? "new") !== version) throw conflict();
      next = (old?.version ?? 0) + 1;
      return [
        ...notes.filter((n) => n !== old),
        { name, text, version: next, modified: Date.now() },
      ];
    });
    return next;
  },
  async remove(name, version) {
    await update(localKey, (notes) => {
      if (notes.find((n) => n.name === name)?.version !== version)
        throw conflict();
      return notes.filter((n) => n.name !== name);
    });
  },
};
function hostFolder(folder) {
  const request = (method, args) =>
    call("notes." + method, { folder: folder.id, ...args });
  return {
    ...folder,
    list: () => request("list"),
    read: (name) => request("read", { name }),
    write: (name, text, version) =>
      request("write", { name, text, expectedVersion: version }),
    remove: (name, version) =>
      request("remove", { name, expectedVersion: version }),
  };
}
async function fileVersion(file) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
function disk(dir, id) {
  const open = (name, create = false) => dir.getFileHandle(name, { create });
  const checkSize = (file) => {
    if (file.size > 8 * 1024 * 1024)
      throw new Error("This note exceeds 8 MiB.");
  };
  const read = async (name) => {
    const file = await (await open(name)).getFile();
    checkSize(file);
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      ),
      version: await fileVersion(file),
    };
  };
  const locked = (name, fn) =>
    navigator.locks.request("worknote:file:" + name, fn);
  return {
    id,
    name: dir.name,
    path: dir.name,
    dir,
    async list() {
      const notes = [];
      for await (const entry of dir.values())
        if (entry.kind === "file" && isMarkdown(entry.name))
          notes.push({
            name: entry.name,
            modified: (await entry.getFile()).lastModified,
          });
      return notes;
    },
    read,
    write(name, text, version) {
      return locked(name, async () => {
        let handle;
        try {
          handle = await open(name);
        } catch (error) {
          if (error.name !== "NotFoundError") throw error;
        }
        if (
          handle
            ? version === "new" || (await read(name)).version !== version
            : version !== "new"
        )
          throw conflict();
        const blob = new Blob([text]);
        checkSize(blob);
        handle ??= await open(name, true);
        const writer = await handle.createWritable();
        await writer.write(blob);
        await writer.close();
        return fileVersion(blob);
      });
    },
    remove(name, version) {
      return locked(name, async () => {
        if ((await read(name)).version !== version) throw conflict();
        await dir.removeEntry(name);
      });
    },
  };
}
export async function restore() {
  if (native) return hostFolder(await call("notes.restore"));
  const stored = await get("worknote.folder");
  return stored ? disk(stored.handle, stored.id) : local;
}
export async function choose() {
  if (native) return hostFolder(await call("notes.choose"));
  const handle = await window.showDirectoryPicker({
    mode: "readwrite",
    id: "worknote",
  });
  const old = await get("worknote.folder");
  const id =
    old && (await handle.isSameEntry(old.handle))
      ? old.id
      : crypto.randomUUID();
  await set("worknote.folder", { handle, id });
  return disk(handle, id);
}
export async function device() {
  await set("worknote.folder", null);
  return local;
}
export async function activation() {
  const event = await call("app.activation");
  const file = event.files?.[0];
  if (!file) return;
  return {
    name: file.name,
    writable: file.writable,
    async read() {
      const { base64, version } = await call("files.read", { id: file.id });
      return {
        text: new TextDecoder("utf-8", { fatal: true }).decode(
          Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
        ),
        version,
      };
    },
    async write(_, text, version) {
      const bytes = new TextEncoder().encode(text);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return call("files.write", {
        id: file.id,
        expectedVersion: version,
        base64: btoa(binary),
      });
    },
  };
}
export async function legacy(id) {
  const response = await window.webkit.messageHandlers.workspace.postMessage({
    protocolVersion: 1,
    requestId: crypto.randomUUID(),
    method: "documents.read",
    params: { id },
  });
  if (!response.ok || response.result.kind !== "note")
    throw new Error("This note could not be opened.");
  const { title, data } = response.result;
  function markdown(node) {
    if (!node) return "";
    const inner = (node.content ?? []).map(markdown);
    switch (node.type) {
      case "text":
        return (node.marks ?? []).reduce((s, mark) => {
          const tag = { bold: "**", italic: "*", strike: "~~", code: "`" }[
            mark.type
          ];
          return tag
            ? tag + s + tag
            : mark.type === "link"
              ? "[" + s + "](" + mark.attrs.href + ")"
              : s;
        }, node.text ?? "");
      case "hardBreak":
        return "  \n";
      case "heading":
        return (
          "#".repeat(Math.min(6, Math.max(1, node.attrs?.level ?? 1))) +
          " " +
          inner.join("")
        );
      case "paragraph":
        return inner.join("");
      case "bulletList":
        return inner.map((s) => "- " + s).join("\n");
      case "orderedList":
        return inner
          .map((s, i) => i + (node.attrs?.start ?? 1) + ". " + s)
          .join("\n");
      case "codeBlock":
        return (
          "```" + (node.attrs?.language ?? "") + "\n" + inner.join("") + "\n```"
        );
      case "blockquote":
        return inner
          .join("\n\n")
          .split("\n")
          .map((s) => "> " + s)
          .join("\n");
      case "horizontalRule":
        return "---";
      default:
        return inner.join("\n\n");
    }
  }
  return { name: title + ".md", text: markdown(data.content), legacy: true };
}
