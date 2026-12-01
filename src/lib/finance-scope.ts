import "server-only";
import { isFinance, managedSubteams, moneyDivisions, type Me } from "./perm";

/** Finance sees everything; heads see their division's money (and their unit's expenses); everyone sees what they paid. */
export function txVisible(me: Me) {
  if (isFinance(me)) return () => true;
  const mine = new Set(managedSubteams(me));
  const divs = moneyDivisions(me) as string[];
  return (t: { type: string; subteamId: string | null; paidBy: string | null; division: string }) =>
    divs.includes(t.division) || (t.type === "expense" && !!t.subteamId && mine.has(t.subteamId)) || t.paidBy === me.id;
}

export function requestVisible(me: Me) {
  if (isFinance(me)) return () => true;
  const mine = new Set(managedSubteams(me));
  return (r: { subteamId: string; requestedBy: string | null }) => mine.has(r.subteamId) || r.requestedBy === me.id;
}

export function divisionVisible(me: Me) {
  if (isFinance(me)) return () => true;
  const divs = moneyDivisions(me) as string[];
  return (d: string) => divs.includes(d);
}
