"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema as s } from "@/db";
import type { DB } from "@/db";
import type { ReactionKind } from "@/db/schema";
import { actor, deny } from "@/lib/auth";
import { canEditTask, isExec, type Me } from "@/lib/perm";
import { notify } from "@/lib/log";
import { safe } from "@/lib/safe";

const MAX_TOTAL = 5.5 * 1024 * 1024;

async function loadTask(db: DB, taskId: string) {
  const [t] = await db
    .select({ id: s.tasks.id, number: s.tasks.number, title: s.tasks.title, subteamId: s.tasks.subteamId, createdBy: s.tasks.createdBy, code: s.subteams.code })
    .from(s.tasks)
    .innerJoin(s.subteams, eq(s.subteams.id, s.tasks.subteamId))
    .where(eq(s.tasks.id, taskId));
  if (!t) deny("Task not found");
  return t;
}

async function markRead(db: DB, taskId: string, userId: string) {
  await db
    .insert(s.taskReads)
    .values({ taskId, userId, lastReadAt: new Date() })
    .onConflictDoUpdate({ target: [s.taskReads.taskId, s.taskReads.userId], set: { lastReadAt: new Date() } });
}

export type ChatMessage = {
  id: string;
  userId: string | null;
  parentId: string | null;
  body: string;
  pinned: boolean;
  editedAt: string | null;
  createdAt: string;
  reactions: { kind: ReactionKind; userIds: string[] }[];
  files: { id: string; name: string; mime: string; size: number }[];
};

/** Loads a task's chat and marks it read. `lastReadAt` is the previous read time, for the "new" divider. */
export async function getChat(taskId: string, opts: { markRead?: boolean } = {}) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    await loadTask(db, taskId);
    const [rows, reactions, files, [read]] = await Promise.all([
      db.select().from(s.comments).where(eq(s.comments.taskId, taskId)).orderBy(asc(s.comments.createdAt)),
      db
        .select({ commentId: s.commentReactions.commentId, userId: s.commentReactions.userId, kind: s.commentReactions.kind })
        .from(s.commentReactions)
        .innerJoin(s.comments, eq(s.comments.id, s.commentReactions.commentId))
        .where(eq(s.comments.taskId, taskId)),
      db
        .select({ id: s.files.id, name: s.files.name, mime: s.files.mime, size: s.files.size, commentId: s.files.commentId })
        .from(s.files)
        .where(and(eq(s.files.taskId, taskId), sql`${s.files.commentId} is not null`)),
      db.select().from(s.taskReads).where(and(eq(s.taskReads.taskId, taskId), eq(s.taskReads.userId, me.id))),
    ]);
    if (opts.markRead !== false) await markRead(db, taskId, me.id);
    const messages: ChatMessage[] = rows.map((c) => {
      const mine = reactions.filter((r) => r.commentId === c.id);
      const kinds = [...new Set(mine.map((r) => r.kind))];
      return {
        id: c.id,
        userId: c.userId,
        parentId: c.parentId,
        body: c.body,
        pinned: c.pinned,
        editedAt: c.editedAt?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
        reactions: kinds.map((kind) => ({ kind, userIds: mine.filter((r) => r.kind === kind).map((r) => r.userId) })),
        files: files.filter((f) => f.commentId === c.id).map((f) => ({ id: f.id, name: f.name, mime: f.mime, size: f.size })),
      };
    });
    return { messages, lastReadAt: read?.lastReadAt.toISOString() ?? null, muted: read?.muted ?? false };
  });
}

/** People to notify about a new message: assignees, creator, earlier participants and mentions — minus muted. */
async function audience(db: DB, me: Me, task: { id: string; createdBy: string | null }, body: string, parentAuthor: string | null) {
  const [assignees, posters, people, muted] = await Promise.all([
    db.select({ id: s.taskAssignees.userId }).from(s.taskAssignees).where(eq(s.taskAssignees.taskId, task.id)),
    db.selectDistinct({ id: s.comments.userId }).from(s.comments).where(eq(s.comments.taskId, task.id)),
    db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(eq(s.users.active, true)),
    db.select({ id: s.taskReads.userId }).from(s.taskReads).where(and(eq(s.taskReads.taskId, task.id), eq(s.taskReads.muted, true))),
  ]);
  const lower = body.toLowerCase();
  // longest names first so "@Omar Hassan" wins over "@Omar"
  const mentioned = [...people].sort((a, b) => b.name.length - a.name.length).filter((p) => lower.includes("@" + p.name.toLowerCase()));
  const mutedIds = new Set(muted.map((m) => m.id));
  const everyone = [...assignees.map((a) => a.id), task.createdBy, ...posters.map((p) => p.id), parentAuthor].filter((id): id is string => !!id && !mutedIds.has(id));
  return { everyone, mentioned: mentioned.map((m) => m.id) };
}

