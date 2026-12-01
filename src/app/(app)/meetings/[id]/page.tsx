import { notFound } from "next/navigation";
import { eq, ilike } from "drizzle-orm";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { getMeetings } from "@/lib/meetings-data";
import { googleCalendarUrl } from "@/lib/notify/ics";
import { appUrl } from "@/lib/url";
import { MeetingClient } from "./client";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return { title: "Meeting" };
  const db = await getDb();
  const [m] = await db.select({ title: s.events.title }).from(s.events).where(eq(s.events.id, id));
  return { title: m?.title ?? "Meeting" };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [m] = await getMeetings(me, [id]);
  if (!m) notFound();
  const db = await getDb();
  const actionItems = await db
    .select({ id: s.tasks.id, number: s.tasks.number, title: s.tasks.title, status: s.tasks.status, subteamId: s.tasks.subteamId })
    .from(s.tasks)
    .where(ilike(s.tasks.description, `%/meetings/${id}%`));
  const end = m.endsAt ? new Date(m.endsAt) : new Date(new Date(m.startsAt).getTime() + 3600e3);
  const gcal = googleCalendarUrl({ title: m.title, start: new Date(m.startsAt), end, details: [m.meetingUrl ? `Join: ${m.meetingUrl}` : "", `${appUrl()}/meetings/${id}`].join("\n"), location: m.meetingUrl ?? m.location ?? undefined });
  return <MeetingClient m={m} actionItems={actionItems} gcal={gcal} />;
}
