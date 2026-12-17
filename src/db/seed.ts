import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import type { DB } from "./index";
import * as s from "./schema";

export const DEFAULT_SETTINGS = {
  teamName: "Overflow Robotics",
  currency: "EGP",
  season: "2026–27",
  seasonStart: "2026-08-01",
  timeZone: "Africa/Cairo",
  expenseCategories: [
    "Electronics",
    "Mechanical parts",
    "Raw materials",
    "Manufacturing",
    "Tools & equipment",
    "Software & subscriptions",
    "Instructor pay",
    "TIS kits & materials",
    "Industry materials",
    "Competition fees",
    "Travel",
    "Shipping & customs",
    "Marketing & media",
    "Food & logistics",
    "Other",
  ],
  incomeCategories: ["Sponsorship", "Donation", "Member contributions", "Prize money", "TIS school fees", "Industry project payment", "Other"],
  labels: ["CAD", "Firmware", "PCB", "Testing", "Documentation", "Pool test", "Design review", "Outreach", "Video", "Purchase", "Site visit", "Prototype"],
};

/** Categories the app relies on; added to existing installs too. */
const REQUIRED = {
  expenseCategories: ["Instructor pay", "TIS kits & materials", "Industry materials"],
  incomeCategories: ["TIS school fees", "Industry project payment"],
};

export const UNITS: (typeof s.subteams.$inferInsert)[] = [
  { slug: "mechanical", code: "ME", name: "Mechanical", color: "#C2780A", sort: 1, division: "rov", description: "Frame, mechanisms, tooling, buoyancy and manufacturing." },
  { slug: "hardware", code: "HW", name: "Hardware", color: "#7C5CDB", sort: 2, division: "rov", description: "Electronics, power, PCBs, tether, sensors and wiring." },
  { slug: "software", code: "SW", name: "Software", color: "#3E63DD", sort: 3, division: "rov", description: "Control and vision software, GUI and autonomy." },
  { slug: "media", code: "MD", name: "Media", color: "#D6409F", sort: 4, division: "shared", description: "Branding, photo and video, social media and coverage for every part of Overflow." },
  { slug: "tis", code: "TIS", name: "Tech in Schools", color: "#12A594", sort: 5, division: "tis", description: "Robotics education in partner schools." },
  { slug: "industry", code: "IND", name: "Industry", color: "#0D74CE", sort: 6, division: "industry", description: "IoT solutions for factories and businesses." },
];

const PHASES = [
  { name: "Lead", color: "#8D8A86", sort: 1 },
  { name: "Discovery", color: "#3E63DD", sort: 2 },
  { name: "Brainstorm", color: "#7C5CDB", sort: 3 },
  { name: "Proposal", color: "#C2780A", sort: 4 },
  { name: "Contract", color: "#D6409F", sort: 5 },
  { name: "Prototype", color: "#0D74CE", sort: 6 },
  { name: "Deployment", color: "#12A594", sort: 7 },
  { name: "Support", color: "#18794E", sort: 8 },
  { name: "Lost", color: "#CE2C31", sort: 9, closed: true },
];

export async function seed(db: DB, opts: { demo?: boolean; adminEmail?: string; adminPassword?: string; adminName?: string } = {}) {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.insert(s.settings).values({ key, value }).onConflictDoNothing();
  }
  for (const [key, needed] of Object.entries(REQUIRED)) {
    const [row] = await db.select().from(s.settings).where(eq(s.settings.key, key));
    const cur = Array.isArray(row?.value) ? (row.value as string[]) : [];
    const missing = needed.filter((c) => !cur.includes(c));
    if (missing.length) await db.update(s.settings).set({ value: [...cur.filter((c) => c !== "Other"), ...missing, ...(cur.includes("Other") ? ["Other"] : [])] }).where(eq(s.settings.key, key));
  }

  // Units are matched by slug so new ones appear on existing installs without touching edited ones.
  const existing = await db.select().from(s.subteams);
  for (const u of UNITS) {
    if (existing.some((e) => e.slug === u.slug || e.code === u.code)) continue;
    await db.insert(s.subteams).values(u).onConflictDoNothing();
  }

  const [{ phases }] = await db.select({ phases: sql<number>`count(*)::int` }).from(s.industryPhases);
  if (phases === 0) await db.insert(s.industryPhases).values(PHASES);

  const [{ accts }] = await db.select({ accts: sql<number>`count(*)::int` }).from(s.accounts);
  if (accts === 0)
    await db.insert(s.accounts).values([
      { name: "Bank account", kind: "bank", sort: 1 },
      { name: "Cash box", kind: "cash", sort: 2 },
      { name: "InstaPay wallet", kind: "wallet", sort: 3 },
    ]);

  const email = (opts.adminEmail ?? process.env.ADMIN_EMAIL ?? (opts.demo ? "admin@overflowrobotics.com" : ""))
    .trim()
    .toLowerCase();
  const password = opts.adminPassword ?? process.env.ADMIN_PASSWORD ?? (opts.demo ? "overflow-dev" : "");
  if (email && password) {
    const [found] = await db.select().from(s.users).where(eq(s.users.email, email));
    if (!found) {
      await db.insert(s.users).values({
        name: opts.adminName ?? process.env.ADMIN_NAME ?? "Team Admin",
        email,
        passwordHash: await bcrypt.hash(password, 10),
        isAdmin: true,
        financeAccess: true,
        title: "Team Leader",
      });
    }
  }

  if (opts.demo) await seedDemo(db);
}

