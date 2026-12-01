import { redirect } from "next/navigation";
import { asc, desc } from "drizzle-orm";
import { getSmtp } from "@/lib/notify/mail";
import { requireMe } from "@/lib/auth";
import { getDb, schema as s } from "@/db";
import { getActivity } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui";
import { AdminClient } from "./client";
import { isExec } from "@/lib/perm";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const me = await requireMe();
  if (!isExec(me)) redirect("/");
  const db = await getDb();
  const [users, settings, activity] = await Promise.all([
    db
      .select({ id: s.users.id, name: s.users.name, email: s.users.email, title: s.users.title, isAdmin: s.users.isAdmin, exec: s.users.exec, hourlyRate: s.users.hourlyRate, financeAccess: s.users.financeAccess, active: s.users.active, lastSeenAt: s.users.lastSeenAt, mustChangePassword: s.users.mustChangePassword })
      .from(s.users)
      .orderBy(asc(s.users.name)),
    getSettings(),
    getActivity({ limit: 300 }),
  ]);
  const smtp = await getSmtp();
  const emailLog = await db.select().from(s.emailLog).orderBy(desc(s.emailLog.createdAt)).limit(40);
  return (
    <>
      <PageHeader title="Admin" />
      <AdminClient users={users.map((u) => ({ ...u, lastSeenAt: u.lastSeenAt?.toISOString() ?? null }))} settings={settings}
        activity={activity}
        smtp={smtp ? { host: smtp.host, port: smtp.port, secure: smtp.secure, user: smtp.user, fromName: smtp.fromName, fromEmail: smtp.fromEmail, hasPassword: !!smtp.pass } : null}
        emailLog={emailLog.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() }))}
      />
    </>
  );
}
