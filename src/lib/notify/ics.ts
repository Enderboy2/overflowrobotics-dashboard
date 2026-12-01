/** Minimal iCalendar (RFC 5545) invite so meetings land in Google Calendar / Outlook / Apple Calendar. */
const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line: string) => (line.length <= 74 ? line : line.match(/.{1,74}/g)!.join("\r\n "));

export function buildIcs(e: {
  uid: string;
  sequence: number;
  method: "REQUEST" | "CANCEL" | "PUBLISH";
  start: Date;
  end: Date;
  allDay?: boolean;
  title: string;
  description?: string;
  location?: string;
  url?: string;
  organizer: { name: string; email: string };
  attendees: { name: string; email: string }[];
}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Overflow Robotics//Dashboard//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${e.method}`,
    "BEGIN:VEVENT",
    `UID:${e.uid}@overflowrobotics.com`,
    `SEQUENCE:${e.sequence}`,
    `DTSTAMP:${fmt(new Date())}`,
    e.allDay ? `DTSTART;VALUE=DATE:${fmt(e.start).slice(0, 8)}` : `DTSTART:${fmt(e.start)}`,
    e.allDay ? `DTEND;VALUE=DATE:${fmt(new Date(e.start.getTime() + 864e5)).slice(0, 8)}` : `DTEND:${fmt(e.end)}`,
    `SUMMARY:${esc(e.title)}`,
    e.description ? `DESCRIPTION:${esc(e.description)}` : "",
    e.location ? `LOCATION:${esc(e.location)}` : "",
    e.url ? `URL:${e.url}` : "",
    `ORGANIZER;CN=${esc(e.organizer.name)}:mailto:${e.organizer.email}`,
    ...e.attendees.map((a) => `ATTENDEE;CN=${esc(a.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${a.email}`),
    `STATUS:${e.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Link that opens Google Calendar's "add event" screen prefilled. */
export function googleCalendarUrl(e: { title: string; start: Date; end: Date; details?: string; location?: string }) {
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${fmt(e.start)}/${fmt(e.end)}`, details: e.details ?? "", location: e.location ?? "" });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
