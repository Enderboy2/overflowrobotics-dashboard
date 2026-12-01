import { and, count, eq, gt, isNull } from "drizzle-orm";
import { after } from "next/server";
import { requireMe } from "@/lib/auth";
import { processDueReminders } from "@/lib/notify/meetings";
import { getDirectory, getRunningTimer } from "@/lib/data";
import { getSettings } from "@/lib/settings";
import { getDb, schema as s } from "@/db";
import { AppProvider } from "@/components/app-context";
import { Shell } from "@/components/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  // Backup trigger for meeting reminders: any page load checks (at most once a minute per server).
  after(() => processDueReminders({ throttleMs: 60_000 }).catch((e) => console.error("reminders", e)));
  const db = await getDb();
  const [dir, settings, timer, [{ unread }]] = await Promise.all([
    getDirectory(),
    getSettings(),
    getRunningTimer(me.id),
    db
      .select({ unread: count() })
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, me.id), isNull(s.notifications.readAt))),
  ]);
  const [{ invites }] = await db
    .select({ invites: count() })
    .from(s.eventAttendees)
    .innerJoin(s.events, eq(s.events.id, s.eventAttendees.eventId))
    .where(and(eq(s.eventAttendees.userId, me.id), eq(s.eventAttendees.rsvp, "pending"), eq(s.events.cancelled, false), gt(s.events.startsAt, new Date())));
  return (
    <AppProvider me={me} dir={dir} settings={settings}>
      <Shell unread={unread} timer={timer} invites={invites}>
        {children}
      </Shell>
    </AppProvider>
  );
}
