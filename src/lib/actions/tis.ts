"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, or } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { addDays, format, parseISO } from "date-fns";
import { getDb, schema as s } from "@/db";
import type { DB } from "@/db";
import type { StaffRole } from "@/db/schema";
import { actor, deny } from "@/lib/auth";
import { isFinance, isPR, managesDivision, type Me } from "@/lib/perm";
import { log, notify } from "@/lib/log";
import { safe } from "@/lib/safe";

const done = () => revalidatePath("/", "layout");
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const TIME = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);
const optStr = z
  .string()
  .trim()
  .max(4000)
  .nullish()
  .transform((v) => v || null);
const optId = z
  .string()
  .uuid()
  .nullish()
  .or(z.literal(""))
  .transform((v) => v || null);

const tisManager = (me: Me) => managesDivision(me, "tis");

async function isSchoolLead(db: DB, me: Me, schoolId: string) {
  if (tisManager(me)) return true;
  const [row] = await db
    .select()
    .from(s.schoolStaff)
    .where(and(eq(s.schoolStaff.schoolId, schoolId), eq(s.schoolStaff.userId, me.id), eq(s.schoolStaff.role, "lead")));
  return !!row;
}

async function payNotifyTargets(db: DB) {
  const rows = await db.select({ id: s.users.id, exec: s.users.exec, fin: s.users.financeAccess }).from(s.users).where(eq(s.users.active, true));
  return rows.filter((u) => u.exec === "cfo" || u.fin).map((u) => u.id);
}

/* ───────── Schools ───────── */

const SchoolInput = z.object({
  name: z.string().trim().min(1).max(160),
  area: optStr,
  address: optStr,
  contactName: optStr,
  contactRole: optStr,
  contactPhone: optStr,
  contactEmail: optStr,
  status: z.enum(["prospect", "active", "paused", "ended"]),
  billingType: z.enum(["per_session", "per_student_session", "per_term", "fixed", "custom"]),
  billingRate: z.number().min(0).nullish().transform((v) => v ?? null),
  billingNotes: optStr,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  notes: optStr,
});

export async function saveSchool(id: string | null, input: z.input<typeof SchoolInput>) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny("Only TIS heads and subheads can edit schools.");
    const v = SchoolInput.parse(input);
    const db = await getDb();
    if (id) await db.update(s.schools).set(v).where(eq(s.schools.id, id));
    else id = (await db.insert(s.schools).values(v).returning())[0].id;
    await log(db, me.id, "school", id, "saved", { name: v.name });
    done();
    return id;
  });
}

export async function deleteSchool(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny();
    const db = await getDb();
    await db.delete(s.schools).where(eq(s.schools.id, id));
    await log(db, me.id, "school", id, "deleted");
    done();
  });
}

export async function setSchoolStaff(schoolId: string, rows: { userId: string; role: "lead" | "assistant"; rate: number | null }[]) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny("Only TIS heads and subheads can change school staff.");
    const v = z.array(z.object({ userId: z.string().uuid(), role: z.enum(["lead", "assistant"]), rate: z.number().min(0).nullable() })).parse(rows);
    const db = await getDb();
    const before = (await db.select().from(s.schoolStaff).where(eq(s.schoolStaff.schoolId, schoolId))).map((r) => r.userId);
    await db.delete(s.schoolStaff).where(eq(s.schoolStaff.schoolId, schoolId));
    if (v.length) await db.insert(s.schoolStaff).values(v.map((r) => ({ ...r, schoolId })));
    const [school] = await db.select().from(s.schools).where(eq(s.schools.id, schoolId));
    await notify(
      db,
      me.id,
      v.filter((r) => !before.includes(r.userId)).map((r) => r.userId),
      { title: `You were added to ${school?.name} as an instructor`, href: `/tis/schools/${schoolId}` },
    );
    done();
  });
}

/* ───────── Partnerships (PR) ───────── */

