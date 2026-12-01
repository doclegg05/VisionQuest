"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { usePathname, useRouter } from "next/navigation";
import { getRoleHomePath, getRoleSettingsPath } from "@/lib/role-home";
import { isCoordinatorRole } from "@/lib/org-roles";
import { type NavPhase, type NavItem } from "@/lib/nav-progression";
import { getVisibleNavItems, getVisibleSecondaryNavItems } from "@/lib/nav-items";
import {
  Users,
  Buildings,
  Gear,
  Wrench,
  ChatCircle,
  DotsThreeOutline,
  UserCircle,
  SignOut,
  Books,
  Handshake,
  WarningCircle,
  ChartBar,
} from "@phosphor-icons/react";
import { ThemeToggle } from "./ThemeToggle";
import BrandLockup from "./BrandLockup";
import { LogoPlate } from "./LogoPlate";
import NotificationBell from "./NotificationBell";
import { SageMiniChat } from "@/components/chat/SageMiniChat";

export const STAFF_ITEMS: NavItem[] = [
  { href: "/teacher", label: "Students & Classes", icon: Users, phase: 1 },
  { href: "/teacher/classes", label: "Classes", icon: Buildings, phase: 1 },
  { href: "/teacher/library", label: "Library", icon: Books, phase: 1 },
  { href: "/teacher/connect", label: "Connect", icon: Handshake, phase: 1 },
  { href: "/teacher/manage", label: "Program Setup", icon: Gear, phase: 1 },
  {
    href: "/teacher/failed-extractions",
    label: "AI Review",
    icon: WarningCircle,
    phase: 1,
  },
  { href: "/teacher/chat", label: "Sage", icon: ChatCircle, phase: 1 },
];

export const COORDINATOR_ITEMS: NavItem[] = [
  { href: "/coordinator", label: "Coordinator", icon: Buildings, phase: 1 },
  // Owner decision, 2026-11-06: both coordinator roles may use Sage chat.
  { href: "/coordinator/chat", label: "Sage", icon: ChatCircle, phase: 1 },
];

/**
 * Admin-only sidebar entries. Exported so a test can pin which surfaces are
 * admin-only: the benchmark dashboard 404s for a teacher who types its URL,
 * and this list is the only place it is ever advertised.
 */
export const ADMIN_ITEMS: NavItem[] = [
  { href: "/admin/chat", label: "Sage", icon: ChatCircle, phase: 1 },
  { href: "/admin", label: "Admin", icon: Wrench, phase: 1 },
  { href: "/admin/library", label: "Library", icon: Books, phase: 1 },
  { href: "/teacher/admin/benchmarks", label: "Benchmarks", icon: ChartBar, phase: 1 },
];

/**
 * Admin sidebar: admin-only entries first, then the roster, coordinator and
 * staff entries the admin also uses. Admin has its own Sage (/admin/chat) and
 * Library (/admin/library), so the teacher copies are dropped, and an href
 * shared by two lists appears once. The roster entry is named explicitly
 * because COORDINATOR_ITEMS no longer carries it (coordinators cannot open
 * /teacher), and the admin's order must not change with that list.
 */
const ADMIN_ROSTER_ITEM: NavItem = STAFF_ITEMS[0];
export const ADMIN_NAV_ITEMS: NavItem[] = [
  ...ADMIN_ITEMS,
  ADMIN_ROSTER_ITEM,
  // Admin keeps its own Sage (/admin/chat), so the coordinator copy is dropped.
  ...COORDINATOR_ITEMS.filter((item) => item.href !== "/coordinator/chat"),
  ...STAFF_ITEMS.filter((item) => item.href !== "/teacher/chat" && item.href !== "/teacher/library"),
].filter((item, index, all) => all.findIndex((other) => other.href === item.href) === index);

interface NavBarProps {
  studentName: string;
  role: string;
  navPhase?: NavPhase;
  orientationComplete?: boolean;
}

/** Sidebar items for a staff role. Both coordinator roles share the coordinator list. */
export function staffPrimaryNavItemsFor(role: string): NavItem[] {
  if (role === "admin") return ADMIN_NAV_ITEMS;
  if (isCoordinatorRole(role)) return COORDINATOR_ITEMS;
  return STAFF_ITEMS;
}

