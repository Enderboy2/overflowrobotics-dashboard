/**
 * Runs once when the server starts. Server-rendered dates and times use the team's time zone,
 * so they match what people see in their browsers (Vercel servers run in UTC otherwise).
 */
export function register() {
  process.env.TZ = process.env.APP_TIME_ZONE || "Africa/Cairo";
}
