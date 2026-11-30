import { readWorkspaceLaunch, registerWorkspaceLifecycle } from "workos-sdk/lifecycle";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  NotebookPen,
  Library,
  Pin,
  FolderOpen,
  Folder,
  SquarePen,
  Search,
  PanelLeft,
  ArrowLeft,
  Bold,
  Italic,
  Heading2,
  List,
  ListChecks,
  Code2,
  Link as LinkIcon,
  Download,
  Trash2,
  Plus,
  Table2,
  X,
  Upload,
  Copy,
  HardDrive,
  Menu,
} from "lucide-react";
import { Editor, format } from "./Editor.jsx";
import {
  native,
  restore,
  choose,
  device,
  titleOf,
  filename,
  app,
  activatedFile,
  legacy,
} from "./storage.js";
import "./style.css";

function IconButton({ icon: Icon, label, ...props }) {
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      {...props}
    >
      <Icon size={17} />
    </button>
  );
}
function date(value) {
  if (!value) return "";
  const d = new Date(value);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" }
      : {}),
  });
}
const shortError = (e) => e?.message || String(e);
const cancelled = (e) =>
  e?.code === "E_CANCELLED" || e?.name === "AbortError" || shortError(e).includes("E_CANCELLED");
function readSetting(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("worknote." + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function setting(key, value) {
  try {
    localStorage.setItem("worknote." + key, JSON.stringify(value));
  } catch {}
}
function download(note) {
  const url = URL.createObjectURL(
    new Blob([note.text], { type: "text/markdown;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = note.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function App() {
  const [folder, setFolder] = useState(null),
    [rows, setRows] = useState([]),
    [note, setNote] = useState(null);
  const [error, setError] = useState("");
  const [query, search] = useState(""),
    [filter, setFilter] = useState("all"),
    [pins, setPins] = useState([]);
  const [sidebar, setSidebar] = useState(false),
    [mobilePage, setMobilePage] = useState("list");
  const [dialog, setDialog] = useState(""),
    [name, setName] = useState(""),
    [menu, setMenu] = useState(false),
    [busy, setBusy] = useState(false);
  const active = useRef(null),
    notebook = useRef(null),
    timer = useRef(),
    tail = useRef(Promise.resolve()),
    blocked = useRef(false);
  const searchBox = useRef(),
    editor = useRef(),
    importer = useRef(),
    commands = useRef({}),
    dialogNode = useRef();
  const pinKey = (f) => "pins." + (native ? f.path : f.id);
  const ordered = (items) =>
    [...items].sort(
      (a, b) => b.modified - a.modified || a.name.localeCompare(b.name),
    );
  function show(doc, navigate = true) {
    active.current = doc;
    setNote(doc);
    setMenu(false);
    if (navigate) setMobilePage("page");
  }
  function touch(n) {
    if (n.storage !== notebook.current) return;
    setRows((items) =>
      ordered([
        { name: n.name, modified: Date.now() },
        ...items.filter((i) => i.name !== n.name),
      ]),
    );
  }
  function flush() {
    clearTimeout(timer.current);
    const n = active.current;
    const task = tail.current.then(async () => {
      if (!n?.dirty) return true;
      try {
        while (n.dirty) {
          const text = n.text;
          n.version = await n.storage.write(n.name, text, n.version);
          n.dirty = n.text !== text;
          touch(n);
        }
        if (active.current === n) {
          setError("");
        }
        return true;
      } catch (e) {
        setError(shortError(e));
        return false;
      }
    });
    tail.current = task.catch(() => false);
    return task;
  }
  function edit(text) {
    const n = active.current;
    if (!n || n.readonly) return;
    n.text = text;
    n.dirty = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 350);
  }
  async function run(fn) {
    if (blocked.current) return false;
    blocked.current = true;
    setBusy(true);
    try {
      if (!(await flush())) return false;
      setError("");
      await fn();
      return true;
    } catch (e) {
      if (!cancelled(e)) setError(shortError(e));
      return false;
    } finally {
      blocked.current = false;
      setBusy(false);
    }
  }
  async function open(f, name, navigate = true) {
    const data = await f.read(name);
    show(
      {
        name,
        text: data.text,
        version: data.version,
        storage: f,
        readonly: f.writable === false,
      },
      navigate,
    );
    if (f === notebook.current) setting("last." + pinKey(f), name);
  }
  async function load(f, preferred, navigate = false) {
    notebook.current = f;
    setFolder(f);
    setRows([]);
    setQueryAndFilter();
    setPins(readSetting(pinKey(f), []));
    show(null, false);
    const items = ordered(await f.list());
    setRows(items);
    const last = preferred || readSetting("last." + pinKey(f), "");
    const first = items.find((i) => i.name === last) || items[0];
    if (first) await open(f, first.name, navigate);
    else setMobilePage("list");
  }
  function setQueryAndFilter() {
    search("");
    setFilter("all");
    setSidebar(false);
  }
  async function start() {
    const f = await restore();
    await load(f);
    if (native) {
      const id = readWorkspaceLaunch().document;
      if (id) await openLegacy(id);
    }
  }
  async function receive(file) {
    const ext = activatedFile(file);
    if (ext) await open(ext, ext.name);
  }
  async function openLegacy(id) {
    const doc = await legacy(id);
    show({ ...doc, readonly: true });
  }
  async function refresh() {
    const f = notebook.current,
      n = active.current;
    if (!f || n?.dirty || blocked.current) return true;
    return run(async () => {
      setRows(ordered(await f.list()));
      if (n?.storage && !n.dirty) {
        const data = await n.storage.read(n.name);
        if (active.current === n && data.version !== n.version && !n.dirty)
          show({ ...n, ...data }, false);
      }
    });
  }
  function requestName(action) {
    setName(
      action === "copy"
        ? note?.legacy
          ? titleOf(note.name)
          : titleOf(note.name) + " copy"
        : "",
    );
    setDialog(action);
    setMenu(false);
  }
  async function create(input, content) {
    const f = notebook.current;
    if (!f) throw new Error("Choose a notebook first.");
    const name = filename(input);
    const text = content ?? "# " + titleOf(name) + "\n\n";
    const version = await f.write(name, text, "new");
    const n = {
      name,
      text,
      version,
      storage: f,
      focusOnCreate: content == null,
    };
    touch(n);
    setQueryAndFilter();
    show(n);
    setting("last." + pinKey(f), name);
  }
  function changeFolder() {
    setDialog("");
    setMenu(false);
    void run(async () => {
      await load(await choose());
      setMobilePage("list");
    });
  }
  function pin() {
    const f = notebook.current,
      n = active.current;
    if (!f || n?.storage !== f) return;
    const next = pins.includes(n.name)
      ? pins.filter((p) => p !== n.name)
      : [...pins, n.name];
    setPins(next);
    setting(pinKey(f), next);
  }
  commands.current = {
    flush,
    refresh,
    run,
    receive,
    openLegacy,
    newNote: () => requestName("new"),
    start,
    busy,
    dialog,
  };
  useEffect(() => {
    const cmd = () => commands.current;
    const started = cmd().run(cmd().start);
    const unregister = registerWorkspaceLifecycle({
      flush: () => cmd().flush(),
      resume: () => cmd().refresh(),
      openDocument: (id) => cmd().run(() => cmd().openLegacy(id)),
    });
    let listening = true;
    let pending = started;
    const activation = native ? app.onActivation(({ files }) => {
      const file = files?.[0];
      if (file) pending = pending.then(() => listening && cmd().run(() => cmd().receive(file)));
    }) : undefined;
    void activation?.ready.catch((error) => { if (listening) setError(shortError(error)); });
    const key = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void cmd().flush();
      }
      if (cmd().dialog || cmd().busy) return;
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMobilePage("list");
        searchBox.current?.focus();
      }
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        cmd().newNote();
      }
    };
    const hidden = () => {
      if (document.hidden) void cmd().flush();
    };
    const leaving = (e) => {
      if (active.current?.dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    return () => {
      listening = false;
      activation?.remove();
      unregister();
      document.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
    };
  }, []);
  useEffect(() => {
    if (dialog) dialogNode.current?.showModal();
    else dialogNode.current?.close();
  }, [dialog]);
  useEffect(() => {
    if (!menu) return;
    const close = (e) => {
      if (!e.target.closest(".actions")) setMenu(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const visible = rows.filter(
    (r) =>
      (filter !== "pinned" || pins.includes(r.name)) &&
      titleOf(r.name).toLowerCase().includes(query.toLowerCase()),
  );
  const inFolder = note && note.storage === folder;
  const canChoose = native || !!window.showDirectoryPicker;
  const title = filter === "all" ? "All notes" : "Pinned";
  const setFilterView = (value) => {
    setFilter(value);
    search("");
    setSidebar(false);
    setMobilePage("list");
  };
  return (
    <div
      className={
        "workspace mobile-" + mobilePage + (sidebar ? " sidebar-open" : "")
      }
      aria-busy={busy}
    >
      {sidebar && (
        <button
          className="scrim"
          aria-label="Close sidebar"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside className="rail">
        <div className="brand">
          <img src="./icon-192.png" alt="" />
          <span>WorkNote</span>
        </div>
        <div className="navgroup">
          <h2>Library</h2>
          <button
            className={"navitem " + (filter === "all" ? "active" : "")}
            onClick={() => setFilterView("all")}
          >
            <Library /> All notes
          </button>
          <button
            className={"navitem " + (filter === "pinned" ? "active" : "")}
            onClick={() => setFilterView("pinned")}
          >
            <Pin /> Pinned
          </button>
        </div>
        <div className="navgroup">
          <h2>Folders</h2>
          <button className="navitem" onClick={() => setFilterView("all")}>
            <Folder />
            <span>{folder?.name || "Notebook"}</span>
          </button>
          {canChoose && (
            <button
              className="navitem subtle"
              disabled={busy}
              onClick={changeFolder}
            >
              <FolderOpen />
              Choose folder…
            </button>
          )}
          {!native && folder?.dir && (
            <button
              className="navitem subtle"
              disabled={busy}
              onClick={() => run(async () => load(await device()))}
            >
              <HardDrive />
              On this device
            </button>
          )}
        </div>
      </aside>
      <section className="notelist" aria-label="Note list">
        <header className="listhead">
          <IconButton
            icon={PanelLeft}
            label="Show folders"
            data-mobile=""
            onClick={() => setSidebar(true)}
          />
          <h1>{title}</h1>
          <IconButton
            icon={Upload}
            label="Import Markdown"
            disabled={busy || !folder}
            onClick={() => importer.current?.click()}
          />
          <IconButton
            icon={SquarePen}
            label="New note"
            disabled={busy || !folder}
            onClick={() => requestName("new")}
          />
        </header>
        <label className="search">
          <Search size={15} />
          <input
            ref={searchBox}
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Search notes"
            aria-label="Search notes"
          />
          {query && (
            <IconButton
              icon={X}
              label="Clear search"
              onClick={() => search("")}
            />
          )}
        </label>
        <div className="rows">
          {visible.length ? (
            visible.map((r) => (
              <button
                disabled={busy}
                className={
                  "row " + (inFolder && note.name === r.name ? "selected" : "")
                }
                key={r.name}
                onClick={() => run(() => open(folder, r.name))}
              >
                <strong>
                  {pins.includes(r.name) && <Pin size={12} />} {titleOf(r.name)}
                </strong>
                <span>{date(r.modified)}</span>
              </button>
            ))
          ) : (
            <p className="listempty">
              {query
                ? "No matching notes."
                : filter === "pinned"
                  ? "Pinned notes appear here."
                  : "No notes in this folder."}
            </p>
          )}
        </div>
        <input
          hidden
          type="file"
          ref={importer}
          accept=".md,.markdown,text/markdown,text/plain"
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = "";
            if (file)
              void run(async () => {
                if (file.size > 8388608)
                  throw new Error("This file exceeds 8 MiB.");
                await create(file.name, await file.text());
              });
          }}
        />
      </section>
      <main className="sheet">
        <header className="toolbar">
          <IconButton
            icon={ArrowLeft}
            label="Back to notes"
            data-phone=""
            onClick={() => setMobilePage("list")}
          />
          {note && !note.readonly && (
            <div
              className="formatbar"
              role="toolbar"
              aria-label="Text formatting"
            >
              {[
                [Heading2, "Heading"],
                [Bold, "Bold"],
                [Italic, "Italic"],
                [List, "Bullet list"],
                [ListChecks, "Checklist"],
                [LinkIcon, "Link"],
                [Code2, "Code block"],
                [Table2, "Table"],
              ].map(([icon, label]) => (
                <IconButton
                  key={label}
                  icon={icon}
                  label={label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    label === "Link"
                      ? (setName(""), setDialog("link"))
                      : format(editor.current, label)
                  }
                />
              ))}
            </div>
          )}
          <div className="tools">
            {note && (
              <>
                {inFolder && (
                  <IconButton
                    icon={Pin}
                    label={pins.includes(note.name) ? "Unpin note" : "Pin note"}
                    aria-pressed={pins.includes(note.name)}
                    onClick={pin}
                  />
                )}
                <div className="actions">
                  <IconButton
                    icon={Menu}
                    label="Note actions"
                    aria-expanded={menu}
                    onClick={() => setMenu(!menu)}
                  />
                  {menu && (
                    <div className="popover">
                      <button
                        onClick={() => {
                          download(note);
                          setMenu(false);
                        }}
                      >
                        <Download />
                        Download Markdown
                      </button>
                      <button onClick={() => requestName("copy")}>
                        <Copy />
                        Save a copy…
                      </button>
                      {inFolder && (
                        <button
                          onClick={() => {
                            setDialog("delete");
                            setMenu(false);
                          }}
                        >
                          <Trash2 />
                          Delete note…
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </header>
        {error && (
          <div className="notice" role="alert">
            {error}
            <div>
              {note?.dirty && (
                <button onClick={() => download(note)}>Download draft</button>
              )}
              {folder?.dir && (
                <button
                  onClick={() =>
                    run(async () => {
                      if (
                        (await folder.dir.requestPermission({
                          mode: "readwrite",
                        })) === "granted"
                      )
                        await load(folder);
                    })
                  }
                >
                  Reconnect folder
                </button>
              )}
              {canChoose && !note?.dirty && (
                <button onClick={changeFolder}>Choose folder</button>
              )}
              {note?.dirty && (
                <button onClick={() => flush()}>Retry save</button>
              )}
              {!native && folder?.dir && (
                <button onClick={() => run(async () => load(await device()))}>
                  On this device
                </button>
              )}
            </div>
          </div>
        )}
        {note ? (
          <>
            {note.legacy && (
              <div className="notice">
                Workspace document{" "}
                <button onClick={() => requestName("copy")}>
                  Save as editable Markdown
                </button>
              </div>
            )}
            <div className="paper" inert={busy ? true : undefined}>
              <div className="page">
                <Editor
                  note={note}
                  onEdit={edit}
                  editor={editor}
                  onError={setError}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="blank">
            <NotebookPen size={46} />
            <h2>{busy ? "Opening notebook…" : "Your notebook"}</h2>
            <p>
              {rows.length
                ? "Select a note to open it."
                : "Create a Markdown note to start writing."}
            </p>
            <button
              className="primary"
              disabled={busy || !folder}
              onClick={() => requestName("new")}
            >
              <Plus size={16} />
              New note
            </button>
          </div>
        )}
      </main>
      <dialog ref={dialogNode} onCancel={() => setDialog("")}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await run(async () => {
                if (dialog === "link") {
                  const href = name.trim();
                  if (!/^(https?:\/\/|mailto:|#|\.\.?\/)/i.test(href))
                    throw new Error(
                      "Enter a web address, email link, or relative path.",
                    );
                  format(editor.current, "Link", href);
                } else if (dialog === "delete") {
                  await folder.remove(note.name, note.version);
                  await load(folder);
                } else
                  await create(name, dialog === "copy" ? note.text : undefined);
              })
            )
              setDialog("");
          }}
        >
          <h2>
            {dialog === "link"
              ? "Insert link"
              : dialog === "delete"
                ? "Delete note?"
                : dialog === "copy"
                  ? "Save a copy"
                  : "New note"}
          </h2>
          {dialog === "delete" ? (
            <p>
              Delete “{note && titleOf(note.name)}” from {folder?.name}? This
              removes the Markdown file.
            </p>
          ) : (
            <label>
              {dialog === "link" ? "Link address" : "Note name"}
              <input
                autoFocus
                required
                maxLength={dialog === "link" ? 2048 : 160}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={dialog === "link" ? "https://" : "Untitled note"}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="dialogbuttons">
            <button
              type="button"
              onClick={() => {
                setDialog("");
                setError("");
              }}
            >
              Cancel
            </button>
            <button
              className={dialog === "delete" ? "danger" : "primary"}
              disabled={busy}
            >
              {dialog === "link"
                ? "Insert link"
                : dialog === "delete"
                  ? "Delete"
                  : dialog === "copy"
                    ? "Save copy"
                    : "Create note"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
if (
  import.meta.env.PROD &&
  /^https?:$/.test(location.protocol) &&
  "serviceWorker" in navigator
) {
  navigator.serviceWorker.register("./sw.js").catch(console.error);
}