export async function sendMessage(form: FormData) {
  return safe(async () => {
    const me = await actor();
    const taskId = z.string().uuid().parse(form.get("taskId"));
    const parentId = z.string().uuid().nullable().parse(form.get("parentId") || null);
    const body = z.string().trim().max(10000).parse(form.get("body") ?? "");
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (!body && !files.length) deny("Write a message or attach a file.");
    if (files.reduce((a, f) => a + f.size, 0) > MAX_TOTAL) deny("Attachments are too large. Send files under 5 MB, one at a time if needed.");
    const db = await getDb();
    const task = await loadTask(db, taskId);
    let parentAuthor: string | null = null;
    if (parentId) {
      const [p] = await db.select().from(s.comments).where(eq(s.comments.id, parentId));
      if (!p || p.taskId !== taskId) deny("Thread not found");
      if (p.parentId) deny("Replies can't have replies.");
      parentAuthor = p.userId;
    }
    const [c] = await db.insert(s.comments).values({ taskId, userId: me.id, parentId, body: body || "" }).returning();
    for (const f of files)
      await db.insert(s.files).values({ name: f.name, mime: f.type || "application/octet-stream", size: f.size, data: Buffer.from(await f.arrayBuffer()), taskId, commentId: c.id, uploadedBy: me.id });
    await markRead(db, taskId, me.id);
    const key = `${task.code}-${task.number}`;
    const { everyone, mentioned } = await audience(db, me, task, body, parentAuthor);
    const preview = (body || files.map((f) => f.name).join(", ")).slice(0, 140);
    const href = `/tasks?task=${task.number}&chat=1${parentId ? `&thread=${parentId}` : ""}`;
    await notify(db, me.id, mentioned, { title: `${me.name} mentioned you in ${key}`, body: preview, href });
    await notify(
      db,
      me.id,
      everyone.filter((id) => !mentioned.includes(id)),
      { title: parentId ? `${me.name} replied in ${key}: ${task.title}` : `${me.name} in ${key}: ${task.title}`, body: preview, href },
    );
    revalidatePath("/", "layout");
    return c.id;
  });
}

async function own(db: DB, me: Me, id: string) {
  const [c] = await db.select().from(s.comments).where(eq(s.comments.id, id));
  if (!c) deny("Message not found");
  return c;
}

export async function editMessage(id: string, body: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const c = await own(db, me, id);
    if (c.userId !== me.id) deny("You can only edit your own messages.");
    const text = z.string().trim().min(1).max(10000).parse(body);
    await db.update(s.comments).set({ body: text, editedAt: new Date() }).where(eq(s.comments.id, id));
  });
}

export async function deleteMessage(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const c = await own(db, me, id);
    if (c.userId !== me.id && !isExec(me)) {
      const [t] = await db.select().from(s.tasks).where(eq(s.tasks.id, c.taskId));
      if (!t || !canEditTask(me, t)) deny("You can only delete your own messages.");
    }
    await db.delete(s.comments).where(eq(s.comments.id, id));
    revalidatePath("/", "layout");
  });
}

export async function togglePin(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const c = await own(db, me, id);
    const [t] = await db.select().from(s.tasks).where(eq(s.tasks.id, c.taskId));
    const assigned = (await db.select().from(s.taskAssignees).where(and(eq(s.taskAssignees.taskId, c.taskId), eq(s.taskAssignees.userId, me.id)))).length > 0;
    if (!t || !(canEditTask(me, t) || assigned)) deny("Only the task's leads and assignees can pin messages.");
    await db.update(s.comments).set({ pinned: !c.pinned }).where(eq(s.comments.id, id));
  });
}

export async function toggleReaction(id: string, kind: ReactionKind) {
  return safe(async () => {
    const me = await actor();
    const k = z.enum(["like", "done", "seen", "question"]).parse(kind);
    const db = await getDb();
    await own(db, me, id);
    const where = and(eq(s.commentReactions.commentId, id), eq(s.commentReactions.userId, me.id), eq(s.commentReactions.kind, k));
    const [existing] = await db.select().from(s.commentReactions).where(where);
    if (existing) await db.delete(s.commentReactions).where(where);
    else await db.insert(s.commentReactions).values({ commentId: id, userId: me.id, kind: k });
  });
}

export async function setChatMuted(taskId: string, muted: boolean) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    await db
      .insert(s.taskReads)
      .values({ taskId, userId: me.id, muted })
      .onConflictDoUpdate({ target: [s.taskReads.taskId, s.taskReads.userId], set: { muted } });
  });
}
