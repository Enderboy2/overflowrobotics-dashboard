"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema as s } from "@/db";
import { actor } from "@/lib/auth";
import { safe } from "@/lib/safe";
import { getVapid, sendPush } from "@/lib/notify/push";

export async function pushPublicKey() {
  return safe(async () => {
    await actor();
    return (await getVapid()).publicKey;
  });
}

const Sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }), device: z.string().max(200).optional() });

export async function savePushSubscription(input: z.input<typeof Sub>) {
  return safe(async () => {
    const me = await actor();
    const v = Sub.parse(input);
    const db = await getDb();
    await db
      .insert(s.pushSubscriptions)
      .values({ userId: me.id, endpoint: v.endpoint, p256dh: v.keys.p256dh, auth: v.keys.auth, device: v.device ?? null })
      .onConflictDoUpdate({ target: s.pushSubscriptions.endpoint, set: { userId: me.id, p256dh: v.keys.p256dh, auth: v.keys.auth, device: v.device ?? null } });
  });
}

export async function removePushSubscription(endpoint: string) {
  return safe(async () => {
    await actor();
    const db = await getDb();
    await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpoint, endpoint));
  });
}

export async function testPush() {
  return safe(async () => {
    const me = await actor();
    await sendPush([me.id], { title: "Notifications are on", body: "You'll get meeting reminders, assignments and mentions here.", url: "/settings" });
  });
}

export async function setEmailMeetings(on: boolean) {
  return safe(async () => {
    const me = await actor();
    const db = await getDb();
    await db.update(s.users).set({ emailMeetings: on }).where(eq(s.users.id, me.id));
  });
}
