import "server-only";
import type { DB } from "@/db";
import { schema as s } from "@/db";
import { after } from "next/server";
import { sendPush, type PushPayload } from "@/lib/notify/push";

export async function log(db: DB, actorId: string, entity: string, entityId: string, action: string, detail?: Record<string, unknown>) {
  await db.insert(s.activity).values({ actorId, entity, entityId, action, detail });
}

export async function notify(
  db: DB,
  actorId: string,
  userIds: (string | null | undefined)[],
  n: { title: string; body?: string; href?: string },
) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x && x !== actorId))];
  if (!ids.length) return;
  await db.insert(s.notifications).values(ids.map((userId) => ({ userId, actorId, ...n })));
  await pushLater(ids, { title: n.title, body: n.body, url: n.href ?? "/inbox" });
}

/** Sends phone/desktop push after the response is sent, so actions stay fast. */
export async function pushLater(userIds: string[], payload: PushPayload) {
  const job = () => sendPush(userIds, payload).catch((e) => console.error("push", e));
  try {
    after(job);
  } catch {
    await job(); // outside a request (scripts, nested background work)
  }
}