const STAGE = z.enum(["lead", "contacted", "meeting", "proposal", "negotiating", "won", "lost"]);
const PartnerInput = z.object({
  name: z.string().trim().min(1).max(160),
  area: optStr,
  address: optStr,
  contactName: optStr,
  contactRole: optStr,
  contactPhone: optStr,
  contactEmail: optStr,
  stage: STAGE,
  ownerId: optId,
  nextFollowUp: DATE.nullish().or(z.literal("")).transform((v) => v || null),
  source: optStr,
  expectedStudents: z.number().int().min(0).max(10000).nullish().transform((v) => v ?? null),
  expectedValue: z.number().min(0).nullish().transform((v) => v ?? null),
  lostReason: optStr,
  notes: optStr,
});

/** PR adds and updates schools we want to work with. Billing stays with TIS leads and finance. */
export async function savePartner(id: string | null, input: z.input<typeof PartnerInput>) {
  return safe(async () => {
    const me = await actor();
    if (!isPR(me)) deny("Only TIS PR and TIS leads can manage school partnerships.");
    const v = PartnerInput.parse(input);
    const db = await getDb();
    if (id) {
      const [before] = await db.select().from(s.schools).where(eq(s.schools.id, id));
      if (!before) deny("School not found");
      await db
        .update(s.schools)
        .set({ ...v, ...(v.stage === "won" && before.status === "prospect" ? { status: "active" as const } : {}) })
        .where(eq(s.schools.id, id));
      if (before.stage !== v.stage) await stageChanged(db, me, id, v.name, before.stage, v.stage);
      if (v.ownerId && v.ownerId !== before.ownerId) await notify(db, me.id, [v.ownerId], { title: `You now own the relationship with ${v.name}`, href: `/tis/partners?s=${id}` });
    } else {
      const [row] = await db
        .insert(s.schools)
        .values({ ...v, status: v.stage === "won" ? "active" : "prospect", billingType: "custom" })
        .returning();
      id = row.id;
      await log(db, me.id, "school", id, "lead", { name: v.name, stage: v.stage });
      if (v.ownerId) await notify(db, me.id, [v.ownerId], { title: `New school lead for you: ${v.name}`, href: `/tis/partners?s=${id}` });
    }
    done();
    return id;
  });
}

async function stageChanged(db: DB, me: Me, schoolId: string, name: string, from: string | null, to: string) {
  await log(db, me.id, "school", schoolId, "stage", { name, from, to });
  await db.insert(s.schoolInteractions).values({ schoolId, kind: "note", summary: `Moved to ${to === "meeting" ? "meeting scheduled" : to}`, date: format(new Date(), "yyyy-MM-dd"), userId: me.id });
  if (to === "won") {
    const rows = await db
      .select({ userId: s.memberships.userId, role: s.memberships.role, division: s.subteams.division })
      .from(s.memberships)
      .innerJoin(s.subteams, eq(s.subteams.id, s.memberships.subteamId));
    const tisLeads = rows.filter((r) => r.division === "tis" && (r.role === "head" || r.role === "cohead")).map((r) => r.userId);
    await notify(db, me.id, tisLeads, { title: `New partner school: ${name}`, body: "Set up its payment plan, instructors and classes.", href: `/tis/schools/${schoolId}` });
  }
}

export async function setPartnerStage(id: string, stage: z.infer<typeof STAGE>) {
  return safe(async () => {
    const me = await actor();
    if (!isPR(me)) deny("Only TIS PR and TIS leads can move schools through the pipeline.");
    const v = STAGE.parse(stage);
    const db = await getDb();
    const [before] = await db.select().from(s.schools).where(eq(s.schools.id, id));
    if (!before) deny("School not found");
    if (before.stage === v) return;
    await db
      .update(s.schools)
      .set({ stage: v, ...(v === "won" && before.status === "prospect" ? { status: "active" as const } : {}) })
      .where(eq(s.schools.id, id));
    await stageChanged(db, me, id, before.name, before.stage, v);
    done();
  });
}

const InteractionInput = z.object({
  schoolId: z.string().uuid(),
  kind: z.enum(["call", "visit", "meeting", "email", "message", "note"]),
  summary: z.string().trim().min(1).max(4000),
  date: DATE,
  nextFollowUp: DATE.nullish().or(z.literal("")).transform((v) => v || null),
});

