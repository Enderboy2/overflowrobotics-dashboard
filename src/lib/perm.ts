import type { Division, ExecRole, SubteamRole } from "@/db/schema";

export type Me = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  exec: ExecRole | null;
  financeAccess: boolean;
  title: string | null;
  mustChangePassword: boolean;
  memberships: { subteamId: string; role: SubteamRole; division: Division; title: string | null }[];
};

export const EXEC_LABEL: Record<ExecRole, string> = { ceo: "CEO", cfo: "CFO", operations: "Operations" };

/** CEO, CFO, Operations and site admins can manage everything. */
export const isExec = (me: Me) => me.isAdmin || !!me.exec;

export const manages = (me: Me, subteamId: string | null | undefined) =>
  isExec(me) || (!!subteamId && me.memberships.some((m) => m.subteamId === subteamId && m.role !== "member"));

export const isLead = (me: Me) => isExec(me) || me.memberships.some((m) => m.role !== "member");

export const managedSubteams = (me: Me) => me.memberships.filter((m) => m.role !== "member").map((m) => m.subteamId);

export const inDivision = (me: Me, d: Division) => isExec(me) || me.memberships.some((m) => m.division === d);

/** Head or subhead of any unit in a division (e.g. TIS head, Industry head). */
export const managesDivision = (me: Me, d: Division) => isExec(me) || me.memberships.some((m) => m.division === d && m.role !== "member");

export const canEditTask = (me: Me, t: { subteamId: string; createdBy: string | null }) => manages(me, t.subteamId) || t.createdBy === me.id;

export const canWorkOnTask = (me: Me, t: { subteamId: string; createdBy: string | null }, assigneeIds: string[]) =>
  canEditTask(me, t) || assigneeIds.includes(me.id);

/** Full money visibility. */
export const isFinance = (me: Me) => isExec(me) || me.financeAccess;

/** Final approval of purchase requests: CEO, CFO, Operations. */
export const canApproveFinal = (me: Me) => isExec(me);

/** Can see the finance section beyond their own requests. */
export const seesFinance = (me: Me) => isFinance(me) || isLead(me);

/** Divisions whose money this person may see. */
export const moneyDivisions = (me: Me): Division[] | "all" =>
  isFinance(me) ? "all" : [...new Set(me.memberships.filter((m) => m.role !== "member").map((m) => m.division))];