/**
 * The phone top bar's lockup: both program logos and the VisionQuest wordmark, sized for a
 * 44px row. BrandLockup's smallest size needs about 240px, more than a 375px bar has once the
 * bell and Log out are placed, so the wordmark spilled over the bell. Here the logos are 20px
 * tall, the WVAE plate waits for 360px of width, and the wordmark truncates instead of
 * overflowing if text is enlarged.
 */
function MobileBrandLockup({ href }: { href: string }) {
  return (
    <Link href={href} className="flex min-h-11 min-w-0 max-w-full items-center gap-2">
      <span className="flex shrink-0 items-center gap-1">
        <span className="hidden min-[360px]:inline-flex">
          <LogoPlate>
            <Image src="/wvae-logo.png" alt="WVAE logo" width={34} height={20} className="h-5 w-auto" />
          </LogoPlate>
        </span>
        <LogoPlate>
          <Image src="/spokes-logo.png" alt="SPOKES logo" width={30} height={20} className="h-5 w-auto" />
        </LogoPlate>
      </span>
      <span className="min-w-0">
        <span className="block truncate font-display text-base leading-tight text-[var(--ink-strong)]">
          VisionQuest
        </span>
        <span className="mt-0.5 block truncate text-xs uppercase leading-tight tracking-[0.18em] text-[var(--ink-muted)]">
          Portal
        </span>
      </span>
    </Link>
  );
}