export async function logInteraction(input: z.input<typeof InteractionInput>) {
  return safe(async () => {
    const me = await actor();
    if (!isPR(me)) deny("Only TIS PR and TIS leads can log school contact.");
    const v = InteractionInput.parse(input);
    const db = await getDb();
    await db.insert(s.schoolInteractions).values({ schoolId: v.schoolId, kind: v.kind, summary: v.summary, date: v.date, userId: me.id });
    if (v.nextFollowUp !== undefined) await db.update(s.schools).set({ nextFollowUp: v.nextFollowUp }).where(eq(s.schools.id, v.schoolId));
    done();
  });
}

export async function deleteInteraction(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const [row] = await db.select().from(s.schoolInteractions).where(eq(s.schoolInteractions.id, id));
    if (!row) return;
    if (row.userId !== me.id && !managesDivision(me, "tis")) deny();
    await db.delete(s.schoolInteractions).where(eq(s.schoolInteractions.id, id));
    done();
  });
}

/* ───────── Curriculum ───────── */

const TrackInput = z.object({
  name: z.string().trim().min(1).max(120),
  level: optStr,
  ageRange: optStr,
  description: optStr,
  active: z.boolean(),
});

export async function saveTrack(id: string | null, input: z.input<typeof TrackInput>) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny("Only TIS heads and subheads can edit the curriculum.");
    const v = TrackInput.parse(input);
    const db = await getDb();
    if (id) await db.update(s.tracks).set(v).where(eq(s.tracks.id, id));
    else id = (await db.insert(s.tracks).values({ ...v, sort: (await db.select().from(s.tracks)).length + 1 }).returning())[0].id;
    done();
    return id;
  });
}

export async function deleteTrack(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny();
    const db = await getDb();
    await db.delete(s.tracks).where(eq(s.tracks.id, id));
    done();
  });
}

const LessonInput = z.object({
  trackId: z.string().uuid(),
  title: z.string().trim().min(1).max(160),
  objectives: optStr,
  durationMin: z.number().int().min(5).max(600),
  contentUrl: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .or(z.literal(""))
    .transform((v) => (v ? (/^https?:\/\//.test(v) ? v : `https://${v}`) : null)),
  materials: optStr,
});

export async function saveLesson(id: string | null, input: z.input<typeof LessonInput>) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny("Only TIS heads and subheads can edit the curriculum.");
    const v = LessonInput.parse(input);
    const db = await getDb();
    if (id) await db.update(s.lessons).set(v).where(eq(s.lessons.id, id));
    else {
      const n = (await db.select().from(s.lessons).where(eq(s.lessons.trackId, v.trackId))).length;
      await db.insert(s.lessons).values({ ...v, sort: n + 1 });
    }
    done();
  });
}

export async function moveLesson(id: string, dir: -1 | 1) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny();
    const db = await getDb();
    const [l] = await db.select().from(s.lessons).where(eq(s.lessons.id, id));
    if (!l) return;
    const all = (await db.select().from(s.lessons).where(eq(s.lessons.trackId, l.trackId))).sort((a, b) => a.sort - b.sort);
    const i = all.findIndex((x) => x.id === id);
    const j = i + dir;
    if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j], all[i]];
    for (const [k, x] of all.entries()) await db.update(s.lessons).set({ sort: k + 1 }).where(eq(s.lessons.id, x.id));
    done();
  });
}

export async function deleteLesson(id: string) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny();
    const db = await getDb();
    await db.delete(s.lessons).where(eq(s.lessons.id, id));
    done();
  });
}

/* ───────── Classes ───────── */

const ClassInput = z.object({
  schoolId: z.string().uuid(),
  trackId: optId,
  name: z.string().trim().min(1).max(120),
  studentCount: z.number().int().min(0).max(1000),
  term: optStr,
  active: z.boolean(),
  notes: optStr,
});

export async function saveClass(id: string | null, input: z.input<typeof ClassInput>) {
  return safe(async () => {
    const me = await actor();
    const v = ClassInput.parse(input);
    const db = await getDb();
    if (!(await isSchoolLead(db, me, v.schoolId))) deny("Only TIS leads and the school's lead instructor can edit classes.");
    if (id) await db.update(s.classes).set(v).where(eq(s.classes.id, id));
    else id = (await db.insert(s.classes).values(v).returning())[0].id;
    done();
    return id;
  });
}

