import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { getIndustryData } from "@/lib/industry-data";
import { inDivision, isFinance } from "@/lib/perm";
import { IndustryProvider } from "@/components/industry";

export default async function IndustryLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  if (!inDivision(me, "industry") && !isFinance(me)) redirect("/");
  const data = await getIndustryData();
  return <IndustryProvider data={data}>{children}</IndustryProvider>;
}
