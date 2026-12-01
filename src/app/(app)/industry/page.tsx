import { PageHeader, Tabs } from "@/components/ui";
import { PipelineClient } from "./pipeline";

export const metadata = { title: "Industry" };

export default function Page() {
  return (
    <>
      <PageHeader title="Industry" />
      <Tabs items={[{ href: "/industry", label: "Projects", exact: true }, { href: "/industry/clients", label: "Clients" }]} />
      <PipelineClient />
    </>
  );
}
