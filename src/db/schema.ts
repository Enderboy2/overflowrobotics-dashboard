import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  integer,
  serial,
  numeric,
  date,
  jsonb,
  primaryKey,
  index,
  customType,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType() {
    return "bytea";
  },
  fromDriver(v) {
    return Buffer.isBuffer(v) ? v : Buffer.from(v);
  },
});

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });

/* ───────────────────────── People ───────────────────────── */

export type ExecRole = "ceo" | "cfo" | "operations";
/** rov: competition team units · tis: Tech in Schools · industry: client IoT work · shared: serves everyone (Media) · general: team-wide money */
export type Division = "rov" | "tis" | "industry" | "shared";
export type MoneyDivision = Division | "general";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  isAdmin: boolean("is_admin").notNull().default(false),
  financeAccess: boolean("finance_access").notNull().default(false),
  title: text("title"),
  phone: text("phone"),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  exec: text("exec").$type<ExecRole>(), // ceo | cfo | operations — full management access
  hourlyRate: money("hourly_rate"), // default TIS instructor rate
  emailMeetings: boolean("email_meetings").notNull().default(true), // meeting invites & reminders by email
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at"),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 of the cookie token
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const subteams = pgTable("subteams", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  code: text("code").notNull().unique(), // short prefix for task ids, e.g. SW
  name: text("name").notNull(),
  color: text("color").notNull(),
  description: text("description"),
  sort: integer("sort").notNull().default(0),
  division: text("division").$type<Division>().notNull().default("rov"),
});

/** head and cohead (shown as "Subhead") lead a unit; pr is the TIS partnerships role. */
export type SubteamRole = "head" | "cohead" | "member" | "pr";

export const memberships = pgTable(
  "memberships",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subteamId: uuid("subteam_id")
      .notNull()
      .references(() => subteams.id, { onDelete: "cascade" }),
    role: text("role").$type<SubteamRole>().notNull().default("member"),
    title: text("title"), // e.g. "Control", "Vision" for subheads
  },
  (t) => [primaryKey({ columns: [t.userId, t.subteamId] })],
);

/* ───────────────────────── Work ───────────────────────── */

export type ProjectStatus = "planned" | "active" | "on_hold" | "done";

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  status: text("status").$type<ProjectStatus>().notNull().default("active"),
  subteamId: uuid("subteam_id").references(() => subteams.id, { onDelete: "set null" }),
  leadId: uuid("lead_id").references(() => users.id, { onDelete: "set null" }),
  startDate: date("start_date"),
  targetDate: date("target_date"),
  budget: money("budget"),
  division: text("division").$type<Division>().notNull().default("rov"),
  // Industry projects
  clientId: uuid("client_id").references((): AnyPgColumn => clients.id, { onDelete: "set null" }),
  phaseId: uuid("phase_id").references((): AnyPgColumn => industryPhases.id, { onDelete: "set null" }),
  contractValue: money("contract_value"),
  problem: text("problem"), // the client's problem statement
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "blocked" | "done" | "cancelled";
export type TaskPriority = 0 | 1 | 2 | 3 | 4; // 0 none, 1 urgent, 2 high, 3 medium, 4 low

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: serial("number").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: text("status").$type<TaskStatus>().notNull().default("todo"),
    priority: integer("priority").$type<TaskPriority>().notNull().default(0),
    subteamId: uuid("subteam_id")
      .notNull()
      .references(() => subteams.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    parentId: uuid("parent_id"),
    startDate: date("start_date"),
    dueDate: date("due_date"),
    estimateHours: numeric("estimate_hours", { precision: 6, scale: 2, mode: "number" }),
    labels: text("labels").array().notNull().default([]),
    sortOrder: numeric("sort_order", { mode: "number" }).notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("tasks_subteam_idx").on(t.subteamId), index("tasks_parent_idx").on(t.parentId)],
);

export const taskAssignees = pgTable(
  "task_assignees",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] })],
);

