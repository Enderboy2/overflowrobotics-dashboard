import { processDueReminders } from "@/lib/notify/meetings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called every few minutes by the GitHub Actions schedule (and opportunistically by page loads). Idempotent. */
export async function GET() {
  const r = await processDueReminders();
  return Response.json({ ok: true, ...r });
}