/* Demo data — only used for local development (no DATABASE_URL). */
async function seedDemo(db: DB) {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(s.tasks);
  if (count > 0) return;

  const teams = Object.fromEntries((await db.select().from(s.subteams)).map((t) => [t.slug, t]));
  const hash = await bcrypt.hash("member-dev", 10);

  const people: [string, string, keyof typeof teams, s.SubteamRole, string?][] = [
    ["Omar Hassan", "omar", "software", "head", "Software Head"],
    ["Nour Adel", "nour", "software", "cohead", "Subhead, Vision"],
    ["Karim Sherif", "karim", "software", "member", "GUI"],
    ["Laila Mostafa", "laila", "software", "member", "Firmware"],
    ["Youssef Tarek", "youssef", "mechanical", "head", "Mechanical Head"],
    ["Mariam Fawzy", "mariam", "mechanical", "cohead", "Subhead"],
    ["Ahmed Samir", "ahmed", "mechanical", "member", "CAD"],
    ["Hana Ibrahim", "hana", "mechanical", "member", "Manufacturing"],
    ["Ziad Khaled", "ziad", "hardware", "head", "Hardware Head"],
    ["Salma Ashraf", "salma", "hardware", "cohead", "Subhead"],
    ["Mostafa Wael", "mostafa", "hardware", "member", "PCB design"],
    ["Farida Nabil", "farida", "media", "head", "Media Head"],
    ["Jana Hesham", "jana", "media", "cohead", "Subhead, Video"],
    ["Ali Magdy", "ali", "media", "member", "Social media"],
    ["Rana Khaled", "rana", "tis", "head", "TIS Head"],
    ["Yassin Fathy", "yassin", "tis", "cohead", "Lead instructor"],
    ["Tarek Nabil", "tarek", "industry", "head", "Industry Head"],
    ["Lina Wagdy", "lina", "tis", "pr", "TIS PR"],
  ];
  const userIds: Record<string, string> = {};
  for (const [name, handle, team, role, title] of people) {
    const [u] = await db
      .insert(s.users)
      .values({ name, email: `${handle}@overflowrobotics.com`, passwordHash: hash, title, financeAccess: handle === "farida" })
      .returning();
    userIds[handle] = u.id;
    await db.insert(s.memberships).values({ userId: u.id, subteamId: teams[team].id, role });
  }
  const [admin] = await db.select().from(s.users).where(eq(s.users.isAdmin, true));
  for (const [name, handle, exec] of [
    ["Seif Amr", "seif", "ceo"],
    ["Malak Hany", "malak", "cfo"],
    ["Hassan Ali", "hassan", "operations"],
  ] as const) {
    const [u] = await db
      .insert(s.users)
      .values({ name, email: `${handle}@overflowrobotics.com`, passwordHash: hash, exec, title: { ceo: "CEO", cfo: "CFO", operations: "Operations" }[exec] })
      .returning();
    userIds[handle] = u.id;
  }
  // people in more than one unit
  await db.insert(s.memberships).values([
    { userId: userIds.karim, subteamId: teams.tis.id, role: "member" },
    { userId: userIds.laila, subteamId: teams.tis.id, role: "member" },
    { userId: userIds.ahmed, subteamId: teams.tis.id, role: "member" },
    { userId: userIds.ziad, subteamId: teams.industry.id, role: "cohead", title: "Embedded" },
    { userId: userIds.omar, subteamId: teams.industry.id, role: "member" },
  ]);
  for (const h of ["rana", "yassin", "karim", "laila", "ahmed"]) await db.update(s.users).set({ hourlyRate: h === "rana" || h === "yassin" ? 250 : 150 }).where(eq(s.users.id, userIds[h]));

  const d = (offset: number) => {
    const x = new Date();
    x.setDate(x.getDate() + offset);
    return x.toISOString().slice(0, 10);
  };

  const [rov] = await db
    .insert(s.projects)
    .values({ name: "ROV 2027 frame & propulsion", status: "active", subteamId: teams.mechanical.id, leadId: userIds.youssef, startDate: d(-30), targetDate: d(60), budget: 85000, description: "New frame, thruster layout and buoyancy for the 2027 MATE season." })
    .returning();
  const [ctrl] = await db
    .insert(s.projects)
    .values({ name: "Control station v3", status: "active", subteamId: teams.software.id, leadId: userIds.omar, startDate: d(-20), targetDate: d(45), budget: 12000, description: "Pilot GUI rewrite, camera pipeline, and telemetry." })
    .returning();
  const [power] = await db
    .insert(s.projects)
    .values({ name: "Tether & power distribution", status: "active", subteamId: teams.hardware.id, leadId: userIds.ziad, startDate: d(-25), targetDate: d(40), budget: 40000 })
    .returning();
  const [docs] = await db
    .insert(s.projects)
    .values({ name: "Technical documentation 2027", status: "planned", leadId: userIds.farida, startDate: d(10), targetDate: d(120), description: "Tech doc, poster, and engineering presentation — all subteams contribute." })
    .returning();

  type T = [string, keyof typeof teams, s.TaskStatus, s.TaskPriority, number | null, string[], string | null, string[]];
  const taskRows: T[] = [
    ["Finalize frame CAD in SolidWorks", "mechanical", "in_progress", 1, 5, ["ahmed", "youssef"], rov.id, ["CAD"]],
    ["Thruster mount stress analysis", "mechanical", "todo", 2, 12, ["mariam"], rov.id, ["CAD", "Design review"]],
    ["Cut HDPE side plates", "mechanical", "backlog", 3, 25, ["hana"], rov.id, []],
    ["Buoyancy foam calculation", "mechanical", "review", 2, 2, ["mariam", "ahmed"], rov.id, ["Testing"]],
    ["Gripper prototype v2", "mechanical", "blocked", 2, 8, ["hana"], rov.id, ["Pool test"]],
    ["Order aluminum extrusions", "mechanical", "done", 3, -4, ["youssef"], rov.id, ["Purchase"]],
    ["Rewrite pilot GUI in Qt", "software", "in_progress", 2, 14, ["karim", "omar"], ctrl.id, []],
    ["Camera stream latency under 120ms", "software", "todo", 1, 6, ["nour"], ctrl.id, ["Testing"]],
    ["Thruster mixing matrix", "software", "review", 2, 1, ["laila"], ctrl.id, ["Firmware"]],
    ["Depth hold PID tuning", "software", "backlog", 3, 30, ["laila", "nour"], ctrl.id, ["Pool test"]],
    ["Photogrammetry task pipeline", "software", "todo", 3, 40, ["nour"], null, []],
    ["Set up CI for control code", "software", "done", 4, -10, ["omar"], ctrl.id, []],
    ["Power board schematic review", "hardware", "in_progress", 1, 3, ["mostafa", "salma"], power.id, ["PCB", "Design review"]],
    ["Tether strain relief", "hardware", "todo", 2, 9, ["ziad"], power.id, []],
    ["48V to 12V converter thermal test", "hardware", "blocked", 1, -1, ["salma"], power.id, ["Testing"]],
    ["Fuse calculation sheet", "hardware", "done", 3, -6, ["mostafa"], power.id, ["Documentation"]],
    ["SID diagram", "hardware", "backlog", 3, 50, ["ziad"], docs.id, ["Documentation"]],
    ["Season kickoff video", "media", "in_progress", 2, 4, ["jana", "ali"], null, ["Video"]],
    ["Sponsor deck 2027", "media", "review", 1, 2, ["farida"], null, ["Outreach"]],
    ["Instagram weekly posts plan", "media", "todo", 3, 7, ["ali"], null, []],
    ["Poster layout draft", "media", "backlog", 3, 70, ["jana"], docs.id, ["Documentation"]],
    ["Team photoshoot", "media", "done", 4, -12, ["farida", "jana"], null, []],
  ];
  const taskIds: string[] = [];
  let sort = 1;
  for (const [title, team, status, priority, due, assignees, projectId, labels] of taskRows) {
    const [t] = await db
      .insert(s.tasks)
      .values({
        title,
        subteamId: teams[team].id,
        status,
        priority,
        dueDate: due === null ? null : d(due),
        startDate: due === null ? null : d(due - 7),
        projectId,
        labels,
        estimateHours: [2, 4, 6, 8, 12][sort % 5],
        sortOrder: sort++,
        createdBy: admin.id,
        completedAt: status === "done" ? new Date() : null,
        description: "",
      })
      .returning();
    taskIds.push(t.id);
    for (const a of assignees) await db.insert(s.taskAssignees).values({ taskId: t.id, userId: userIds[a] });
    if (assignees[0])
      await db.insert(s.timeEntries).values({ taskId: t.id, userId: userIds[assignees[0]], minutes: 30 + (sort % 4) * 45, date: d(-(sort % 6)) });
  }
  await db.insert(s.taskDependencies).values({ taskId: taskIds[1], blockedById: taskIds[0] });
  await db.insert(s.taskDependencies).values({ taskId: taskIds[2], blockedById: taskIds[0] });
  await db.insert(s.tasks).values({ title: "Export STEP files for manufacturing", subteamId: teams.mechanical.id, status: "todo", priority: 3, parentId: taskIds[0], dueDate: d(6), createdBy: admin.id, sortOrder: 99 });
  const ago = (min: number) => new Date(Date.now() - min * 60e3);
  const [c1] = await db
    .insert(s.comments)
    .values({ taskId: taskIds[0], userId: userIds.youssef, body: "Keep the frame under 11 kg dry — we need margin for the gripper.", pinned: true, createdAt: ago(60 * 26) })
    .returning();
  const [c2] = await db
    .insert(s.comments)
    .values({ taskId: taskIds[0], userId: userIds.ahmed, body: "Current CAD is 11.8 kg. Switching the side plates to 8 mm HDPE gets us to ~10.9 kg.", createdAt: ago(60 * 5) })
    .returning();
  await db.insert(s.comments).values([
    { taskId: taskIds[0], userId: userIds.youssef, parentId: c2.id, body: "Do it. @Mariam Fawzy can you re-run the buoyancy numbers after?", createdAt: ago(60 * 4) },
    { taskId: taskIds[0], userId: userIds.mariam, parentId: c2.id, body: "Yes, I'll update the sheet tonight.", createdAt: ago(60 * 3) },
    { taskId: taskIds[0], userId: userIds.ahmed, body: "Updated assembly is in the team drive: https://drive.google.com/", createdAt: ago(25) },
  ]);
  await db.insert(s.commentReactions).values([
    { commentId: c1.id, userId: userIds.ahmed, kind: "like" },
    { commentId: c1.id, userId: userIds.mariam, kind: "like" },
    { commentId: c2.id, userId: userIds.youssef, kind: "done" },
  ]);

  const now = new Date();
  const at = (days: number, hour: number) => {
    const x = new Date(now);
    x.setDate(x.getDate() + days);
    x.setHours(hour, 0, 0, 0);
    return x;
  };
  await db.insert(s.events).values([

    { title: "Pool test #1", type: "testing", startsAt: at(9, 10), endsAt: at(9, 14), location: "Club pool" },
    { title: "Hardware design review", type: "meeting", startsAt: at(5, 17), endsAt: at(5, 18), subteamId: teams.mechanical.id },
    { title: "MATE regional registration closes", type: "deadline", startsAt: at(21, 0), allDay: true },
    { title: "MATE Egypt Regional", type: "competition", startsAt: at(150, 9), allDay: true, location: "Alexandria" },
  ]);

  // A real meeting with invitees, a Meet link and reminders
  const [gm] = await db
    .insert(s.events)
    .values({ title: "General meeting", type: "meeting", startsAt: at(2, 18), endsAt: at(2, 19), location: "Lab", meetingUrl: "https://meet.google.com/abc-defg-hij", agenda: "- Season timeline\n- Subteam updates (5 min each)\n- TIS schedule for next month", reminders: [1440, 60, 15], createdBy: admin.id })
    .returning();
  const everyone = await db.select({ id: s.users.id }).from(s.users);
  await db.insert(s.eventAttendees).values(everyone.map((u, i) => ({ eventId: gm.id, userId: u.id, rsvp: u.id === admin.id ? ("yes" as const) : i % 4 === 0 ? ("yes" as const) : i % 4 === 1 ? ("maybe" as const) : ("pending" as const) })));

  await db.insert(s.budgets).values([
    { season: DEFAULT_SETTINGS.season, subteamId: teams.mechanical.id, amount: 120000 },
    { season: DEFAULT_SETTINGS.season, subteamId: teams.hardware.id, amount: 80000 },
    { season: DEFAULT_SETTINGS.season, subteamId: teams.software.id, amount: 25000 },
    { season: DEFAULT_SETTINGS.season, subteamId: teams.media.id, amount: 15000 },
    { season: DEFAULT_SETTINGS.season, subteamId: null, division: "rov", amount: 160000, notes: "Travel, competition fees, general" },
    { season: DEFAULT_SETTINGS.season, subteamId: null, division: "tis", amount: 60000, notes: "Kits, instructor pay, transport" },
    { season: DEFAULT_SETTINGS.season, subteamId: null, division: "industry", amount: 50000, notes: "Prototype materials" },
  ]);

  const [sp1] = await db
    .insert(s.sponsors)
    .values([
      { name: "Delta Marine Services", tier: "Gold", status: "active", pledged: 150000, ownerId: userIds.farida, contactName: "Eng. Tamer" },
      { name: "Nile Electronics", tier: "Silver", status: "committed", pledged: 60000, inKind: "Connectors and cable", ownerId: userIds.farida, nextFollowUp: d(3) },
      { name: "Alex Fabrication Co.", tier: "In-kind", status: "negotiating", pledged: 0, inKind: "CNC machining hours", ownerId: userIds.jana, nextFollowUp: d(-1) },
      { name: "Blue Harbor Logistics", status: "contacted", pledged: 0, ownerId: userIds.ali, nextFollowUp: d(6) },
    ])
    .returning();

  const [pr1] = await db
    .insert(s.purchaseRequests)
    .values({
      title: "Blue Robotics T200 thrusters",
      justification: "Two spares after last season's failures.",
      items: [{ name: "T200 thruster", qty: 2, unitPrice: 11500, link: "https://bluerobotics.com" }],
      total: 23000,
      vendor: "Blue Robotics",
      subteamId: teams.mechanical.id,
      projectId: rov.id,
      requestedBy: userIds.mariam,
      status: "head_approved",
      headApprovedBy: userIds.youssef,
      headApprovedAt: new Date(),
      neededBy: d(14),
    })
    .returning();
  await db.insert(s.purchaseRequests).values([
    {
      title: "Buck converters for power board",
      items: [{ name: "DC-DC 48V→12V 25A", qty: 3, unitPrice: 2400 }],
      total: 7200,
      vendor: "Local supplier",
      subteamId: teams.hardware.id,
      projectId: power.id,
      taskId: taskIds[14],
      requestedBy: userIds.salma,
      status: "pending",
      urgent: true,
      neededBy: d(4),
    },
    {
      title: "Camera module for vision",
      items: [{ name: "USB low-light camera", qty: 1, unitPrice: 3800 }],
      total: 3800,
      subteamId: teams.software.id,
      requestedBy: userIds.nour,
      status: "approved",
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
  ]);

  const tx = (o: Partial<typeof s.transactions.$inferInsert> & Pick<typeof s.transactions.$inferInsert, "type" | "amount" | "description" | "category">) =>
    ({ date: d(-Math.floor(Math.random() * 60)), createdBy: admin.id, ...o }) as typeof s.transactions.$inferInsert;
  await db.insert(s.transactions).values([
    tx({ type: "income", amount: 100000, description: "Delta Marine — first installment", category: "Sponsorship", sponsorId: sp1.id, date: d(-50) }),
    tx({ type: "income", amount: 18000, description: "Member contributions — term 1", category: "Member contributions", date: d(-40) }),
    tx({ type: "income", amount: 22000, description: "Al Nasr School — October sessions", category: "TIS school fees", division: "tis", date: d(-15) }),
    tx({ type: "expense", amount: 14500, description: "Aluminum extrusions 20x20", category: "Raw materials", subteamId: teams.mechanical.id, projectId: rov.id, taskId: taskIds[5], vendor: "Misr Aluminium", date: d(-12) }),
    tx({ type: "expense", amount: 9800, description: "HDPE sheets", category: "Raw materials", subteamId: teams.mechanical.id, projectId: rov.id, date: d(-20) }),
    tx({ type: "expense", amount: 6300, description: "PCB fabrication — power board rev A", category: "Electronics", subteamId: teams.hardware.id, projectId: power.id, vendor: "JLCPCB", date: d(-18), paidBy: userIds.ziad, reimbursement: "pending" }),
    tx({ type: "expense", amount: 4200, description: "Tether cable 30m", category: "Electronics", subteamId: teams.hardware.id, projectId: power.id, date: d(-33) }),
    tx({ type: "expense", amount: 1450, description: "Adobe CC — 1 month", category: "Software & subscriptions", subteamId: teams.media.id, date: d(-8), paidBy: userIds.farida, reimbursement: "reimbursed" }),
    tx({ type: "expense", amount: 2600, description: "Raspberry Pi 5", category: "Electronics", subteamId: teams.software.id, projectId: ctrl.id, date: d(-26) }),
    tx({ type: "expense", amount: 3100, description: "Pool rental — test day", category: "Food & logistics", date: d(-5) }),
  ]);

  await db.insert(s.inventory).values([
    { name: "T200 thruster", partNumber: "BR-100583", category: "Propulsion", subteamId: teams.mechanical.id, quantity: 6, minQuantity: 8, unit: "pcs", location: "Shelf A2", unitCost: 11500, requestId: pr1.id },
    { name: "M3x10 hex screws", category: "Fasteners", subteamId: teams.mechanical.id, quantity: 340, minQuantity: 100, unit: "pcs", location: "Drawer F1" },
    { name: "XT60 connectors", category: "Connectors", subteamId: teams.hardware.id, quantity: 12, minQuantity: 20, unit: "pairs", location: "Box E3" },
    { name: "Raspberry Pi 5 8GB", category: "Compute", subteamId: teams.software.id, quantity: 2, minQuantity: 1, unit: "pcs", location: "Cabinet S1" },
    { name: "Sony A7 III", category: "Camera gear", subteamId: teams.media.id, quantity: 1, minQuantity: 1, unit: "pcs", location: "Media locker" },
  ]);

  await db.execute(sql`UPDATE transactions t SET division = st.division FROM subteams st WHERE t.subteam_id = st.id`);
  await db.execute(sql`UPDATE budgets b SET division = st.division FROM subteams st WHERE b.subteam_id = st.id`);
  await db.execute(sql`UPDATE transactions SET division = 'rov' WHERE division = 'general' AND (sponsor_id IS NOT NULL OR category IN ('Member contributions', 'Food & logistics'))`);

  await seedTis(db, { teams, userIds, adminId: admin.id, d });
  await seedIndustry(db, { teams, userIds, adminId: admin.id, d });
}

type Ctx = { teams: Record<string, typeof s.subteams.$inferSelect>; userIds: Record<string, string>; adminId: string; d: (n: number) => string };

async function seedTis(db: DB, { userIds, adminId, d }: Ctx) {
  const [l1, l2] = await db
    .insert(s.tracks)
    .values([
      { name: "Robotics Foundations", level: "Level 1", ageRange: "12–14", description: "Circuits, sensors and a first line-following robot.", sort: 1 },
      { name: "Applied Robotics", level: "Level 2", ageRange: "14–17", description: "Microcontrollers, motors, and a competition-style build.", sort: 2 },
    ])
    .returning();
  const lessonTitles = ["What is a robot?", "Circuits and LEDs", "Sensors 101", "Motors and drivers", "Line follower build", "Line follower race", "Final project", "Showcase"];
  const lessons = await db
    .insert(s.lessons)
    .values([
      ...lessonTitles.map((title, i) => ({ trackId: l1.id, sort: i + 1, title, durationMin: 90, contentUrl: "https://drive.google.com/", objectives: "Students can explain and build the core idea of this lesson." })),
      ...["Arduino refresher", "PWM and servos", "Ultrasonic sensing", "Gripper design", "Team build day", "Competition"].map((title, i) => ({ trackId: l2.id, sort: i + 1, title, durationMin: 120 })),
    ])
    .returning();
  const [nasr, mgs] = await db
    .insert(s.schools)
    .values([
      { name: "Al Nasr Boys School", area: "Shatby", status: "active", billingType: "per_session", billingRate: 2500, contactName: "Mr. Hesham", contactRole: "Activities coordinator", color: "#12A594" },
      { name: "Modern Girls School", area: "Smouha", status: "active", billingType: "per_student_session", billingRate: 120, billingNotes: "Paid at the end of each month for the sessions delivered.", contactName: "Ms. Dina", color: "#D6409F" },
      { name: "Victoria College", area: "Victoria", status: "prospect", billingType: "per_term", billingRate: 30000, color: "#3E63DD", stage: "meeting", ownerId: userIds.lina, nextFollowUp: d(2), contactName: "Dr. Amal", contactRole: "STEM coordinator", source: "Referral from Al Nasr", expectedStudents: 40, expectedValue: 60000 },
    ])
    .returning();
  const leads = await db
    .insert(s.schools)
    .values([
      { name: "Sidi Gaber Language School", area: "Sidi Gaber", status: "prospect", billingType: "custom", stage: "contacted", ownerId: userIds.lina, nextFollowUp: d(-2), contactName: "Mr. Fouad", expectedStudents: 25, expectedValue: 30000 },
      { name: "El Manar International", area: "Miami", status: "prospect", billingType: "custom", stage: "lead", ownerId: userIds.lina, source: "Education fair" },
      { name: "Rowad School", area: "Agami", status: "prospect", billingType: "custom", stage: "proposal", ownerId: userIds.rana, nextFollowUp: d(5), expectedStudents: 60, expectedValue: 90000 },
    ])
    .returning();
  await db.insert(s.schoolInteractions).values([
    { schoolId: leads[0].id, kind: "call", summary: "Interested for next term. Wants a demo session for grade 6.", date: d(-9), userId: userIds.lina },
    { schoolId: leads[2].id, kind: "email", summary: "Sent the proposal (3 classes, per-session pricing).", date: d(-3), userId: userIds.rana },
  ]);
  await db.update(s.schools).set({ stage: "won" }).where(sql`status = 'active'`);
  await db.insert(s.schoolStaff).values([
    { schoolId: nasr.id, userId: userIds.yassin, role: "lead" },
    { schoolId: nasr.id, userId: userIds.karim, role: "assistant" },
    { schoolId: mgs.id, userId: userIds.rana, role: "lead" },
    { schoolId: mgs.id, userId: userIds.laila, role: "assistant" },
    { schoolId: mgs.id, userId: userIds.karim, role: "assistant", rate: 175 },
  ]);
  const [c1, c2] = await db
    .insert(s.classes)
    .values([
      { schoolId: nasr.id, trackId: l1.id, name: "Grade 7 — Group A", studentCount: 18, term: "Term 1" },
      { schoolId: mgs.id, trackId: l2.id, name: "Grade 9 robotics club", studentCount: 14, term: "Term 1" },
    ])
    .returning();
  const l1Lessons = lessons.filter((x) => x.trackId === l1.id);
  const l2Lessons = lessons.filter((x) => x.trackId === l2.id);
  const mk = async (school: typeof nasr, cls: typeof c1, lesson: (typeof lessons)[number], day: number, staff: [string, s.StaffRole][], delivered: boolean) => {
    const [ses] = await db
      .insert(s.tisSessions)
      .values({ schoolId: school.id, classId: cls.id, lessonId: lesson.id, date: d(day), startTime: "13:00", durationMin: lesson.durationMin, status: delivered ? "delivered" : "scheduled", attendance: delivered ? cls.studentCount - 1 : null, report: delivered ? "Covered the full lesson. Two kits need new batteries." : null, deliveredAt: delivered ? new Date() : null, createdBy: adminId, needsCoverage: day === 5 })
      .returning();
    for (const [h, role] of staff) {
      const rate = h === "rana" || h === "yassin" ? 250 : h === "karim" && school.id === mgs.id ? 175 : 150;
      await db.insert(s.sessionStaff).values({
        sessionId: ses.id,
        userId: userIds[h],
        role,
        ...(delivered ? { minutes: lesson.durationMin, rate, amount: (rate * lesson.durationMin) / 60, payStatus: day < -10 ? ("paid" as const) : ("unpaid" as const), paidAt: day < -10 ? d(day + 3) : null } : {}),
      });
    }
    if (delivered) {
      const amount = school.billingType === "per_student_session" ? (school.billingRate ?? 0) * (cls.studentCount - 1) : (school.billingRate ?? 0);
      await db.insert(s.receivables).values({ division: "tis", title: `${school.name} — ${lesson.title}`, amount, dueDate: d(day + 14), status: day < -10 ? "received" : "expected", schoolId: school.id, sessionId: ses.id, createdBy: adminId });
    }
  };
  for (let i = 0; i < 6; i++) await mk(nasr, c1, l1Lessons[i], -21 + i * 7, [["yassin", "lead"], ["karim", "assistant"]], -21 + i * 7 < 0);
  for (let i = 0; i < 5; i++) await mk(mgs, c2, l2Lessons[i], -16 + i * 7, [["rana", "lead"], ["laila", "assistant"], ["karim", "assistant"]], -16 + i * 7 < 0);
  await db.insert(s.inventory).values({ name: "Robotics kit (Level 1)", category: "TIS kits", subteamId: (await db.select().from(s.subteams).where(eq(s.subteams.slug, "tis")))[0].id, quantity: 9, minQuantity: 10, unit: "kits", location: "TIS cabinet", unitCost: 1800 });
}

async function seedIndustry(db: DB, { teams, userIds, adminId, d }: Ctx) {
  const phases = await db.select().from(s.industryPhases).orderBy(s.industryPhases.sort);
  const ph = (n: string) => phases.find((p) => p.name === n)!.id;
  const [c1, c2] = await db
    .insert(s.clients)
    .values([
      { name: "Alex Plastics Co.", sector: "Plastic injection", address: "Borg El Arab industrial zone", contactName: "Eng. Waleed", contactRole: "Plant manager" },
      { name: "Nile Dairy", sector: "Food & beverage", address: "Amreya", contactName: "Eng. Sara", contactRole: "Maintenance lead" },
    ])
    .returning();
  const [p1, p2] = await db
    .insert(s.projects)
    .values([
      { name: "Machine downtime monitor", division: "industry", clientId: c1.id, phaseId: ph("Prototype"), contractValue: 85000, subteamId: teams.industry.id, leadId: userIds.tarek, status: "active", startDate: d(-40), targetDate: d(30), problem: "Operators log injection-machine stops on paper; management has no idea where downtime comes from." },
      { name: "Cold room temperature alerts", division: "industry", clientId: c2.id, phaseId: ph("Brainstorm"), contractValue: 40000, subteamId: teams.industry.id, leadId: userIds.ziad, status: "active", startDate: d(-10), problem: "Cold rooms drift above 6 °C at night and nobody notices until morning." },
    ])
    .returning();
  await db.insert(s.receivables).values([
    { division: "industry", title: "Deposit (30%)", amount: 25500, dueDate: d(-35), status: "received", receivedAt: d(-33), projectId: p1.id, phaseId: ph("Contract"), createdBy: adminId },
    { division: "industry", title: "Prototype delivered (40%)", amount: 34000, dueDate: d(10), status: "invoiced", projectId: p1.id, phaseId: ph("Prototype"), createdBy: adminId },
    { division: "industry", title: "Final handover (30%)", amount: 25500, dueDate: d(45), status: "expected", projectId: p1.id, phaseId: ph("Deployment"), createdBy: adminId },
    { division: "industry", title: "Deposit (50%)", amount: 20000, dueDate: d(20), status: "expected", projectId: p2.id, phaseId: ph("Contract"), createdBy: adminId },
  ]);
  await db.insert(s.transactions).values([
    { type: "income", amount: 25500, date: d(-33), description: "Alex Plastics — deposit", category: "Industry project payment", division: "industry", projectId: p1.id, createdBy: adminId },
    { type: "expense", amount: 7800, date: d(-20), description: "ESP32 boards and current sensors", category: "Industry materials", division: "industry", projectId: p1.id, subteamId: teams.industry.id, createdBy: adminId },
  ]);
  const [i1] = await db
    .insert(s.ideas)
    .values([
      { projectId: p2.id, title: "LoRa temperature nodes + gateway", description: "Battery nodes in each room, one gateway, SMS on threshold.", feasibility: 4, impact: 5, costEstimate: 18000, effortDays: 12, createdBy: userIds.ziad },
      { projectId: p2.id, title: "Wi-Fi sensors with WhatsApp alerts", description: "Cheaper, but the cold rooms have weak Wi-Fi.", feasibility: 2, impact: 4, costEstimate: 9000, effortDays: 7, createdBy: userIds.omar },
      { projectId: p2.id, title: "Retrofit existing thermostats", feasibility: 3, impact: 3, costEstimate: 12000, effortDays: 10, createdBy: userIds.tarek },
    ])
    .returning();
  await db.insert(s.ideaVotes).values([
    { ideaId: i1.id, userId: userIds.tarek },
    { ideaId: i1.id, userId: userIds.omar },
  ]);
  await db.insert(s.projectNotes).values([
    { projectId: p1.id, kind: "site_visit", title: "First site visit", body: "- 14 injection machines, 3 shifts\n- Each machine has a stack light we can tap\n- Wi-Fi covers the floor; power available at each machine", date: d(-38), createdBy: userIds.tarek },
    { projectId: p1.id, kind: "decision", title: "Use current sensing, not PLC access", body: "The PLCs are locked by the vendor.", date: d(-30), createdBy: userIds.ziad },
  ]);
  await db.insert(s.devices).values([
    { projectId: p1.id, name: "Node M-01", kind: "Downtime sensor", serial: "OV-DT-001", location: "Line 1, machine 1", status: "installed", installedOn: d(-5), nextService: d(85) },
    { projectId: p1.id, name: "Node M-02", kind: "Downtime sensor", serial: "OV-DT-002", location: "Line 1, machine 2", status: "planned" },
  ]);
  for (const [title, status, who] of [
    ["Dashboard for shift supervisors", "in_progress", "omar"],
    ["Enclosure for downtime nodes", "todo", "ziad"],
  ] as const) {
    const [t] = await db.insert(s.tasks).values({ title, status, subteamId: teams.industry.id, projectId: p1.id, priority: 2, dueDate: d(9), createdBy: adminId, sortOrder: 200 }).returning();
    await db.insert(s.taskAssignees).values({ taskId: t.id, userId: userIds[who] });
  }
}
