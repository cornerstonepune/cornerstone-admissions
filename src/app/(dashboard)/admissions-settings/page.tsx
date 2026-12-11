import { SettingsScreen } from "@/admissions/components/settings/settings-screen";
import { SectionTabs } from "@/admissions/components/section-tabs";

export default function AdmissionsSettingsPage() {
  return (
    <>
      <SectionTabs set="settings" />
      <SettingsScreen />
    </>
  );
}
