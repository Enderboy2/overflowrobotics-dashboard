"use client";

import * as React from "react";
import { format, isSameDay, isToday, isYesterday, parseISO } from "date-fns";
import {
  ArrowLeft,
  Bell,
  BellOff,
  CircleCheck,
  CircleHelp,
  Eye,
  FileText,
  MessageSquare,
  MessagesSquare,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  SendHorizontal,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "./app-context";
import { Avatar, Button, IconButton, useToast } from "./ui";
import { deleteMessage, editMessage, getChat, sendMessage, setChatMuted, toggleReaction, togglePin, type ChatMessage } from "@/lib/actions/chat";
import { cn } from "@/lib/utils";
import type { ReactionKind } from "@/db/schema";

const REACTIONS: { kind: ReactionKind; icon: React.ReactNode; label: string }[] = [
  { kind: "like", icon: <ThumbsUp />, label: "Agree" },
  { kind: "done", icon: <CircleCheck />, label: "Done" },
  { kind: "seen", icon: <Eye />, label: "Seen" },
  { kind: "question", icon: <CircleHelp />, label: "Question" },
];

const POLL_MS = 4000;

type Chat = { messages: ChatMessage[]; lastReadAt: string | null; muted: boolean };

/** Live chat for one task: messages, threads, pins, reactions, mentions and attachments. */
export function TaskChat({ taskId, canPin, initialThread, onCount }: { taskId: string; canPin: boolean; initialThread?: string | null; onCount?: (n: number) => void }) {
  const { me } = useApp();
  const toast = useToast();
  const [chat, setChat] = React.useState<Chat | null>(null);
  const [firstUnread, setFirstUnread] = React.useState<string | null>(null);
  const [thread, setThread] = React.useState<string | null>(initialThread ?? null);
  const [pinsOpen, setPinsOpen] = React.useState(false);
  const scroller = React.useRef<HTMLDivElement>(null);
  const atBottom = React.useRef(true);

  const load = React.useCallback(
    async (first = false) => {
      const r = await getChat(taskId);
      if (!r.ok) return;
      setChat(r.data);
      onCount?.(r.data.messages.length);
      if (first) {
        const lr = r.data.lastReadAt;
        const firstNew = r.data.messages.find((m) => !m.parentId && m.userId !== me.id && (!lr || m.createdAt > lr));
        setFirstUnread(lr ? (firstNew?.id ?? null) : null);
      }
    },
    [taskId, me.id, onCount],
  );

  React.useEffect(() => {
    load(true);
    const i = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => clearInterval(i);
  }, [load]);

  const top = chat?.messages.filter((m) => !m.parentId) ?? [];
  const pinned = top.filter((m) => m.pinned);
  const lastId = top.at(-1)?.id;

  // stick to the bottom when new messages arrive (unless the reader scrolled up)
  React.useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || thread) return;
    if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastId, chat?.messages.length, thread]);

  React.useEffect(() => {
    if (!chat || !firstUnread) return;
    document.getElementById(`msg-${firstUnread}`)?.scrollIntoView({ block: "center" });
  }, [chat, firstUnread]);

  const act = async (p: Promise<{ ok: boolean; error?: string }>) => {
    const r = await p;
    if (!r.ok && r.error) toast(r.error, "error");
    load();
  };

  if (!chat)
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-[13px] text-subtle">
        <MessagesSquare className="mr-2 size-4 animate-pulse" />
        Loading chat…
      </div>
    );

  const parent = thread ? chat.messages.find((m) => m.id === thread) : null;
  const replies = thread ? chat.messages.filter((m) => m.parentId === thread) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-4 text-xs text-muted">
        {parent ? (
          <>
            <IconButton label="Back to chat" className="-ml-1.5 size-6" onClick={() => setThread(null)}>
              <ArrowLeft />
            </IconButton>
            <span className="font-medium text-fg">Thread</span>
            <span>
              {replies.length} repl{replies.length === 1 ? "y" : "ies"}
            </span>
          </>
        ) : (
          <>
            <span>
              {top.length} message{top.length === 1 ? "" : "s"}
            </span>
            {pinned.length > 0 && (
              <button onClick={() => setPinsOpen((v) => !v)} className={cn("flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface-2 hover:text-fg", pinsOpen && "bg-surface-2 text-fg")}>
                <Pin className="size-3" />
                {pinned.length} pinned
              </button>
            )}
          </>
        )}
        <button
          onClick={() => act(setChatMuted(taskId, !chat.muted))}
          className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface-2 hover:text-fg"
          title={chat.muted ? "You won't be notified about new messages here" : "You're notified about new messages here"}
        >
          {chat.muted ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
          {chat.muted ? "Muted" : "Following"}
        </button>
      </div>

      {pinsOpen && !parent && (
        <div className="max-h-40 shrink-0 overflow-y-auto border-b border-line bg-surface-2/50 px-4 py-2">
          {pinned.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setPinsOpen(false);
                document.getElementById(`msg-${m.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
              }}
              className="block w-full truncate py-1 text-left text-xs text-muted hover:text-fg"
            >
              <Pin className="mr-1.5 inline size-3" />
              {m.body || m.files.map((f) => f.name).join(", ")}
            </button>
          ))}
        </div>
      )}

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
      >
        {parent ? (
          <>
            <Message m={parent} canPin={canPin} onReply={null} act={act} big />
            <div className="my-2 flex items-center gap-2 px-2 text-[11px] text-subtle">
              <span className="h-px flex-1 bg-line" />
              {replies.length ? `${replies.length} repl${replies.length === 1 ? "y" : "ies"}` : "No replies yet"}
              <span className="h-px flex-1 bg-line" />
            </div>
            {replies.map((m, i) => (
              <Message key={m.id} m={m} prev={replies[i - 1]} canPin={false} onReply={null} act={act} />
            ))}
          </>
        ) : top.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <MessageSquare className="mb-2 size-6 text-subtle" />
            <div className="text-[13px] font-medium">Start the conversation</div>
            <p className="mt-1 max-w-xs text-[13px] text-muted">Updates, questions and files about this task live here. Type @ to mention someone.</p>
          </div>
        ) : (
          top.map((m, i) => {
            const prev = top[i - 1];
            const newDay = !prev || !isSameDay(parseISO(prev.createdAt), parseISO(m.createdAt));
            const d = parseISO(m.createdAt);
            return (
              <React.Fragment key={m.id}>
                {newDay && (
                  <div className="my-3 flex items-center gap-2 px-2 text-[11px] font-medium text-subtle">
                    <span className="h-px flex-1 bg-line" />
                    {isToday(d) ? "Today" : isYesterday(d) ? "Yesterday" : format(d, "EEEE, MMM d")}
                    <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                {firstUnread === m.id && (
                  <div className="my-2 flex items-center gap-2 px-2 text-[11px] font-semibold text-accent">
                    <span className="h-px flex-1 bg-accent/40" />
                    New
                    <span className="h-px flex-1 bg-accent/40" />
                  </div>
                )}
                <Message
                  m={m}
                  prev={newDay || firstUnread === m.id ? undefined : prev}
                  replies={chat.messages.filter((r) => r.parentId === m.id)}
                  canPin={canPin}
                  onReply={() => setThread(m.id)}
                  act={act}
                />
              </React.Fragment>
            );
          })
        )}
      </div>

      <Composer
        key={thread ?? "main"}
        taskId={taskId}
        parentId={thread}
        onSent={() => {
          atBottom.current = true;
          load();
        }}
      />
    </div>
  );
}

/* ───────── One message ───────── */

function Message({
  m,
  prev,
  replies,
  canPin,
  onReply,
  act,
  big,
}: {
  m: ChatMessage;
  prev?: ChatMessage;
  replies?: ChatMessage[];
  canPin: boolean;
  onReply: (() => void) | null;
  act: (p: Promise<{ ok: boolean; error?: string }>) => Promise<void>;
  big?: boolean;
}) {
  const { me, person } = useApp();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(m.body);
  const p = person(m.userId);
  const grouped = !!prev && prev.userId === m.userId && parseISO(m.createdAt).getTime() - parseISO(prev.createdAt).getTime() < 5 * 60e3;
  const mine = m.userId === me.id;
  const lastReply = replies?.at(-1);
  return (
    <div id={`msg-${m.id}`} className={cn("group relative flex gap-2.5 rounded-md px-2 hover:bg-surface-2/60", grouped ? "py-0.5" : "pt-2 pb-0.5", m.pinned && "bg-warn/5")}>
      <div className="w-7 shrink-0">
        {!grouped ? <Avatar id={m.userId ?? "x"} name={p?.name ?? "?"} size={28} /> : <span className="hidden pt-1 text-[10px] text-subtle group-hover:block">{format(parseISO(m.createdAt), "HH:mm")}</span>}
      </div>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] font-semibold">{p?.name ?? "Former member"}</span>
            <span className="text-[11px] text-subtle" title={format(parseISO(m.createdAt), "PPpp")}>
              {format(parseISO(m.createdAt), "HH:mm")}
            </span>
            {m.pinned && (
              <span className="flex items-center gap-0.5 text-[11px] text-warn">
                <Pin className="size-3" />
                Pinned
              </span>
            )}
          </div>
        )}
        {editing ? (
          <div className="mt-1">
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (draft.trim()) act(editMessage(m.id, draft)).then(() => setEditing(false));
                }
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setEditing(false);
                  setDraft(m.body);
                }
              }}
              rows={Math.min(8, draft.split("\n").length + 1)}
              className="input"
            />
            <div className="mt-1 text-[11px] text-subtle">Enter to save · Esc to cancel</div>
          </div>
        ) : (
          m.body && (
            <div className={cn("whitespace-pre-wrap break-words leading-relaxed", big ? "text-[14px]" : "text-[13.5px]")}>
              <MessageText text={m.body} />
              {m.editedAt && <span className="ml-1 text-[11px] text-subtle">(edited)</span>}
            </div>
          )
        )}
        {m.files.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-2">
            {m.files.map((f) =>
              f.mime.startsWith("image/") ? (
                <a key={f.id} href={`/api/files/${f.id}`} target="_blank" className="block overflow-hidden rounded-md border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${f.id}`} alt={f.name} className="max-h-48 max-w-[260px] object-cover" />
                </a>
              ) : (
                <a key={f.id} href={`/api/files/${f.id}`} target="_blank" className="flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs hover:bg-surface-2">
                  <FileText className="size-4 text-muted" />
                  <span className="max-w-[200px] truncate">{f.name}</span>
                  <span className="text-subtle">{(f.size / 1024).toFixed(0)} KB</span>
                </a>
              ),
            )}
          </div>
        )}
        {m.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.reactions.map((r) => {
              const def = REACTIONS.find((x) => x.kind === r.kind)!;
              const reacted = r.userIds.includes(me.id);
              return (
                <button
                  key={r.kind}
                  onClick={() => act(toggleReaction(m.id, r.kind))}
                  title={`${def.label}: ${r.userIds.map((id) => person(id)?.name ?? "?").join(", ")}`}
                  className={cn("flex h-6 items-center gap-1 rounded-full border px-2 text-[11.5px] [&_svg]:size-3", reacted ? "border-accent/40 bg-accent-soft text-accent" : "border-line text-muted hover:text-fg")}
                >
                  {def.icon}
                  {r.userIds.length}
                </button>
              );
            })}
          </div>
        )}
        {onReply && replies && replies.length > 0 && (
          <button onClick={onReply} className="mt-1 flex items-center gap-2 rounded-md py-1 text-xs text-info hover:underline">
            <span className="flex -space-x-1">
              {[...new Set(replies.map((r) => r.userId))].slice(0, 3).map((id) => (
                <Avatar key={id ?? "x"} id={id ?? "x"} name={person(id)?.name ?? "?"} size={16} />
              ))}
            </span>
            {replies.length} repl{replies.length === 1 ? "y" : "ies"}
            {lastReply && <span className="text-subtle">· last {format(parseISO(lastReply.createdAt), isToday(parseISO(lastReply.createdAt)) ? "HH:mm" : "MMM d")}</span>}
          </button>
        )}
      </div>

      {!editing && (
        <div className="absolute -top-3 right-2 z-10 hidden items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 shadow-card group-hover:flex [&_button]:size-6">
          {REACTIONS.map((r) => (
            <IconButton key={r.kind} label={r.label} onClick={() => act(toggleReaction(m.id, r.kind))}>
              {r.icon}
            </IconButton>
          ))}
          {onReply && (
            <IconButton label="Reply in thread" onClick={onReply}>
              <MessageSquare />
            </IconButton>
          )}
          {canPin && !m.parentId && (
            <IconButton label={m.pinned ? "Unpin" : "Pin"} onClick={() => act(togglePin(m.id))}>
              {m.pinned ? <PinOff /> : <Pin />}
            </IconButton>
          )}
          {mine && m.body && (
            <IconButton label="Edit" onClick={() => setEditing(true)}>
              <Pencil />
            </IconButton>
          )}
          {(mine || canPin) && (
            <IconButton label="Delete" onClick={() => confirm(replies?.length ? "Delete this message and its replies?" : "Delete this message?") && act(deleteMessage(m.id))}>
              <Trash2 />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}

/** Message text with clickable links, highlighted @mentions and simple bullet lines. */
function MessageText({ text }: { text: string }) {
  const { dir, me } = useApp();
  const names = React.useMemo(() => dir.people.map((p) => p.name).sort((a, b) => b.length - a.length), [dir.people]);
  const pattern = React.useMemo(() => new RegExp(`(https?://[^\\s)]+|${names.map((n) => "@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || "@__none__"})`, "gi"), [names]);
  return (
    <>
      {text.split(pattern).map((part, i) => {
        if (/^https?:\/\//.test(part))
          return (
            <a key={i} href={part} target="_blank" rel="noreferrer" className="text-info underline decoration-info/30 underline-offset-2 hover:decoration-info">
              {part.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}
            </a>
          );
        if (part.startsWith("@") && names.some((n) => "@" + n.toLowerCase() === part.toLowerCase())) {
          const isMe = part.toLowerCase() === "@" + me.name.toLowerCase();
          return (
            <span key={i} className={cn("rounded px-0.5 font-medium", isMe ? "bg-accent-soft text-accent" : "bg-info/10 text-info")}>
              {part}
            </span>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}

/* ───────── Composer ───────── */

function Composer({ taskId, parentId, onSent }: { taskId: string; parentId: string | null; onSent: () => void }) {
  const { activePeople, me } = useApp();
  const toast = useToast();
  const [body, setBody] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [sending, setSending] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const [mention, setMention] = React.useState<{ q: string; start: number; hi: number } | null>(null);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => ref.current?.focus(), []);

  const matches = mention ? activePeople.filter((p) => p.id !== me.id && p.name.toLowerCase().includes(mention.q.toLowerCase())).slice(0, 6) : [];

  const detectMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = before.match(/(^|\s)@([^\s@]*(?: [^\s@]*)?)$/);
    if (m && m[2].length <= 30) setMention({ q: m[2], start: caret - m[2].length - 1, hi: 0 });
    else setMention(null);
  };

  const pick = (name: string) => {
    if (!mention || !ref.current) return;
    const caret = ref.current.selectionStart;
    const next = body.slice(0, mention.start) + "@" + name + " " + body.slice(caret);
    setBody(next);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + name.length + 2;
      ref.current?.setSelectionRange(pos, pos);
      ref.current?.focus();
    });
  };

  const addFiles = (list: FileList | File[]) => {
    const arr = [...list].filter((f) => f.size > 0);
    const big = arr.find((f) => f.size > 5 * 1024 * 1024);
    if (big) return toast(`${big.name} is larger than 5 MB.`, "error");
    setFiles((f) => [...f, ...arr].slice(0, 6));
  };

  const send = async () => {
    if (sending || (!body.trim() && !files.length)) return;
    setSending(true);
    const fd = new FormData();
    fd.set("taskId", taskId);
    if (parentId) fd.set("parentId", parentId);
    fd.set("body", body);
    files.forEach((f) => fd.append("files", f));
    const r = await sendMessage(fd);
    setSending(false);
    if (!r.ok) return toast(r.error ?? "Couldn't send", "error");
    setBody("");
    setFiles([]);
    onSent();
    ref.current?.focus();
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDrag(false);
        addFiles(e.dataTransfer.files);
      }}
      className="relative shrink-0 border-t border-line p-3"
    >
      {mention && matches.length > 0 && (
        <div className="anim-pop absolute bottom-full left-3 z-20 mb-1 w-64 rounded-lg border border-line bg-surface p-1 shadow-pop">
          {matches.map((p, i) => (
            <button
              key={p.id}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p.name);
              }}
              className={cn("flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px]", i === mention.hi && "bg-surface-2")}
            >
              <Avatar id={p.id} name={p.name} size={18} />
              <span className="flex-1 truncate">{p.name}</span>
              {p.title && <span className="truncate text-[11px] text-subtle">{p.title}</span>}
            </button>
          ))}
        </div>
      )}
      <div className={cn("rounded-lg border bg-surface transition-colors focus-within:border-line-strong", drag ? "border-accent border-dashed" : "border-line")}>
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-2.5 pt-2.5">
            {files.map((f, i) => (
              <span key={i} className="flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface-2 pl-2 pr-1 text-xs">
                <Paperclip className="size-3 text-muted" />
                <span className="max-w-[160px] truncate">{f.name}</span>
                <button aria-label="Remove attachment" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded p-0.5 text-subtle hover:text-fg">
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          ref={ref}
          value={body}
          rows={Math.min(6, Math.max(1, body.split("\n").length))}
          onChange={(e) => {
            setBody(e.target.value);
            detectMention(e.target.value, e.target.selectionStart);
          }}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              addFiles(e.clipboardData.files);
            }
          }}
          onKeyDown={(e) => {
            if (mention && matches.length) {
              if (e.key === "ArrowDown") return (e.preventDefault(), setMention({ ...mention, hi: (mention.hi + 1) % matches.length }));
              if (e.key === "ArrowUp") return (e.preventDefault(), setMention({ ...mention, hi: (mention.hi - 1 + matches.length) % matches.length }));
              if (e.key === "Enter" || e.key === "Tab") return (e.preventDefault(), pick(matches[mention.hi].name));
              if (e.key === "Escape") return (e.stopPropagation(), setMention(null));
            }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={parentId ? "Reply in thread…" : "Message the task. @ to mention, drop files to attach"}
          className="block w-full resize-none bg-transparent px-3 py-2.5 text-[13.5px] outline-none placeholder:text-subtle"
        />
        <div className="flex items-center gap-1 px-2 pb-2">
          <IconButton label="Attach files" onClick={() => fileRef.current?.click()}>
            <Paperclip />
          </IconButton>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="ml-1 hidden text-[11px] text-subtle sm:inline">Enter to send · Shift+Enter for a new line</span>
          <Button size="sm" variant="primary" className="ml-auto" disabled={sending || (!body.trim() && !files.length)} onClick={send}>
            <SendHorizontal />
            {parentId ? "Reply" : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
}
