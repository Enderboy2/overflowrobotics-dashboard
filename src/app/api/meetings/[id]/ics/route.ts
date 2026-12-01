import { eq } from "drizzle-orm";
import { getMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { buildIcs } from "@/lib/notify/ics";
import { meetingEnd } from "@/lib/notify/meetings";
import { appUrl } from "@/lib/url";

/** "Add to calendar" download for one meeting. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getMe();
  if (!me) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [m] = await db.select().from(s.events).where(eq(s.events.id, id));
  if (!m) return new Response("Not found", { status: 404 });
  const [org] = m.createdBy ? await db.select({ name: s.users.name, email: s.users.email }).from(s.users).where(eq(s.users.id, m.createdBy)) : [];
  const url = `${appUrl()}/meetings/${m.id}`;
  const ics = buildIcs({
    uid: m.id,
    sequence: m.sequence,
    method: "PUBLISH",
    start: m.startsAt,
    end: meetingEnd(m),
    allDay: m.allDay,
    title: m.title,
    description: [m.agenda, m.meetingUrl ? `Join: ${m.meetingUrl}` : null, `Details: ${url}`].filter(Boolean).join("\n\n"),
    location: m.meetingUrl ?? m.location ?? undefined,
    url: m.meetingUrl ?? url,
    organizer: org ?? { name: "Overflow Robotics", email: "overflowrobotics@gmail.com" },
    attendees: [],
  });
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${m.title.replace(/[^\w -]/g, "").slice(0, 60) || "meeting"}.ics"` } });
}
