import { verifyCertificate } from "@/lib/actions/tis";
import { VerifyClient } from "../client";

export const metadata = { title: "Verify a certificate", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const result = await verifyCertificate(decodeURIComponent(code));
  return <VerifyClient code={decodeURIComponent(code).toUpperCase()} initial={result} />;
}
