import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb, schema as s } from "@/db";
import { getTaskRows } from "@/lib/data";
import { ProjectWorkspace } from "./client";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return { title: "Project" };
  const db = await getDb();
  const [p] = await db.select({ name: s.projects.name }).from(s.projects).where(eq(s.projects.id, id));
  return { title: p?.name ?? "Project" };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [tasks, requests] = await Promise.all([
    getTaskRows(),
    db.select({ id: s.purchaseRequests.id, number: s.purchaseRequests.number, title: s.purchaseRequests.title, status: s.purchaseRequests.status, total: s.purchaseRequests.total }).from(s.purchaseRequests).where(eq(s.purchaseRequests.projectId, id)),
  ]);
  return <ProjectWorkspace id={id} tasks={tasks} requests={requests} />;
}
