"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema as s } from "@/db";
import type { DB } from "@/db";
import { actor, deny } from "@/lib/auth";
import { notify } from "@/lib/log";
import { safe } from "@/lib/safe";

const done = () => revalidatePath("/", "layout");

const Input = z.object({
  kind: z.enum(["event", "session"]),
  itemId: z.string().uuid(),
  purpose: z.enum(["attend", "cover", "teach"]),
  status: z.enum(["yes", "no", "maybe"]),
  note: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
});

/** People who lead a division (heads/subheads of its units). */
async function leadsOf(db: DB, division: "shared" | "tis") {
  const rows = await db
    .select({ userId: s.memberships.userId, role: s.memberships.role, division: s.subteams.division })
    .from(s.memberships)
    .innerJoin(s.subteams, eq(s.subteams.id, s.memberships.subteamId));
  return rows.filter((r) => r.division === division && (r.role === "head" || r.role === "cohead")).map((r) => r.userId);
}

async function describe(db: DB, kind: "event" | "session", itemId: string) {
  if (kind === "event") {
    const [e] = await db.select().from(s.events).where(eq(s.events.id, itemId));
    if (!e) deny("Event not found");
    return { title: e.title, date: e.startsAt.toISOString().slice(0, 10), href: "/calendar", createdBy: e.createdBy, schoolId: e.schoolId, start: e.startsAt };
  }
  const [x] = await db
    .select({ ses: s.tisSessions, school: s.schools.name, lesson: s.lessons.title })
    .from(s.tisSessions)
    .innerJoin(s.schools, eq(s.schools.id, s.tisSessions.schoolId))
    .leftJoin(s.lessons, eq(s.lessons.id, s.tisSessions.lessonId))
    .where(eq(s.tisSessions.id, itemId));
  if (!x) deny("Session not found");
  return { title: `TIS at ${x.school}${x.lesson ? `: ${x.lesson}` : ""}`, date: x.ses.date, href: `/tis/schedule?s=${itemId}`, createdBy: x.ses.createdBy, schoolId: x.ses.schoolId, start: new Date(`${x.ses.date}T${x.ses.startTime ?? "00:00"}:00`) };
}

/** Say whether you can attend / cover / teach. Saying you can't cover or teach something you're assigned to tells the people who need to find someone else. */
export async function setAvailability(input: z.input<typeof Input>) {
  return safe(async () => {
    const me = await actor();
    const v = Input.parse(input);
    if (v.purpose === "teach" && v.kind !== "session") deny("Teaching applies to TIS sessions.");
    const db = await getDb();
    const item = await describe(db, v.kind, v.itemId);
    if (item.start.getTime() < Date.now() - 12 * 3600e3) deny("This has already happened.");

    const staff = v.kind === "session" ? await db.select().from(s.sessionStaff).where(and(eq(s.sessionStaff.sessionId, v.itemId), eq(s.sessionStaff.userId, me.id))) : [];
    const covering =
      v.kind === "event" ? await db.select().from(s.eventStaff).where(and(eq(s.eventStaff.eventId, v.itemId), eq(s.eventStaff.userId, me.id))) : staff.filter((x) => x.role === "media");
    if (v.purpose === "teach" && !staff.some((x) => x.role !== "media")) deny("You're not teaching this session.");

    const [before] = await db
      .select()
      .from(s.availability)
      .where(and(eq(s.availability.kind, v.kind), eq(s.availability.itemId, v.itemId), eq(s.availability.userId, me.id), eq(s.availability.purpose, v.purpose)));
    await db
      .insert(s.availability)
      .values({ ...v, userId: me.id })
      .onConflictDoUpdate({
        target: [s.availability.kind, s.availability.itemId, s.availability.userId, s.availability.purpose],
        set: { status: v.status, note: v.note, updatedAt: new Date() },
      });
    const changed = before?.status !== v.status;
    const why = v.note ? `: “${v.note}”` : "";

    if (v.purpose === "teach" && v.status === "no" && changed) {
      const leads = (await db.select().from(s.schoolStaff).where(and(eq(s.schoolStaff.schoolId, item.schoolId!), eq(s.schoolStaff.role, "lead")))).map((r) => r.userId);
      await notify(db, me.id, [...leads, ...(await leadsOf(db, "tis"))], { title: `${me.name} can't teach ${item.date}`, body: `${item.title}${why}. Find a replacement.`, href: item.href });
    }
    if (v.purpose === "cover") {
      if (v.status === "no" && covering.length) {
        // dropping an assignment: free the slot and tell the media leads
        if (v.kind === "event") await db.delete(s.eventStaff).where(and(eq(s.eventStaff.eventId, v.itemId), eq(s.eventStaff.userId, me.id)));
        else await db.delete(s.sessionStaff).where(and(eq(s.sessionStaff.sessionId, v.itemId), eq(s.sessionStaff.userId, me.id), eq(s.sessionStaff.role, "media")));
        if (v.kind === "event") await db.update(s.events).set({ needsCoverage: true }).where(eq(s.events.id, v.itemId));
        else await db.update(s.tisSessions).set({ needsCoverage: true }).where(eq(s.tisSessions.id, v.itemId));
        await notify(db, me.id, await leadsOf(db, "shared"), { title: `${me.name} can't cover ${item.title} anymore`, body: `${item.date}${why}`, href: "/coverage" });
      } else if (v.status === "yes" && changed && !covering.length) {
        await notify(db, me.id, await leadsOf(db, "shared"), { title: `${me.name} can cover ${item.title}`, body: `${item.date}${why}`, href: "/coverage" });
      }
    }
    if (v.purpose === "attend" && v.status === "no" && changed && item.createdBy) {
      await db.insert(s.notifications).values({ userId: item.createdBy, actorId: me.id, title: `${me.name} can't attend ${item.title}`, body: v.note ?? undefined, href: item.href });
    }
    done();
  });
}

export async function clearAvailability(kind: "event" | "session", itemId: string, purpose: "attend" | "cover" | "teach") {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    await db
      .delete(s.availability)
      .where(and(eq(s.availability.kind, kind), eq(s.availability.itemId, itemId), eq(s.availability.userId, me.id), eq(s.availability.purpose, purpose)));
    done();
  });
}

/** Mark any upcoming event or session as needing (or no longer needing) media coverage. */
export async function setNeedsCoverage(kind: "event" | "session", itemId: string, needs: boolean) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const { managesDivision } = await import("@/lib/perm");
    if (!managesDivision(me, "shared") && !managesDivision(me, "tis") && !me.memberships.some((m) => m.role === "head" || m.role === "cohead")) deny("Only leads can request coverage.");
    if (kind === "event") await db.update(s.events).set({ needsCoverage: needs }).where(eq(s.events.id, itemId));
    else await db.update(s.tisSessions).set({ needsCoverage: needs }).where(eq(s.tisSessions.id, itemId));
    if (needs) {
      const item = await describe(db, kind, itemId);
      await notify(db, me.id, await leadsOf(db, "shared"), { title: `Coverage needed: ${item.title}`, body: item.date, href: "/coverage" });
    }
    done();
  });
}

export async function getAvailabilityFor(kind: "event" | "session", itemIds: string[]) {
  return safe(async () => {
    await actor();
    if (!itemIds.length) return [];
    const db = await getDb();
    const rows = await db.select().from(s.availability).where(and(eq(s.availability.kind, kind), inArray(s.availability.itemId, itemIds)));
    return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
  });
}
