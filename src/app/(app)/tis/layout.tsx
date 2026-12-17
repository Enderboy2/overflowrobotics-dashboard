import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { getTisData } from "@/lib/tis-data";
import { inDivision, isFinance, isPR, managesDivision } from "@/lib/perm";
import { PageHeader, Tabs } from "@/components/ui";
import { TisProvider } from "@/components/tis";

export default async function TisLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  if (!inDivision(me, "tis") && !isFinance(me) && !managesDivision(me, "shared")) redirect("/");
  const data = await getTisData();
  const manager = managesDivision(me, "tis");
  return (
    <TisProvider data={data}>
      <PageHeader title="Tech in Schools" />
      <Tabs
        items={[
          { href: "/tis", label: "Overview", exact: true },
          { href: "/tis/schedule", label: "Schedule" },
          { href: "/tis/schools", label: "Schools" },
          ...(isPR(me) || isFinance(me) ? [{ href: "/tis/partners", label: "Partnerships" }] : []),
          { href: "/tis/curriculum", label: "Curriculum" },
          { href: "/tis/payroll", label: isFinance(me) || manager ? "Payroll" : "My earnings" },
          ...(manager || data.staff.some((x) => x.userId === me.id && x.role === "lead") ? [{ href: "/tis/certificates", label: "Certificates" }] : []),
        ]}
      />
      {children}
    </TisProvider>
  );
}
