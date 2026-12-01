/** Public base URL for links in emails and push notifications. */
export function appUrl() {
  const raw = process.env.APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "localhost:3000";
  return (raw.startsWith("http") ? raw : raw.startsWith("localhost") ? `http://${raw}` : `https://${raw}`).replace(/\/$/, "");
}
