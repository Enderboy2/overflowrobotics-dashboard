import { desc } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { CertificatesClient } from "./client";

export const metadata = { title: "Certificates" };

export default async function Page() {
  const db = await getDb();
  const rows = await db
    .select({ id: s.certificates.id, code: s.certificates.code, title: s.certificates.title, schoolId: s.certificates.schoolId, classId: s.certificates.classId, issuedOn: s.certificates.issuedOn, issuedBy: s.certificates.issuedBy, revoked: s.certificates.revoked, revokedReason: s.certificates.revokedReason })
    .from(s.certificates)
    .orderBy(desc(s.certificates.createdAt))
    .limit(2000);
  return <CertificatesClient issued={rows} />;
}
