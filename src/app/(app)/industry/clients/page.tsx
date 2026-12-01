import { PageHeader, Tabs } from "@/components/ui";
import { ClientsClient } from "./client";

export const metadata = { title: "Clients" };

export default function Page() {
  return (
    <>
      <PageHeader title="Industry" />
      <Tabs items={[{ href: "/industry", label: "Projects", exact: true }, { href: "/industry/clients", label: "Clients" }]} />
      <ClientsClient />
    </>
  );
}