export async function deleteClass(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const [c] = await db.select().from(s.classes).where(eq(s.classes.id, id));
    if (!c) return;
    if (!(await isSchoolLead(db, me, c.schoolId))) deny();
    await db.delete(s.classes).where(eq(s.classes.id, id));
    done();
  });
}

/* ───────── Sessions ───────── */

const StaffInput = z.array(z.object({ userId: z.string().uuid(), role: z.enum(["lead", "assistant", "media"]) }));

const ScheduleInput = z.object({
  schoolId: z.string().uuid(),
  classId: optId,
  firstDate: DATE,
  weeks: z.number().int().min(1).max(52),
  startTime: TIME,
  durationMin: z.number().int().min(5).max(600),
  followTrack: z.boolean(), // assign lessons in order from the class's track
  startLessonId: optId,
  lessonId: optId, // used when not following the track
  title: optStr,
  staff: StaffInput,
  needsCoverage: z.boolean(),
});

export async function scheduleSessions(input: z.input<typeof ScheduleInput>) {
  return safe(async () => {
    const me = await actor();
    const v = ScheduleInput.parse(input);
    const db = await getDb();
    if (!(await isSchoolLead(db, me, v.schoolId))) deny("Only TIS leads and the school's lead instructor can schedule sessions.");
    let lessonQueue: (typeof s.lessons.$inferSelect)[] = [];
    if (v.followTrack && v.classId) {
      const [cls] = await db.select().from(s.classes).where(eq(s.classes.id, v.classId));
      if (cls?.trackId) {
        lessonQueue = (await db.select().from(s.lessons).where(eq(s.lessons.trackId, cls.trackId))).sort((a, b) => a.sort - b.sort);
        const start = v.startLessonId ? lessonQueue.findIndex((l) => l.id === v.startLessonId) : 0;
        lessonQueue = lessonQueue.slice(Math.max(0, start));
      }
    }
    const created: string[] = [];
    for (let w = 0; w < v.weeks; w++) {
      const lesson = v.followTrack ? lessonQueue[w] : undefined;
      if (v.followTrack && lessonQueue.length && !lesson) break;
      const [ses] = await db
        .insert(s.tisSessions)
        .values({
          schoolId: v.schoolId,
          classId: v.classId,
          lessonId: lesson?.id ?? v.lessonId,
          title: v.title,
          date: format(addDays(parseISO(v.firstDate), w * 7), "yyyy-MM-dd"),
          startTime: v.startTime,
          durationMin: lesson?.durationMin ?? v.durationMin,
          needsCoverage: v.needsCoverage,
          createdBy: me.id,
        })
        .returning();
      created.push(ses.id);
      if (v.staff.length) await db.insert(s.sessionStaff).values(v.staff.map((x) => ({ ...x, sessionId: ses.id })));
    }
    const [school] = await db.select().from(s.schools).where(eq(s.schools.id, v.schoolId));
    await notify(db, me.id, v.staff.map((x) => x.userId), {
      title: `You're scheduled for ${created.length} session${created.length === 1 ? "" : "s"} at ${school?.name}`,
      body: `Starting ${v.firstDate}${v.startTime ? ` at ${v.startTime}` : ""}`,
      href: "/tis/schedule?mine=1",
    });
    await log(db, me.id, "school", v.schoolId, "scheduled", { count: created.length });
    done();
    return created.length;
  });
}

const SessionPatch = z.object({
  date: DATE.optional(),
  startTime: TIME.optional(),
  durationMin: z.number().int().min(5).max(600).optional(),
  lessonId: optId.optional(),
  classId: optId.optional(),
  title: optStr.optional(),
  status: z.enum(["scheduled", "postponed", "cancelled"]).optional(),
  needsCoverage: z.boolean().optional(),
  staff: StaffInput.optional(),
});

async function loadSession(db: DB, id: string) {
  const [ses] = await db.select().from(s.tisSessions).where(eq(s.tisSessions.id, id));
  if (!ses) deny("Session not found");
  return ses;
}

