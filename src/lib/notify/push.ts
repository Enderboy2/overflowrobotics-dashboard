import "server-only";
import webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { getSecret, setSecret } from "@/lib/settings";

type Vapid = { publicKey: string; privateKey: string };

/** VAPID keys are generated once and kept in the database, so no environment setup is needed. */
export async function getVapid(): Promise<Vapid> {
  const existing = await getSecret<Vapid>("vapid");
  if (existing?.publicKey) return existing;
  const keys = webpush.generateVAPIDKeys();
  await setSecret("vapid", keys);
  return keys;
}

export type PushPayload = { title: string; body?: string; url?: string; tag?: string };

export async function sendPush(userIds: string[], payload: PushPayload) {
  if (!userIds.length) return;
  const db = await getDb();
  const subs = await db.select().from(s.pushSubscriptions).where(inArray(s.pushSubscriptions.userId, userIds));
  if (!subs.length) return;
  const vapid = await getVapid();
  webpush.setVapidDetails("mailto:overflowrobotics@gmail.com", vapid.publicKey, vapid.privateKey);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 12 });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // the browser unsubscribed or the subscription expired
        if (code === 404 || code === 410) await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, sub.id));
        else console.error("push failed", code, (e as Error).message);
      }
    }),
  );
}