export default function NavBar({ studentName, role, navPhase, orientationComplete }: NavBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [sageMiniOpen, setSageMiniOpen] = useState(false);
  const [sagePendingMessage, setSagePendingMessage] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  // Listen for sage:open events from anywhere in the app
  const handleSageOpen = useCallback((e: Event) => {
    const detail = (e as CustomEvent<{ message: string }>).detail;
    if (detail?.message) {
      setSagePendingMessage(detail.message);
      setSageMiniOpen(true);
    }
  }, []);

  useEffect(() => {
    window.addEventListener("sage:open", handleSageOpen);
    return () => window.removeEventListener("sage:open", handleSageOpen);
  }, [handleSageOpen]);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreDialogRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const homeHref = getRoleHomePath(role);
  const settingsHref = getRoleSettingsPath(role);

  // Primary nav items for the sidebar. Each role's list is the exported
  // constant for that role — not an inline copy. The 2026-09-03 reshuffle
  // inlined four items per role and left STAFF_ITEMS rendering nothing, which
  // silently dropped AI Review (/teacher/failed-extractions) and Classes out of
  // teacher navigation altogether while NavBar.items.test.tsx went on asserting
  // against the orphaned constant. Rendering from the constants keeps the tested
  // list and the displayed list the same list.
  const primaryItems =
    role === "student"
      ? getVisibleNavItems(navPhase ?? 3, orientationComplete)
      : staffPrimaryNavItemsFor(role);

  // Secondary nav items (student only)
  const secondaryItems =
    role === "student" ? getVisibleSecondaryNavItems(navPhase ?? 3, orientationComplete) : [];

  // Mobile bottom bar: 5 slots — Home, Goals, Sage (center FAB), Learning, More
  // "More" sheet contains the rest: Career, Advising, Portfolio, Vision Board, Files, Resources, Settings
  const allStudentItems = [...getVisibleNavItems(navPhase ?? 3, orientationComplete), ...getVisibleSecondaryNavItems(navPhase ?? 3, orientationComplete)];
  const mobileMain = role === "student"
    ? allStudentItems.slice(0, 2) // Home, Goals
    : primaryItems.slice(0, 2);

  const mobileLearningItem = role === "student"
    ? allStudentItems.find(i => i.href === "/learning")
    : primaryItems[2];

  // For student: Career, Advising, Portfolio, Vision Board, Files, Resources (skip Home, Goals, Learning)
  const mobileMore = role === "student"
    ? allStudentItems.filter(i => i.href !== "/dashboard" && i.href !== "/goals" && i.href !== "/learning")
    : primaryItems.slice(3);

  const handleLogout = async () => {
    await fetch("/api/auth/session", { method: "DELETE" });
    router.push("/");
    router.refresh();
  };

  // Click-outside handler for More sheet
  useEffect(() => {
    if (!moreOpen) return;
    const first = moreDialogRef.current?.querySelector<HTMLElement>("a, button");
    if (first) first.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [moreOpen]);

  // Click-outside handler for profile menu
  useEffect(() => {
    if (!profileOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node) &&
        profileButtonRef.current &&
        !profileButtonRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileOpen]);

  // Longest-match-wins active detection — prevents `/teacher` from highlighting
  // when the user is on `/teacher/classes`. The set of candidates is every href
  // currently visible in the NavBar (primary + secondary + static links).
  const allNavHrefs = Array.from(
    new Set<string>([
      ...primaryItems.map((i) => i.href),
      ...secondaryItems.map((i) => i.href),
      ...(settingsHref ? [settingsHref] : []),
      "/chat",
      "/teacher/chat",
      "/admin/chat",
    ]),
  );
  const isActive = (href: string): boolean => {
    const matches = allNavHrefs.filter(
      (h) => pathname === h || pathname.startsWith(h + "/"),
    );
    if (matches.length === 0) return false;
    const longest = matches.reduce((a, b) => (a.length >= b.length ? a : b));
    return longest === href;
  };

  const isMoreActive = mobileMore.some((item) => isActive(item.href));

  // Shared link renderer for sidebar nav items
  const renderSidebarLink = (item: NavItem, small?: boolean) => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`premium-nav-link mb-1 flex min-h-11 items-center gap-3 rounded-2xl px-4 ${small ? "py-2" : "py-3 [@media(max-height:900px)]:py-2"} text-sm font-medium transition-all ${
          active
            ? "premium-nav-link-active bg-[var(--accent-green)] text-[var(--on-accent)] shadow-[0_18px_36px_rgba(55,181,80,0.25)]"
            : "premium-nav-link-idle text-white/90 hover:text-white"
        }`}
        aria-current={active ? "page" : undefined}
      >
        <span
          aria-hidden="true"
          className={`grid ${small ? "h-8 w-8 rounded-xl" : "size-10 rounded-2xl [@media(max-height:900px)]:size-9"} place-items-center text-base ${
            active ? "bg-white/20 text-white" : "bg-[var(--surface-raised)]/10 text-white"
          }`}
        >
          <item.icon size={small ? 16 : 20} weight={active ? "fill" : "regular"} />
        </span>
        <span className={small ? "text-xs" : ""}>{item.label}</span>
      </Link>
    );
  };

  return (
    <>
      {/*
        Phone top bar. One row, so it must fit from 320px up: the wordmark, the bell and Log out
        come first, and the theme toggle (390px+), the Log out text (480px+) and the name
        (640px+) join only where the row has room for them. The wordmark truncates as a last
        resort, which keeps it out of the bell's box at any width or text size.
      */}
      <div className="app-mobile-topbar fixed left-3 right-3 top-3 z-50 flex items-center gap-2 rounded-3xl border border-[var(--border)] bg-[var(--surface-base)]/95 px-3 py-3 shadow-[var(--shadow-card)] backdrop-blur-xl md:hidden">
        <div className="min-w-0 flex-1">
          <MobileBrandLockup href={homeHref} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden max-w-[11rem] break-words text-right text-sm font-medium leading-4 text-[var(--ink-muted)] min-[640px]:block">
            {studentName}
          </span>
          <ThemeToggle className="hidden min-[390px]:block" />
          <div className="text-[var(--ink-strong)]">
            <NotificationBell />
          </div>
          <button
            onClick={handleLogout}
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--border)] text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-overlay)] hover:text-[var(--ink-strong)] min-[480px]:px-3 min-[480px]:py-2"
            aria-label="Log out"
          >
            <SignOut aria-hidden="true" size={20} className="min-[480px]:hidden" />
            <span className="sr-only min-[480px]:not-sr-only">Log out</span>
          </button>
        </div>
      </div>

      <nav
        className="app-mobile-nav fixed bottom-0 left-0 right-0 z-50 border-t border-[var(--border)] bg-[var(--surface-base)]/95 backdrop-blur-xl md:hidden"
        role="navigation"
        aria-label="Main navigation"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="flex items-end justify-around px-2 pt-1.5 pb-2">
          {/* Tab 1: Home */}
          {mobileMain[0] && (() => {
            const item = mobileMain[0];
            const IconComponent = item.icon;
            const active = isActive(item.href);
            return (
              <Link href={item.href} className="flex flex-col items-center gap-0.5 px-3 py-2.5" aria-current={active ? "page" : undefined}>
                <IconComponent size={22} weight={active ? "fill" : "regular"} className={active ? "text-success" : "text-[var(--ink-muted)]"} />
                <span className={`text-xs font-medium ${active ? "text-success" : "text-[var(--ink-muted)]"}`}>{item.label}</span>
                {active && <div className="mt-0.5 h-1 w-1 rounded-full bg-[var(--accent-green)]" />}
              </Link>
            );
          })()}

          {/* Tab 2: Goals */}
          {mobileMain[1] && (() => {
            const item = mobileMain[1];
            const IconComponent = item.icon;
            const active = isActive(item.href);
            return (
              <Link href={item.href} className="flex flex-col items-center gap-0.5 px-3 py-2.5" aria-current={active ? "page" : undefined}>
                <IconComponent size={22} weight={active ? "fill" : "regular"} className={active ? "text-success" : "text-[var(--ink-muted)]"} />
                <span className={`text-xs font-medium ${active ? "text-success" : "text-[var(--ink-muted)]"}`}>{item.label}</span>
                {active && <div className="mt-0.5 h-1 w-1 rounded-full bg-[var(--accent-green)]" />}
              </Link>
            );
          })()}

          {/* Tab 3: Sage — elevated center FAB */}
          <Link
            href="/chat"
            className="flex min-h-11 flex-col items-center gap-0.5 px-3"
            aria-label="Open Sage chat"
          >
            <div className={`-mt-4 grid h-11 w-11 place-items-center rounded-full bg-[var(--accent-green)] text-[var(--on-accent)] shadow-[0_4px_16px_var(--glow-green)] transition-transform active:scale-95 ${pathname === "/chat" ? "animate-glow-pulse" : ""}`}>
              <ChatCircle size={22} weight="fill" />
            </div>
            <span className={`text-xs font-medium ${pathname === "/chat" ? "text-success" : "text-[var(--ink-muted)]"}`}>Sage</span>
          </Link>

          {/* Tab 4: Learning */}
          {mobileLearningItem && (() => {
            const item = mobileLearningItem;
            const IconComponent = item.icon;
            const active = isActive(item.href);
            return (
              <Link href={item.href} className="flex flex-col items-center gap-0.5 px-3 py-2.5" aria-current={active ? "page" : undefined}>
                <IconComponent size={22} weight={active ? "fill" : "regular"} className={active ? "text-success" : "text-[var(--ink-muted)]"} />
                <span className={`text-xs font-medium ${active ? "text-success" : "text-[var(--ink-muted)]"}`}>{item.label}</span>
                {active && <div className="mt-0.5 h-1 w-1 rounded-full bg-[var(--accent-green)]" />}
              </Link>
            );
          })()}

          {/* Student sheet uses a focus-trapped dialog with automatic focus restoration. */}
          {role === "student" ? <Dialog.Root>
            <Dialog.Trigger asChild><button type="button" className="flex flex-col items-center gap-0.5 px-3 py-2.5" aria-label="More navigation options"><DotsThreeOutline size={22} /><span className="text-xs font-medium">More</span></button></Dialog.Trigger>
            <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[80] bg-black/50 md:hidden" /><Dialog.Content className="fixed bottom-3 left-3 right-3 z-[81] max-h-[80dvh] overflow-y-auto rounded-2xl bg-[var(--surface-raised)] p-5 text-[var(--ink-strong)] md:hidden">
              <Dialog.Title className="font-display text-lg">Your workspace</Dialog.Title><Dialog.Description className="sr-only">Choose a page or update your settings.</Dialog.Description>
              <div className="mt-4 grid grid-cols-2 gap-2">{mobileMore.map((item) => <Dialog.Close asChild key={item.href}><Link href={item.href} aria-current={isActive(item.href) ? "page" : undefined} className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 hover:bg-[var(--surface-soft)]"><item.icon size={20} />{item.label}</Link></Dialog.Close>)}</div>
              <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-3">{settingsHref && <Dialog.Close asChild><Link className="inline-flex items-center pointer-coarse:min-h-11 min-h-11 py-2" href={settingsHref}>Settings</Link></Dialog.Close>}<button className="min-h-11 py-2" onClick={handleLogout}>Log out</button><Dialog.Close className="secondary-button px-4 py-2">Close menu</Dialog.Close></div>
            </Dialog.Content></Dialog.Portal>
          </Dialog.Root> : <button
            ref={moreButtonRef}
            onClick={() => setMoreOpen(!moreOpen)}
            type="button"
            className="flex flex-col items-center gap-0.5 px-3 py-2.5"
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            aria-label="More navigation options"
          >
            <DotsThreeOutline size={22} weight={isMoreActive ? "fill" : "regular"} className={isMoreActive ? "text-success" : "text-[var(--ink-muted)]"} />
            <span className={`text-xs font-medium ${isMoreActive ? "text-success" : "text-[var(--ink-muted)]"}`}>More</span>
            {isMoreActive && <div className="mt-0.5 h-1 w-1 rounded-full bg-[var(--accent-green)]" />}
          </button>}
        </div>
      </nav>

      {moreOpen && (mobileMore.length > 0 || role === "student") ? (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/30 md:hidden"
            onClick={() => setMoreOpen(false)}
          />
          <div
            ref={moreDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-nav-title"
            className="panel panel-strong fixed bottom-16 left-3 right-3 z-50 rounded-3xl p-4 md:hidden"
          >
            <h2 id="more-nav-title" className="sr-only">Navigation Menu</h2>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {mobileMore.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-11 min-w-0 flex-col items-center rounded-xl px-1 py-3 text-xs transition-colors ${
                    isActive(item.href)
                      ? "bg-[var(--surface-overlay)] text-[var(--ink-strong)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--surface-overlay)]"
                  }`}
                  aria-current={isActive(item.href) ? "page" : undefined}
                >
                  <item.icon size={24} weight="regular" className="mb-1" />
                  <span className="text-center leading-4">{item.label}</span>
                </Link>
              ))}
              {/* Settings in More sheet for every role that has one */}
              {settingsHref && (
                <Link
                  href={settingsHref}
                  onClick={() => setMoreOpen(false)}
                  className={`flex min-h-11 min-w-0 flex-col items-center rounded-xl px-1 py-3 text-xs transition-colors ${
                    isActive(settingsHref)
                      ? "bg-[var(--surface-overlay)] text-[var(--ink-strong)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--surface-overlay)]"
                  }`}
                  aria-current={isActive(settingsHref) ? "page" : undefined}
                >
                  <Gear size={24} weight="regular" className="mb-1" />
                  <span className="text-center leading-4">Settings</span>
                </Link>
              )}
            </div>
          </div>
        </>
      ) : null}

      <aside
        // Always-dark sidebar gradient — intentional raw rgba for the navy→teal ramp.
        // eslint-disable-next-line no-restricted-syntax
        className="app-sidebar fixed inset-y-4 left-4 z-40 hidden w-[17rem] flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[linear-gradient(180deg,rgba(0,19,63,0.96),rgba(0,19,63,0.94)_34%,rgba(0,64,113,0.92))] text-white shadow-[0_30px_90px_rgba(0,19,63,0.28)] md:flex"
        role="navigation"
        aria-label="Main navigation"
      >
        {/*
          Header and footer keep their height; the nav between them is the one scroll area
          (min-h-0 lets it shrink below its content). On screens 900px tall or less, such as a
          1280x800 laptop, the header and the large nav rows tighten so a teacher's whole list,
          Sage last, fits without scrolling.
        */}
        <div className="shrink-0 border-b border-white/10 p-6 [@media(max-height:900px)]:p-5">
          <BrandLockup
            href={homeHref}
            size="md"
            title="VisionQuest"
            subtitle="SPOKES Program Portal"
            theme="dark"
          />
          <p className="mt-4 text-sm leading-6 text-white/90 [@media(max-height:900px)]:mt-3">
            A guided path from big vision to daily wins.
          </p>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {/* Primary nav items */}
          {primaryItems.map((item) => renderSidebarLink(item))}

          {/* Secondary nav items (student only) with visual separator */}
          {secondaryItems.length > 0 && (
            <>
              <div className="my-3 border-t border-white/10" />
              {secondaryItems.map((item) => renderSidebarLink(item, true))}
            </>
          )}
        </nav>

        <div className="relative shrink-0 border-t border-white/10 p-4">
          {role === "student" && <div className="mb-3 flex flex-wrap items-center gap-4">{settingsHref && <Link href={settingsHref} aria-current={isActive(settingsHref) ? "page" : undefined} className="flex min-h-11 items-center gap-2 text-sm"><Gear size={18} />Settings</Link>}<button onClick={handleLogout} className="flex min-h-11 items-center gap-2 text-sm"><SignOut size={18} />Log out</button></div>}
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold leading-5">{studentName}</p>
              <p className="text-xs uppercase tracking-[0.18em] text-white/75">{role}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <NotificationBell />
              <button
                ref={profileButtonRef}
                onClick={() => setProfileOpen(!profileOpen)}
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-full border border-white/12 text-white/90 transition-colors hover:bg-[var(--surface-raised)]/10 hover:text-white"
                aria-label="Profile menu"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
              >
                <UserCircle size={20} weight="bold" />
              </button>
            </div>
          </div>

          {/* Profile dropdown menu */}
          {profileOpen && (
            <div
              ref={profileMenuRef}
              role="menu"
              className="absolute bottom-full left-4 right-4 mb-2 rounded-2xl border border-white/10 bg-[rgba(0,19,63,0.98)] p-3 shadow-[0_16px_40px_rgba(0,19,63,0.4)] backdrop-blur-xl"
            >
              <p className="mb-2 break-words px-2 text-sm font-semibold text-white">
                {studentName}
              </p>
              {settingsHref && (
                <Link
                  href={settingsHref}
                  onClick={() => setProfileOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 py-2 text-sm text-white/90 transition-colors hover:bg-[var(--surface-raised)]/10 hover:text-white"
                  role="menuitem"
                >
                  <Gear size={16} weight="regular" />
                  Settings
                </Link>
              )}
              <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
                <ThemeToggle />
                <span className="text-sm text-white/75">Theme</span>
              </div>
              <button
                onClick={() => {
                  setProfileOpen(false);
                  handleLogout();
                }}
                type="button"
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2 py-2 text-sm text-white/90 transition-colors hover:bg-[var(--surface-raised)]/10 hover:text-white"
                role="menuitem"
              >
                <SignOut size={16} weight="regular" />
                Log out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Floating Sage button + mini chat */}
      {pathname !== "/chat" && pathname !== "/dashboard" && pathname !== "/teacher/chat" && pathname !== "/admin/chat" && pathname !== "/coordinator/chat" && (
        <>
          <button
            onClick={() => setSageMiniOpen((v) => !v)}
            type="button"
            className={`fixed bottom-6 right-6 z-50 hidden h-14 w-14 items-center justify-center rounded-full text-2xl shadow-[0_8px_30px_var(--glow-green)] transition-all hover:scale-110 md:flex ${sageMiniOpen ? "bg-[rgba(0,64,113,0.95)] text-[var(--on-primary)]" : "bg-[var(--accent-green)] text-[var(--on-accent)]"}`}
            aria-label={sageMiniOpen ? "Close Sage chat" : "Open Sage chat"}
            aria-expanded={sageMiniOpen}
          >
            {sageMiniOpen ? "✕" : <ChatCircle size={24} weight="fill" />}
          </button>
          <SageMiniChat
            open={sageMiniOpen}
            onClose={() => setSageMiniOpen(false)}
            role={role}
            initialMessage={sagePendingMessage}
            onInitialMessageConsumed={() => setSagePendingMessage(null)}
          />
        </>
      )}
    </>
  );
}