export async function updateSession(id: string, patch: z.input<typeof SessionPatch>) {
  return safe(async () => {
    const me = await actor();
    const v = SessionPatch.parse(patch);
    const db = await getDb();
    const ses = await loadSession(db, id);
    const media = managesDivision(me, "shared");
    const onlyStaff = Object.keys(v).every((k) => k === "staff" || k === "needsCoverage");
    if (!(await isSchoolLead(db, me, ses.schoolId)) && !(media && onlyStaff)) deny("Only TIS leads and the school's lead instructor can edit sessions.");
    if (ses.status === "delivered" && (v.status || v.staff || v.durationMin)) deny("This session was already delivered. Reopen it first.");
    const { staff, ...rest } = v;
    if (Object.keys(rest).length) await db.update(s.tisSessions).set(rest).where(eq(s.tisSessions.id, id));
    if (staff) {
      const before = await db.select().from(s.sessionStaff).where(eq(s.sessionStaff.sessionId, id));
      // media leads may only touch media coverage; school leads manage instructors
      const canInstructors = await isSchoolLead(db, me, ses.schoolId);
      const keep = canInstructors ? [] : before.filter((b) => b.role !== "media");
      const next = canInstructors ? staff : [...keep.map((k) => ({ userId: k.userId, role: k.role as StaffRole })), ...staff.filter((x) => x.role === "media")];
      await db.delete(s.sessionStaff).where(eq(s.sessionStaff.sessionId, id));
      if (next.length) await db.insert(s.sessionStaff).values(next.map((x) => ({ ...x, sessionId: id })));
      await notify(
        db,
        me.id,
        next.filter((x) => !before.some((b) => b.userId === x.userId)).map((x) => x.userId),
        { title: `You were added to a TIS session on ${ses.date}`, body: `${ses.date}${ses.startTime ? ` at ${ses.startTime}` : ""}`, href: `/tis/schedule?s=${id}` },
      );
    }
    if (v.status && v.status !== ses.status) {
      const staffIds = (await db.select().from(s.sessionStaff).where(eq(s.sessionStaff.sessionId, id))).map((r) => r.userId);
      await notify(db, me.id, staffIds, { title: `Session on ${ses.date} was ${v.status}`, href: `/tis/schedule?s=${id}` });
    }
    done();
  });
}

const DeliverInput = z.object({
  attendance: z.number().int().min(0).max(1000).nullable(),
  report: optStr,
  staff: z.array(z.object({ userId: z.string().uuid(), minutes: z.number().int().min(0).max(24 * 60) })),
});

/** Marks a session delivered: books instructor pay and the school's charge. */
export async function deliverSession(id: string, input: z.input<typeof DeliverInput>) {
  return safe(async () => {
    const me = await actor();
    const v = DeliverInput.parse(input);
    const db = await getDb();
    const ses = await loadSession(db, id);
    const staff = await db.select().from(s.sessionStaff).where(eq(s.sessionStaff.sessionId, id));
    const isLeadHere = staff.some((x) => x.userId === me.id && x.role === "lead");
    if (!isLeadHere && !(await isSchoolLead(db, me, ses.schoolId))) deny("Only the session's lead instructor or TIS leads can mark it delivered.");
    if (ses.status === "delivered") deny("Already delivered.");
    const [school] = await db.select().from(s.schools).where(eq(s.schools.id, ses.schoolId));
    const schoolRates = await db.select().from(s.schoolStaff).where(eq(s.schoolStaff.schoolId, ses.schoolId));
    const people = staff.length ? await db.select({ id: s.users.id, rate: s.users.hourlyRate }).from(s.users).where(inArray(s.users.id, staff.map((x) => x.userId))) : [];
    let payTotal = 0;
    for (const st of staff) {
      const minutes = v.staff.find((x) => x.userId === st.userId)?.minutes ?? ses.durationMin;
      if (st.role === "media") {
        await db.update(s.sessionStaff).set({ minutes }).where(and(eq(s.sessionStaff.sessionId, id), eq(s.sessionStaff.userId, st.userId)));
        continue;
      }
      const rate = schoolRates.find((r) => r.userId === st.userId)?.rate ?? people.find((p) => p.id === st.userId)?.rate ?? 0;
      const amount = Math.round(((rate * minutes) / 60) * 100) / 100;
      payTotal += amount;
      await db
        .update(s.sessionStaff)
        .set({ minutes, rate, amount, payStatus: amount > 0 ? "unpaid" : "none" })
        .where(and(eq(s.sessionStaff.sessionId, id), eq(s.sessionStaff.userId, st.userId)));
    }
    await db.update(s.tisSessions).set({ status: "delivered", attendance: v.attendance, report: v.report, deliveredAt: new Date(), deliveredBy: me.id }).where(eq(s.tisSessions.id, id));

    // School charge for per-session billing
    let charge = 0;
    if (school?.billingRate && (school.billingType === "per_session" || school.billingType === "per_student_session")) {
      let students = v.attendance;
      if (students === null && ses.classId) students = (await db.select().from(s.classes).where(eq(s.classes.id, ses.classId)))[0]?.studentCount ?? 0;
      charge = school.billingType === "per_session" ? school.billingRate : school.billingRate * (students ?? 0);
    }
    if (charge > 0) {
      const lesson = ses.lessonId ? (await db.select().from(s.lessons).where(eq(s.lessons.id, ses.lessonId)))[0] : null;
      await db.insert(s.receivables).values({
        division: "tis",
        title: `${school!.name} — ${lesson?.title ?? ses.title ?? "Session"} (${ses.date})`,
        amount: charge,
        dueDate: format(addDays(new Date(), 14), "yyyy-MM-dd"),
        schoolId: ses.schoolId,
        sessionId: id,
        createdBy: me.id,
      });
    }
    await log(db, me.id, "session", id, "delivered", { school: school?.name, pay: payTotal, charge });
    if (payTotal > 0)
      await notify(db, me.id, await payNotifyTargets(db), {
        title: `Instructor pay due: ${school?.name}, ${ses.date}`,
        body: `${staff.filter((x) => x.role !== "media").length} instructor(s), ${payTotal.toFixed(0)} total`,
        href: "/tis/payroll",
      });
    done();
  });
}

