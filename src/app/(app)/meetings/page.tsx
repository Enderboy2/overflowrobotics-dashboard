import { requireMe } from "@/lib/auth";
import { getMeetings } from "@/lib/meetings-data";
import { PageHeader } from "@/components/ui";
import { MeetingsClient } from "./client";

export const metadata = { title: "Meetings" };

export default async function Page() {
  const me = await requireMe();
  const meetings = await getMeetings(me);
  return (
    <>
      <PageHeader title="Meetings" />
      <MeetingsClient meetings={meetings} />
    </>
  );
}
