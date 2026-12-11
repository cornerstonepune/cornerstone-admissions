import { ReportScreen } from "@/admissions/components/report";
import { SectionTabs } from "@/admissions/components/section-tabs";

export default function ReportPage() {
  return (
    <>
      <SectionTabs set="insights" />
      <ReportScreen />
    </>
  );
}
