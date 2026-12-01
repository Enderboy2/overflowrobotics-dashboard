"use client";

import Link from "next/link";
import { format, isToday, isTomorrow, parseISO } from "date-fns";
import { Badge } from "@/components/ui";
import { JoinButton } from "@/components/meetings";
import type { MeetingRow } from "@/lib/meetings-data";

export function MeetingMiniList({ meetings, meId }: { meetings: MeetingRow[]; meId: string }) {
  if (!meetings.length) return <p className="px-4 py-6 text-center text-[13px] text-subtle">No meetings coming up.</p>;
  return (
    <ul className="divide-y divide-line">
      {meetings.map((m) => {
        const d = parseISO(m.startsAt);
        const mine = m.attendees.find((a) => a.userId === meId);
        return (
          <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
            <Link href={`/meetings/${m.id}`} className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{m.title}</span>
              <span className="block text-xs text-muted">
                {isToday(d) ? "Today" : isTomorrow(d) ? "Tomorrow" : format(d, "EEE, MMM d")} · {format(d, "HH:mm")}
              </span>
            </Link>
            {mine?.rsvp === "pending" && m.createdBy !== meId && <Badge tone="violet">RSVP</Badge>}
            <JoinButton m={m} size="sm" />
          </li>
        );
      })}
    </ul>
  );
}
