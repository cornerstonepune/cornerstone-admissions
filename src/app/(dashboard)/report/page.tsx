import { redirect } from "next/navigation";

// ADR 0052: the report is part of the one Insights page (/dashboard); old links land there.
export default function ReportPage() {
  redirect("/dashboard");
}
