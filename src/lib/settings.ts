import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { DEFAULT_SETTINGS } from "@/db/seed";

export type Settings = typeof DEFAULT_SETTINGS;

export const getSettings = cache(async (): Promise<Settings> => {
  const db = await getDb();
  const rows = await db.select().from(s.settings);
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  // Only public keys: secrets like SMTP and push keys live in the same table and must never reach the browser.
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
  return out as Settings;
});

/** Server-only settings (secrets). Never pass these to client components. */
export async function getSecret<T>(key: "smtp" | "vapid"): Promise<T | null> {
  const db = await getDb();
  const [row] = await db.select().from(s.settings).where(eq(s.settings.key, key));
  return (row?.value as T) ?? null;
}

export async function setSecret(key: "smtp" | "vapid", value: unknown) {
  const db = await getDb();
  await db.insert(s.settings).values({ key, value }).onConflictDoUpdate({ target: s.settings.key, set: { value } });
}