/** Undo delivery (only while nobody has been paid for it). */
export async function reopenSession(id: string) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const ses = await loadSession(db, id);
    if (!(await isSchoolLead(db, me, ses.schoolId))) deny();
    const staff = await db.select().from(s.sessionStaff).where(eq(s.sessionStaff.sessionId, id));
    if (staff.some((x) => x.payStatus === "paid")) deny("An instructor was already paid for this session.");
    const recv = await db.select().from(s.receivables).where(eq(s.receivables.sessionId, id));
    if (recv.some((r) => r.status === "received")) deny("The school already paid for this session.");
    await db.delete(s.receivables).where(eq(s.receivables.sessionId, id));
    await db.update(s.sessionStaff).set({ payStatus: "none", amount: null, rate: null }).where(eq(s.sessionStaff.sessionId, id));
    await db.update(s.tisSessions).set({ status: "scheduled", deliveredAt: null, deliveredBy: null }).where(eq(s.tisSessions.id, id));
    await log(db, me.id, "session", id, "reopened");
    done();
  });
}

export async function deleteSessions(ids: string[]) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    const rows = await db.select().from(s.tisSessions).where(inArray(s.tisSessions.id, ids));
    for (const r of rows) {
      if (r.status === "delivered") deny("Delivered sessions can't be deleted. Reopen them first.");
      if (!(await isSchoolLead(db, me, r.schoolId))) deny();
    }
    await db.delete(s.tisSessions).where(inArray(s.tisSessions.id, ids));
    done();
    return rows.length;
  });
}

/* ───────── Payroll ───────── */