export const taskDependencies = pgTable(
  "task_dependencies",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    blockedById: uuid("blocked_by_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.blockedById] })],
);

/** Task chat messages. A message with parentId is a reply in that message's thread. */
export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    editedAt: ts("edited_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("comments_task_idx").on(t.taskId)],
);

export type ReactionKind = "like" | "done" | "seen" | "question";

export const commentReactions = pgTable(
  "comment_reactions",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<ReactionKind>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId, t.kind] })],
);

/** When each person last read a task's chat — drives unread badges. */
export const taskReads = pgTable(
  "task_reads",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: ts("last_read_at").notNull().defaultNow(),
    muted: boolean("muted").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] })],
);

export const timeEntries = pgTable("time_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  minutes: integer("minutes").notNull(),
  date: date("date").notNull(),
  note: text("note"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const timers = pgTable("timers", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  taskId: uuid("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  startedAt: ts("started_at").notNull().defaultNow(),
});

export type EventType = "meeting" | "competition" | "deadline" | "workshop" | "testing" | "other";

export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  type: text("type").$type<EventType>().notNull().default("meeting"),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at"),
  allDay: boolean("all_day").notNull().default(false),
  location: text("location"),
  subteamId: uuid("subteam_id").references(() => subteams.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  division: text("division").$type<Division>(),
  schoolId: uuid("school_id").references((): AnyPgColumn => schools.id, { onDelete: "set null" }),
  needsCoverage: boolean("needs_coverage").notNull().default(false),
  // Meetings
  meetingUrl: text("meeting_url"), // Google Meet / Zoom / Teams link
  agenda: text("agenda"),
  minutes: text("minutes"), // notes taken during/after the meeting
  reminders: integer("reminders").array().notNull().default([]), // minutes before start
  emailAttendees: boolean("email_attendees").notNull().default(true),
  seriesId: uuid("series_id"), // shared by every occurrence of a recurring meeting
  sequence: integer("sequence").notNull().default(0), // bumped on changes, for calendar updates
  cancelled: boolean("cancelled").notNull().default(false),
  taskId: uuid("task_id").references((): AnyPgColumn => tasks.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Rsvp = "pending" | "yes" | "maybe" | "no";

export const eventAttendees = pgTable(
  "event_attendees",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    optional: boolean("optional").notNull().default(false),
    rsvp: text("rsvp").$type<Rsvp>().notNull().default("pending"),
    rsvpNote: text("rsvp_note"),
    attended: boolean("attended"),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

/** Each reminder is sent once per meeting and offset. */
export const eventRemindersSent = pgTable(
  "event_reminders_sent",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    offsetMin: integer("offset_min").notNull(),
    sentAt: ts("sent_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.offsetMin] })],
);

/** Browser/phone push subscriptions (Web Push). */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  device: text("device"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const emailLog = pgTable("email_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  ok: boolean("ok").notNull(),
  error: text("error"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Media (or anyone) assigned to cover an event. */
export const eventStaff = pgTable(
  "event_staff",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role"),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

/* ───────────────────────── Files ───────────────────────── */

export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "cascade" }),
  commentId: uuid("comment_id").references(() => comments.id, { onDelete: "cascade" }),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* ───────────────────────── Finance ───────────────────────── */

export const budgets = pgTable("budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  season: text("season").notNull(),
  subteamId: uuid("subteam_id").references(() => subteams.id, { onDelete: "cascade" }), // null = whole division
  division: text("division").$type<MoneyDivision>().notNull().default("general"),
  kind: text("kind").$type<"expense" | "income">().notNull().default("expense"),
  amount: money("amount").notNull(),
  notes: text("notes"),
});

export type SponsorStatus = "prospect" | "contacted" | "negotiating" | "committed" | "active" | "declined";

export const sponsors = pgTable("sponsors", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  tier: text("tier"),
  status: text("status").$type<SponsorStatus>().notNull().default("prospect"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  pledged: money("pledged").notNull().default(0),
  inKind: text("in_kind"),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  nextFollowUp: date("next_follow_up"),
  notes: text("notes"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type RequestStatus = "pending" | "head_approved" | "approved" | "ordered" | "received" | "rejected" | "cancelled";
export type RequestItem = { name: string; qty: number; unitPrice: number; link?: string };

export const purchaseRequests = pgTable("purchase_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: serial("number").notNull().unique(),
  title: text("title").notNull(),
  justification: text("justification"),
  items: jsonb("items").$type<RequestItem[]>().notNull().default([]),
  total: money("total").notNull().default(0),
  vendor: text("vendor"),
  neededBy: date("needed_by"),
  urgent: boolean("urgent").notNull().default(false),
  status: text("status").$type<RequestStatus>().notNull().default("pending"),
  subteamId: uuid("subteam_id")
    .notNull()
    .references(() => subteams.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  headApprovedBy: uuid("head_approved_by").references(() => users.id, { onDelete: "set null" }),
  headApprovedAt: ts("head_approved_at"),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: ts("approved_at"),
  rejectionReason: text("rejection_reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type TxType = "income" | "expense";
export type ReimburseStatus = "none" | "pending" | "reimbursed";

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type").$type<TxType>().notNull(),
    amount: money("amount").notNull(),
    date: date("date").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    vendor: text("vendor"),
    method: text("method"), // cash, bank transfer, card, instapay...
    subteamId: uuid("subteam_id").references(() => subteams.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    sponsorId: uuid("sponsor_id").references(() => sponsors.id, { onDelete: "set null" }),
    requestId: uuid("request_id").references(() => purchaseRequests.id, { onDelete: "set null" }),
    paidBy: uuid("paid_by").references(() => users.id, { onDelete: "set null" }),
    reimbursement: text("reimbursement").$type<ReimburseStatus>().notNull().default("none"),
    receiptId: uuid("receipt_id").references(() => files.id, { onDelete: "set null" }),
    notes: text("notes"),
    division: text("division").$type<MoneyDivision>().notNull().default("general"),
    accountId: uuid("account_id").references((): AnyPgColumn => accounts.id, { onDelete: "set null" }),
    schoolId: uuid("school_id").references((): AnyPgColumn => schools.id, { onDelete: "set null" }),
    receivableId: uuid("receivable_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("tx_date_idx").on(t.date)],
);

/* ───────────────────────── Inventory ───────────────────────── */

export const inventory = pgTable("inventory", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  partNumber: text("part_number"),
  category: text("category"),
  subteamId: uuid("subteam_id").references(() => subteams.id, { onDelete: "set null" }),
  quantity: integer("quantity").notNull().default(0),
  minQuantity: integer("min_quantity").notNull().default(0),
  unit: text("unit"),
  location: text("location"),
  unitCost: money("unit_cost"),
  requestId: uuid("request_id").references(() => purchaseRequests.id, { onDelete: "set null" }),
  notes: text("notes"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/* ───────────────────────── System ───────────────────────── */

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    readAt: ts("read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("notif_user_idx").on(t.userId)],
);

export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    entity: text("entity").notNull(), // task, request, transaction, ...
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("activity_entity_idx").on(t.entityId)],
);

export type ViewConfig = {
  layout: "list" | "board" | "calendar" | "timeline";
  groupBy: string;
  sort: string;
  filters: Record<string, string[] | string | boolean>;
};

export const savedViews = pgTable("saved_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  config: jsonb("config").$type<ViewConfig>().notNull(),
  shared: boolean("shared").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
});

/* ───────────────────────── Money: accounts, transfers, expected income ───────────────────────── */

export type AccountKind = "bank" | "cash" | "wallet" | "other";

export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: text("kind").$type<AccountKind>().notNull().default("bank"),
  openingBalance: money("opening_balance").notNull().default(0),
  archived: boolean("archived").notNull().default(false),
  sort: integer("sort").notNull().default(0),
});

/** Moving money between accounts and/or between divisions (e.g. TIS profit funding ROV). */
export const transfers = pgTable("transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  date: date("date").notNull(),
  amount: money("amount").notNull(),
  fromAccountId: uuid("from_account_id").references(() => accounts.id, { onDelete: "set null" }),
  toAccountId: uuid("to_account_id").references(() => accounts.id, { onDelete: "set null" }),
  fromDivision: text("from_division").$type<MoneyDivision>().notNull().default("general"),
  toDivision: text("to_division").$type<MoneyDivision>().notNull().default("general"),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type ReceivableStatus = "expected" | "invoiced" | "received" | "cancelled";

/** Money we expect to receive: TIS school charges, industry payment milestones, sponsor pledges. */
export const receivables = pgTable(
  "receivables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    division: text("division").$type<MoneyDivision>().notNull(),
    title: text("title").notNull(),
    amount: money("amount").notNull(),
    dueDate: date("due_date"),
    status: text("status").$type<ReceivableStatus>().notNull().default("expected"),
    schoolId: uuid("school_id").references((): AnyPgColumn => schools.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references((): AnyPgColumn => tisSessions.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    phaseId: uuid("phase_id").references((): AnyPgColumn => industryPhases.id, { onDelete: "set null" }),
    sponsorId: uuid("sponsor_id").references(() => sponsors.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    notes: text("notes"),
    receivedAt: date("received_at"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("recv_due_idx").on(t.dueDate)],
);

/* ───────────────────────── TIS: Tech in Schools ───────────────────────── */

export type SchoolStatus = "prospect" | "active" | "paused" | "ended";
export type BillingType = "per_session" | "per_student_session" | "per_term" | "fixed" | "custom";

export const schools = pgTable("schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  area: text("area"),
  address: text("address"),
  contactName: text("contact_name"),
  contactRole: text("contact_role"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  status: text("status").$type<SchoolStatus>().notNull().default("active"),
  billingType: text("billing_type").$type<BillingType>().notNull().default("per_session"),
  billingRate: money("billing_rate"), // meaning depends on billingType
  billingNotes: text("billing_notes"),
  color: text("color").notNull().default("#12A594"),
  notes: text("notes"),
  // Partnerships pipeline (managed by PR)
  stage: text("stage").$type<PartnerStage>(),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  nextFollowUp: date("next_follow_up"),
  source: text("source"),
  expectedStudents: integer("expected_students"),
  expectedValue: money("expected_value"),
  lostReason: text("lost_reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type PartnerStage = "lead" | "contacted" | "meeting" | "proposal" | "negotiating" | "won" | "lost";
export type InteractionKind = "call" | "visit" | "meeting" | "email" | "message" | "note";

/** PR's log of every touchpoint with a school. */
export const schoolInteractions = pgTable(
  "school_interactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    kind: text("kind").$type<InteractionKind>().notNull().default("note"),
    summary: text("summary").notNull(),
    date: date("date").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("school_interactions_school_idx").on(t.schoolId)],
);

export type SchoolRole = "lead" | "assistant";

export const schoolStaff = pgTable(
  "school_staff",
  {
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<SchoolRole>().notNull().default("assistant"),
    rate: money("rate"), // overrides the person's default hourly rate at this school
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.userId] })],
);

export const tracks = pgTable("tracks", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  level: text("level"),
  ageRange: text("age_range"),
  description: text("description"),
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
});

export const lessons = pgTable("lessons", {
  id: uuid("id").primaryKey().defaultRandom(),
  trackId: uuid("track_id")
    .notNull()
    .references(() => tracks.id, { onDelete: "cascade" }),
  sort: integer("sort").notNull().default(0),
  title: text("title").notNull(),
  objectives: text("objectives"),
  durationMin: integer("duration_min").notNull().default(90),
  contentUrl: text("content_url"),
  materials: text("materials"),
});

export const classes = pgTable("classes", {
  id: uuid("id").primaryKey().defaultRandom(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => schools.id, { onDelete: "cascade" }),
  trackId: uuid("track_id").references(() => tracks.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  studentCount: integer("student_count").notNull().default(0),
  term: text("term"),
  active: boolean("active").notNull().default(true),
  notes: text("notes"),
});

export type SessionStatus = "scheduled" | "delivered" | "cancelled" | "postponed";

export const tisSessions = pgTable(
  "tis_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    classId: uuid("class_id").references(() => classes.id, { onDelete: "set null" }),
    lessonId: uuid("lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    title: text("title"),
    date: date("date").notNull(),
    startTime: text("start_time"), // HH:MM
    durationMin: integer("duration_min").notNull().default(90),
    status: text("status").$type<SessionStatus>().notNull().default("scheduled"),
    attendance: integer("attendance"),
    report: text("report"),
    needsCoverage: boolean("needs_coverage").notNull().default(false),
    deliveredAt: ts("delivered_at"),
    deliveredBy: uuid("delivered_by").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("tis_sessions_date_idx").on(t.date)],
);

export type StaffRole = "lead" | "assistant" | "media";
export type PayStatus = "none" | "unpaid" | "paid";

export const sessionStaff = pgTable(
  "session_staff",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => tisSessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<StaffRole>().notNull().default("assistant"),
    minutes: integer("minutes"), // actual time worked; defaults to the session length
    rate: money("rate"), // hourly rate snapshot taken when the session is delivered
    amount: money("amount"), // what we owe this person for the session
    payStatus: text("pay_status").$type<PayStatus>().notNull().default("none"),
    paidAt: date("paid_at"),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.userId] })],
);

/** Certificates store no student data: only a salted hash of the holder's name. */
export const certificates = pgTable("certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  nameHash: text("name_hash").notNull(),
  title: text("title").notNull(), // course name as printed
  trackId: uuid("track_id").references(() => tracks.id, { onDelete: "set null" }),
  schoolId: uuid("school_id").references(() => schools.id, { onDelete: "set null" }),
  classId: uuid("class_id").references(() => classes.id, { onDelete: "set null" }),
  issuedOn: date("issued_on").notNull(),
  issuedBy: uuid("issued_by").references(() => users.id, { onDelete: "set null" }),
  revoked: boolean("revoked").notNull().default(false),
  revokedReason: text("revoked_reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/* ───────────────────────── Industry ───────────────────────── */

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  sector: text("sector"),
  address: text("address"),
  contactName: text("contact_name"),
  contactRole: text("contact_role"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  notes: text("notes"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Editable pipeline stages for industry projects. */
export const industryPhases = pgTable("industry_phases", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  color: text("color").notNull().default("#8D8A86"),
  sort: integer("sort").notNull().default(0),
  closed: boolean("closed").notNull().default(false), // e.g. "Lost" / "Completed"
});

export type IdeaStatus = "open" | "shortlisted" | "selected" | "rejected";

export const ideas = pgTable("ideas", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  feasibility: integer("feasibility"), // 1–5
  impact: integer("impact"), // 1–5
  costEstimate: money("cost_estimate"),
  effortDays: numeric("effort_days", { precision: 6, scale: 1, mode: "number" }),
  status: text("status").$type<IdeaStatus>().notNull().default("open"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const ideaVotes = pgTable(
  "idea_votes",
  {
    ideaId: uuid("idea_id")
      .notNull()
      .references(() => ideas.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.ideaId, t.userId] })],
);

export type NoteKind = "note" | "site_visit" | "meeting" | "requirement" | "decision";

export const projectNotes = pgTable("project_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  kind: text("kind").$type<NoteKind>().notNull().default("note"),
  title: text("title").notNull(),
  body: text("body"),
  date: date("date").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type DeviceStatus = "planned" | "installed" | "needs_service" | "retired";

export const devices = pgTable("devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind"),
  serial: text("serial"),
  location: text("location"),
  status: text("status").$type<DeviceStatus>().notNull().default("planned"),
  installedOn: date("installed_on"),
  nextService: date("next_service"),
  notes: text("notes"),
});

/* ───────────────────────── Availability ───────────────────────── */

export type AvailabilityKind = "event" | "session";
export type AvailabilityPurpose = "attend" | "cover" | "teach";
export type AvailabilityStatus = "yes" | "no" | "maybe";

/**
 * Who can or can't make it: attending a calendar event, covering it for media,
 * or teaching a TIS session they're assigned to.
 */
export const availability = pgTable(
  "availability",
  {
    kind: text("kind").$type<AvailabilityKind>().notNull(),
    itemId: uuid("item_id").notNull(), // events.id or tis_sessions.id
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<AvailabilityPurpose>().notNull(),
    status: text("status").$type<AvailabilityStatus>().notNull(),
    note: text("note"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.itemId, t.userId, t.purpose] }), index("availability_item_idx").on(t.itemId)],
);
