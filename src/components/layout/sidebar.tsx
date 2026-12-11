"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { useAuth } from "@/hooks/use-auth";
import { canEditSettings } from "@/lib/auth/roles";
import { Icon, type IconName } from "@/admissions/components/icons";

// The Cornerstone sidebar (S-frame, ADR 0014 §3, ADR 0048): three groups of doors. From 701 px it is the console's steady
// rail beside the page: each door an icon over its short word, groups split by a line, the current page lit with the
// action-soft fill and aria-current="page". It never slides over the page (ADR 0045's hover menu read as a broken overlap on
// the white ground). At 700 px or less it is a drawer, a modal opened by the bar's Menu button, with the full words.
// Hidden in v1: Broadcasts, AI Agents. The Set up group shows only to owners and admins: agents have nothing to change there.
type Door = { href: string; label: string; icon: IconName; counted?: boolean; short?: string };

export const MENU: readonly { group: string; doors: readonly Door[] }[] = [
  {
    group: "Daily work",
    doors: [
      { href: "/today", label: "Today", icon: "today" },
      { href: "/calendar", label: "Calendar", icon: "calendar" },
      { href: "/inbox", label: "Inbox", icon: "inbox" },
      { href: "/pipelines", label: "Pipeline", icon: "pipeline" },
      { href: "/contacts", label: "Parents", icon: "parents" },
      { href: "/notifications", label: "Notifications", icon: "notifications", counted: true, short: "Alerts" },
    ],
  },
  {
    group: "Oversight",
    doors: [
      { href: "/report", label: "Report", icon: "report" },
      { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
    ],
  },
  {
    group: "Set up",
    doors: [
      { href: "/admissions-settings", label: "Admissions settings", icon: "admissions-settings", short: "Admissions" },
      { href: "/flows", label: "Flows", icon: "flows" },
      { href: "/automations", label: "Automations", icon: "automations", short: "Rules" },
      { href: "/settings", label: "Account settings", icon: "setup", short: "Account" },
    ],
  },
];

interface SidebarProps {
  /** The phone drawer, opened by the bar's Menu button. Never true from 701 px (the button is hidden there). */
  open?: boolean;
  onClose?: () => void;
}

export function Sidebar({ open = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const unread = useUnreadNotifications();
  const { accountRole } = useAuth();
  const groups = MENU.filter((g) => g.group !== "Set up" || (accountRole && canEditSettings(accountRole)));
  const closeRef = useRef<HTMLButtonElement>(null);

  // A picked door closes the drawer: it was opened to navigate.
  useEffect(() => {
    onClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // The drawer is a modal: focus moves in, Escape closes, the page behind does not scroll, and focus returns on close.
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      back?.focus();
    };
  }, [open, onClose]);

  return (
    <>
      {open ? (
        <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 bg-[var(--menu)] opacity-60 wide:hidden" />
      ) : null}
      {/* wide: a steady rail that takes its own room beside the page */}
      <div data-menu-strip className="relative z-30 shrink-0 max-wide:contents wide:w-[calc(var(--space-7)+var(--space-6)+var(--space-1))] wide:border-r wide:border-[var(--line)] wide:bg-[var(--menu)]">
        <div
          role={open ? "dialog" : undefined}
          aria-modal={open || undefined}
          aria-label={open ? "Menu" : undefined}
          data-menu
          className={cn(
            "flex flex-col overflow-y-auto bg-[var(--menu)] text-[var(--menu-ink)]",
            // phone: a drawer from the left, drawn only while open
            "max-wide:fixed max-wide:inset-y-0 max-wide:left-0 max-wide:z-40 max-wide:w-[calc(var(--space-7)*2.5)] max-wide:shadow-[var(--shadow-pop)]",
            !open && "max-wide:hidden",
            "wide:h-full wide:w-full",
          )}
        >
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="m-[var(--space-2)] mb-0 inline-flex min-h-[var(--tap)] items-center gap-[var(--space-2)] self-start rounded-[var(--radius-control)] px-[var(--space-2)] text-label font-semibold hover:bg-[var(--menu-hover)] wide:hidden"
          >
            <Icon name="close" />
            Close menu
          </button>
          <nav aria-label="Sections" className="grid flex-1 content-start gap-[var(--space-0)] px-[var(--space-2)] py-[var(--space-2)] wide:px-[var(--space-1)]">
            {groups.map(({ group, doors }) => (
              <div key={group} className="grid gap-[var(--space-0)] wide:border-t wide:border-[var(--line)] wide:pt-[var(--space-1)] wide:first:border-t-0 wide:first:pt-0">
                <h2 className="mt-[var(--space-2)] mb-[var(--space-0)] px-[var(--space-2)] text-eyebrow font-semibold uppercase text-[var(--menu-ink-muted)] first:mt-0 wide:sr-only">
                  {group}
                </h2>
                {doors.map((d) => {
                  const on = pathname === d.href || pathname.startsWith(d.href + "/");
                  const count = d.counted && unread > 0 ? (unread > 9 ? "9+" : String(unread)) : null;
                  return (
                    <NextLink
                      key={d.href}
                      href={d.href}
                      aria-current={on ? "page" : undefined}
                      aria-label={d.label}
                      aria-describedby={count ? `count-${d.icon}` : undefined}
                      className={cn(
                        // phone: a row with the full word; from 701 px: the rail's icon over its short word
                        "relative flex min-h-[var(--tap)] items-center gap-[var(--space-2)] rounded-[var(--radius-control)] px-[var(--space-2)] text-label font-semibold no-underline wide:flex-col wide:justify-center wide:gap-[var(--space-0)] wide:px-0 wide:py-[var(--space-1)] wide:text-[0.75rem] wide:leading-tight",
                        on ? "bg-[var(--action-soft)] text-[var(--action-soft-ink)]" : "text-[var(--menu-ink)] hover:bg-[var(--menu-hover)]",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-[var(--space-3)] shrink-0 place-items-center rounded-[var(--radius-control)] wide:size-[var(--space-4)]",
                          on ? "bg-[var(--action)] text-[var(--action-ink)]" : "bg-[var(--menu-hover)] wide:bg-transparent",
                        )}
                      >
                        <Icon name={d.icon} size={18} />
                      </span>
                      {d.short ? (
                        <>
                          <span className="min-w-0 flex-1 truncate wide:hidden">{d.label}</span>
                          <span aria-hidden className="max-w-full truncate max-wide:hidden">{d.short}</span>
                        </>
                      ) : (
                        <span className="min-w-0 max-w-full flex-1 truncate wide:flex-none">{d.label}</span>
                      )}
                      {count ? (
                        <b id={`count-${d.icon}`} className="rounded-[var(--radius-pill)] wide:absolute wide:right-[var(--space-1)] wide:top-[var(--space-0)] bg-[var(--action)] px-[var(--space-1)] text-caption text-[var(--action-ink)] tabular-nums">
                          {count}
                          <span className="sr-only"> unread</span>
                        </b>
                      ) : null}
                    </NextLink>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>
      </div>
    </>
  );
}