export async function payInstructor(lines: { sessionId: string; userId: string }[], opts: { date: string; accountId: string | null; method: string | null }) {
  return safe(async () => {
    const me = await actor();
    if (!isFinance(me)) deny("Only the CFO, CEO, Operations or finance can record payouts.");
    const db = await getDb();
    const rows = await db
      .select({ st: s.sessionStaff, date: s.tisSessions.date, schoolId: s.tisSessions.schoolId })
      .from(s.sessionStaff)
      .innerJoin(s.tisSessions, eq(s.tisSessions.id, s.sessionStaff.sessionId))
      .where(or(...lines.map((l) => and(eq(s.sessionStaff.sessionId, l.sessionId), eq(s.sessionStaff.userId, l.userId)))));
    const unpaid = rows.filter((r) => r.st.payStatus === "unpaid");
    if (!unpaid.length) deny("Nothing unpaid in the selection.");
    const byPerson = new Map<string, typeof unpaid>();
    for (const r of unpaid) byPerson.set(r.st.userId, [...(byPerson.get(r.st.userId) ?? []), r]);
    const names = new Map((await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...byPerson.keys()]))).map((u) => [u.id, u.name]));
    for (const [userId, list] of byPerson) {
      const total = Math.round(list.reduce((a, r) => a + (r.st.amount ?? 0), 0) * 100) / 100;
      const [tx] = await db
        .insert(s.transactions)
        .values({
          type: "expense",
          amount: total,
          date: DATE.parse(opts.date),
          description: `Instructor pay — ${names.get(userId)} (${list.length} session${list.length === 1 ? "" : "s"})`,
          category: "Instructor pay",
          division: "tis",
          accountId: opts.accountId,
          method: opts.method,
          schoolId: list.every((r) => r.schoolId === list[0].schoolId) ? list[0].schoolId : null,
          createdBy: me.id,
        })
        .returning();
      for (const r of list)
        await db
          .update(s.sessionStaff)
          .set({ payStatus: "paid", paidAt: opts.date, transactionId: tx.id })
          .where(and(eq(s.sessionStaff.sessionId, r.st.sessionId), eq(s.sessionStaff.userId, userId)));
      await notify(db, me.id, [userId], { title: `You were paid ${total.toFixed(0)} for ${list.length} TIS session${list.length === 1 ? "" : "s"}`, href: "/tis/payroll" });
      await log(db, me.id, "transaction", tx.id, "created", { description: tx.description, amount: total, type: "expense" });
    }
    done();
  });
}

/* ───────── Certificates ───────── */

const normalize = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const hashName = (code: string, name: string) => createHash("sha256").update(`${code}:${normalize(name)}`).digest("hex");

function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
  const b = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) out += alphabet[b[i] % alphabet.length];
  return `OVR-${out.slice(0, 4)}-${out.slice(4)}`;
}

const IssueInput = z.object({
  title: z.string().trim().min(1).max(160),
  trackId: optId,
  schoolId: optId,
  classId: optId,
  issuedOn: DATE,
  names: z.array(z.string().trim().min(1).max(120)).min(1).max(300),
});

/** Issues one certificate per name. Names are never stored: only a salted hash so a holder can be verified later. */
export async function issueCertificates(input: z.input<typeof IssueInput>) {
  return safe(async () => {
    const me = await actor();
    const v = IssueInput.parse(input);
    const db = await getDb();
    if (!(tisManager(me) || (v.schoolId && (await isSchoolLead(db, me, v.schoolId))))) deny("Only TIS leads and lead instructors can issue certificates.");
    const out: { code: string; name: string }[] = [];
    for (const name of v.names) {
      const code = newCode();
      await db.insert(s.certificates).values({ code, nameHash: hashName(code, name), title: v.title, trackId: v.trackId, schoolId: v.schoolId, classId: v.classId, issuedOn: v.issuedOn, issuedBy: me.id });
      out.push({ code, name: name.trim().replace(/\s+/g, " ") });
    }
    await log(db, me.id, "certificates", v.schoolId ?? me.id, "issued", { count: out.length, title: v.title });
    done();
    return out;
  });
}

export async function revokeCertificate(id: string, reason: string) {
  return safe(async () => {
    const me = await actor();
    if (!tisManager(me)) deny();
    const db = await getDb();
    await db.update(s.certificates).set({ revoked: true, revokedReason: reason.trim() || null }).where(eq(s.certificates.id, id));
    done();
  });
}

/** Public: checks a certificate code and, optionally, the holder's name. */
export async function verifyCertificate(code: string, name?: string) {
  const db = await getDb();
  const c = code.trim().toUpperCase();
  if (!/^OVR-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)) return { found: false as const };
  const [row] = await db
    .select({ c: s.certificates, school: s.schools.name })
    .from(s.certificates)
    .leftJoin(s.schools, eq(s.schools.id, s.certificates.schoolId))
    .where(eq(s.certificates.code, c));
  if (!row) return { found: false as const };
  return {
    found: true as const,
    code: c,
    title: row.c.title,
    school: row.school,
    issuedOn: row.c.issuedOn,
    revoked: row.c.revoked,
    nameMatches: name?.trim() ? hashName(c, name) === row.c.nameHash : null,
  };
}
