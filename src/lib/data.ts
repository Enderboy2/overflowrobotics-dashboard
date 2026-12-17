import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { getMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import type { TaskPriority, TaskStatus } from "@/db/schema";

export type Person = { id: string; name: string; email: string; title: string | null; active: boolean; isAdmin: boolean; exec: "ceo" | "cfo" | "operations" | null; hourlyRate: number | null };
export type Team = { id: string; slug: string; code: string; name: string; color: string; description: string | null; division: "rov" | "tis" | "industry" | "shared"; sort: number };
export type Membership = { userId: string; subteamId: string; role: "head" | "cohead" | "member" | "pr"; title: string | null };
export type ProjectLite = { id: string; name: string; status: string; subteamId: string | null; targetDate: string | null; division: string; clientId: string | null };

export type Directory = {
  people: Person[];
  teams: Team[];
  memberships: Membership[];
  projects: ProjectLite[];
};

/** Lookup data shared by most pages. */
export const getDirectory = cache(async (): Promise<Directory> => {
  const db = await getDb();
  const [people, teams, memberships, projects] = await Promise.all([
    db
      .select({ id: s.users.id, name: s.users.name, email: s.users.email, title: s.users.title, active: s.users.active, isAdmin: s.users.isAdmin, exec: s.users.exec, hourlyRate: s.users.hourlyRate })
      .from(s.users)
      .orderBy(asc(s.users.name)),
    db.select().from(s.subteams).orderBy(asc(s.subteams.sort)),
    db.select().from(s.memberships),
    db
      .select({ id: s.projects.id, name: s.projects.name, status: s.projects.status, subteamId: s.projects.subteamId, targetDate: s.projects.targetDate, division: s.projects.division, clientId: s.projects.clientId })
      .from(s.projects)
      .orderBy(asc(s.projects.name)),
  ]);
  return { people, teams, memberships, projects };
});

export type TaskRow = {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  subteamId: string;
  projectId: string | null;
  parentId: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimateHours: number | null;
  labels: string[];
  sortOrder: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  assigneeIds: string[];
  subtasks: number;
  subtasksDone: number;
  minutes: number;
  openBlockers: number;
  messages: number;
  unread: number; // chat messages from others since I last read (only for tasks I'm involved in)
};

export const getTaskRows = cache(async (): Promise<TaskRow[]> => {
  const db = await getDb();
  const me = await getMe();
  const [tasks, assignees, time, deps, totals, unreadRows, reads] = await Promise.all([
    db.select().from(s.tasks).orderBy(asc(s.tasks.sortOrder), desc(s.tasks.createdAt)),
    db.select().from(s.taskAssignees),
    db
      .select({ taskId: s.timeEntries.taskId, minutes: sql<number>`sum(${s.timeEntries.minutes})::int` })
      .from(s.timeEntries)
      .groupBy(s.timeEntries.taskId),
    db.select().from(s.taskDependencies),
    db.select({ taskId: s.comments.taskId, n: sql<number>`count(*)::int` }).from(s.comments).groupBy(s.comments.taskId),
    me
      ? db
          .select({ taskId: s.comments.taskId, n: sql<number>`count(*)::int` })
          .from(s.comments)
          .leftJoin(s.taskReads, and(eq(s.taskReads.taskId, s.comments.taskId), eq(s.taskReads.userId, me.id)))
          .where(and(sql`${s.comments.userId} is distinct from ${me.id}`, or(isNull(s.taskReads.lastReadAt), gt(s.comments.createdAt, s.taskReads.lastReadAt))))
          .groupBy(s.comments.taskId)
      : Promise.resolve([]),
    me ? db.select({ taskId: s.taskReads.taskId, muted: s.taskReads.muted }).from(s.taskReads).where(eq(s.taskReads.userId, me.id)) : Promise.resolve([]),
  ]);
  const totalBy = new Map(totals.map((r) => [r.taskId, r.n]));
  const unreadBy = new Map(unreadRows.map((r) => [r.taskId, r.n]));
  const readBy = new Map(reads.map((r) => [r.taskId, r.muted]));
  const byTask = new Map<string, string[]>();
  for (const a of assignees) byTask.set(a.taskId, [...(byTask.get(a.taskId) ?? []), a.userId]);
  const mins = new Map(time.map((t) => [t.taskId, t.minutes]));
  const status = new Map(tasks.map((t) => [t.id, t.status]));
  const subs = new Map<string, [number, number]>();
  for (const t of tasks)
    if (t.parentId) {
      const c = subs.get(t.parentId) ?? [0, 0];
      c[0]++;
      if (t.status === "done") c[1]++;
      subs.set(t.parentId, c);
    }
  const blockers = new Map<string, number>();
  for (const d of deps) {
    const st = status.get(d.blockedById);
    if (st && st !== "done" && st !== "cancelled") blockers.set(d.taskId, (blockers.get(d.taskId) ?? 0) + 1);
  }
  return tasks.map((t) => ({
    id: t.id,
    number: t.number,
    title: t.title,
    status: t.status,
    priority: t.priority as TaskPriority,
    subteamId: t.subteamId,
    projectId: t.projectId,
    parentId: t.parentId,
    startDate: t.startDate,
    dueDate: t.dueDate,
    estimateHours: t.estimateHours,
    labels: t.labels,
    sortOrder: t.sortOrder,
    createdBy: t.createdBy,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    completedAt: t.completedAt?.toISOString() ?? null,
    assigneeIds: byTask.get(t.id) ?? [],
    subtasks: subs.get(t.id)?.[0] ?? 0,
    subtasksDone: subs.get(t.id)?.[1] ?? 0,
    minutes: mins.get(t.id) ?? 0,
    openBlockers: blockers.get(t.id) ?? 0,
    messages: totalBy.get(t.id) ?? 0,
    unread:
      me && readBy.get(t.id) !== true && (readBy.has(t.id) || t.createdBy === me.id || (byTask.get(t.id) ?? []).includes(me.id)) ? (unreadBy.get(t.id) ?? 0) : 0,
  }));
});

export async function getRunningTimer(userId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ taskId: s.timers.taskId, startedAt: s.timers.startedAt, number: s.tasks.number, title: s.tasks.title, subteamId: s.tasks.subteamId })
    .from(s.timers)
    .innerJoin(s.tasks, eq(s.tasks.id, s.timers.taskId))
    .where(eq(s.timers.userId, userId));
  return row ? { ...row, startedAt: row.startedAt.toISOString() } : null;
}

export async function getSavedViews(userId: string) {
  const db = await getDb();
  const rows = await db.select().from(s.savedViews).orderBy(asc(s.savedViews.name));
  return rows.filter((v) => v.userId === userId || v.shared).map((v) => ({ id: v.id, name: v.name, config: v.config, shared: v.shared, mine: v.userId === userId }));
}

export async function minutesByUser(userIds: string[], sinceISO: string) {
  if (!userIds.length) return new Map<string, number>();
  const db = await getDb();
  const rows = await db
    .select({ userId: s.timeEntries.userId, minutes: sql<number>`sum(${s.timeEntries.minutes})::int` })
    .from(s.timeEntries)
    .where(sql`${s.timeEntries.date} >= ${sinceISO} and ${inArray(s.timeEntries.userId, userIds)}`)
    .groupBy(s.timeEntries.userId);
  return new Map(rows.map((r) => [r.userId, r.minutes]));
}
