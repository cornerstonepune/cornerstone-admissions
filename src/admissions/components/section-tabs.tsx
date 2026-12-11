"use client";

// The tabs over a menu door's pages (ADR 0050, the console's /fees pattern): one rail door, the pages behind it as tabs
// at the top. Insights = This week (dashboard) + By period (report); Settings = Admissions, Flows, Rules, Account.
import NextLink from "next/link";
import { usePathname } from "next/navigation";

export const SECTION_TABS = {
  insights: [
    { href: "/dashboard", label: "This week" },
    { href: "/report", label: "By period" },
  ],
  settings: [
    { href: "/admissions-settings", label: "Admissions" },
    { href: "/flows", label: "Flows" },
    { href: "/automations", label: "Rules" },
    { href: "/settings", label: "Account" },
  ],
} as const;

export function SectionTabs({ set }: { set: keyof typeof SECTION_TABS }) {
  const pathname = usePathname();
  return (
    <nav aria-label={set === "insights" ? "Insights" : "Settings"} className="b-tabs">
      {SECTION_TABS[set].map((t) => (
        <NextLink key={t.href} href={t.href} aria-current={pathname === t.href ? "page" : undefined}>
          {t.label}
        </NextLink>
      ))}
    </nav>
  );
}
