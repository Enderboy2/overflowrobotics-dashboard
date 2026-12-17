import type { TaskStatus, TaskPriority, EventType, RequestStatus, SponsorStatus, ProjectStatus } from "@/db/schema";

export const STATUSES: { id: TaskStatus; label: string }[] = [
  { id: "backlog", label: "Backlog" },
  { id: "todo", label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "review", label: "In review" },
  { id: "blocked", label: "Blocked" },
  { id: "done", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];
export const statusLabel = (s: TaskStatus) => STATUSES.find((x) => x.id === s)?.label ?? s;
export const OPEN_STATUSES: TaskStatus[] = ["backlog", "todo", "in_progress", "review", "blocked"];
export const isClosed = (s: TaskStatus) => s === "done" || s === "cancelled";

export const PRIORITIES: { id: TaskPriority; label: string }[] = [
  { id: 1, label: "Urgent" },
  { id: 2, label: "High" },
  { id: 3, label: "Medium" },
  { id: 4, label: "Low" },
  { id: 0, label: "No priority" },
];
export const priorityLabel = (p: number) => PRIORITIES.find((x) => x.id === p)?.label ?? "No priority";

export const EVENT_TYPES: { id: EventType; label: string; color: string }[] = [
  { id: "meeting", label: "Meeting", color: "#6B6966" },
  { id: "testing", label: "Testing", color: "#3E63DD" },
  { id: "workshop", label: "Workshop", color: "#12A594" },
  { id: "deadline", label: "Deadline", color: "#D62E14" },
  { id: "competition", label: "Competition", color: "#C2780A" },
  { id: "other", label: "Other", color: "#8D8A86" },
];

export const PROJECT_STATUSES: { id: ProjectStatus; label: string }[] = [
  { id: "planned", label: "Planned" },
  { id: "active", label: "Active" },
  { id: "on_hold", label: "On hold" },
  { id: "done", label: "Completed" },
];

export const REQUEST_STATUSES: { id: RequestStatus; label: string; tone: Tone }[] = [
  { id: "pending", label: "Awaiting head", tone: "amber" },
  { id: "head_approved", label: "Awaiting CEO / CFO / Ops", tone: "amber" },
  { id: "approved", label: "Approved", tone: "blue" },
  { id: "ordered", label: "Ordered", tone: "violet" },
  { id: "received", label: "Received", tone: "green" },
  { id: "rejected", label: "Rejected", tone: "red" },
  { id: "cancelled", label: "Cancelled", tone: "gray" },
];

export const SPONSOR_STATUSES: { id: SponsorStatus; label: string; tone: Tone }[] = [
  { id: "prospect", label: "Prospect", tone: "gray" },
  { id: "contacted", label: "Contacted", tone: "blue" },
  { id: "negotiating", label: "Negotiating", tone: "amber" },
  { id: "committed", label: "Committed", tone: "violet" },
  { id: "active", label: "Active", tone: "green" },
  { id: "declined", label: "Declined", tone: "red" },
];

export type Tone = "gray" | "blue" | "amber" | "green" | "red" | "violet";

export const ROLE_LABEL = { head: "Head", cohead: "Subhead", member: "Member", pr: "PR" } as const;

export const DIVISIONS = [
  { id: "rov", label: "ROV team", short: "ROV", color: "#3E63DD" },
  { id: "tis", label: "Tech in Schools", short: "TIS", color: "#12A594" },
  { id: "industry", label: "Industry", short: "Industry", color: "#0D74CE" },
  { id: "shared", label: "Media", short: "Media", color: "#D6409F" },
  { id: "general", label: "General", short: "General", color: "#8D8A86" },
] as const;
export const divisionLabel = (d: string | null | undefined) => DIVISIONS.find((x) => x.id === d)?.label ?? "General";
export const divisionColor = (d: string | null | undefined) => DIVISIONS.find((x) => x.id === d)?.color ?? "#8D8A86";

export const SESSION_STATUSES = [
  { id: "scheduled", label: "Scheduled", tone: "blue" },
  { id: "delivered", label: "Delivered", tone: "green" },
  { id: "postponed", label: "Postponed", tone: "amber" },
  { id: "cancelled", label: "Cancelled", tone: "gray" },
] as const;

export const BILLING_TYPES = [
  { id: "per_session", label: "Fixed amount per session", rateLabel: "Per session" },
  { id: "per_student_session", label: "Per student, per session", rateLabel: "Per student per session" },
  { id: "per_term", label: "Per term (manual billing)", rateLabel: "Per term" },
  { id: "fixed", label: "Fixed contract (manual billing)", rateLabel: "Contract total" },
  { id: "custom", label: "Custom (manual billing)", rateLabel: "Reference amount" },
] as const;

export const RECEIVABLE_STATUSES = [
  { id: "expected", label: "Expected", tone: "gray" },
  { id: "invoiced", label: "Invoiced", tone: "amber" },
  { id: "received", label: "Received", tone: "green" },
  { id: "cancelled", label: "Cancelled", tone: "gray" },
] as const;

export const NOTE_KINDS = [
  { id: "site_visit", label: "Site visit" },
  { id: "meeting", label: "Meeting" },
  { id: "requirement", label: "Requirement" },
  { id: "decision", label: "Decision" },
  { id: "note", label: "Note" },
] as const;

export const DEVICE_STATUSES = [
  { id: "planned", label: "Planned", tone: "gray" },
  { id: "installed", label: "Installed", tone: "green" },
  { id: "needs_service", label: "Needs service", tone: "amber" },
  { id: "retired", label: "Retired", tone: "gray" },
] as const;

export const IDEA_STATUSES = [
  { id: "open", label: "Open", tone: "gray" },
  { id: "shortlisted", label: "Shortlisted", tone: "blue" },
  { id: "selected", label: "Selected", tone: "green" },
  { id: "rejected", label: "Rejected", tone: "red" },
] as const;
